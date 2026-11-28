import {realpathSync} from 'node:fs';
import {readFile, stat} from 'node:fs/promises';
import {resolve, join, extname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {validate} from './schema-lite.mjs';

// 만들어 둔 출력 폴더(catalog.json + scores/ + sources/)를 올리기 전에 한 번 더 검사한다.
// Node만 쓰는 검사: 구조(schema), 파일 지문(SHA-256), 크기 한계, 주소 모양, 원본 연결.
// 하지 않는 검사: 음가 합·마디 길이 등 음악적 의미(앱의 검사기가 한다), 실제 인터넷 주소 확인(check-live.mjs).
const MAX_CATALOG = 1024 * 1024;
const MAX_ASSET = 20 * 1024 * 1024;
const MAX_MARK = 512 * 1024;
const SOURCE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'pdf', 'heic', 'heif', 'tif', 'tiff', 'webp'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const here = fileURLToPath(new URL('.', import.meta.url));
const loadSchema = async name => JSON.parse(await readFile(join(here, '..', 'schema', name), 'utf8'));

function plainHTTPS(value, label) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error(`${label}: 주소는 https://로 시작하고 아이디·비밀번호·물음표(?)·#이 없어야 합니다 (${value})`);
  }
  return url;
}

export async function verify(directory) {
  directory = resolve(directory);
  const [scoreSchema, catalogSchema] = await Promise.all([loadSchema('score.schema.json'), loadSchema('catalog.schema.json')]);
  const catalogBytes = await readFile(join(directory, 'catalog.json'));
  if (catalogBytes.length > MAX_CATALOG) throw new Error('catalog.json이 1 MiB를 넘습니다');
  const catalog = JSON.parse(catalogBytes.toString('utf8'));
  const problems = validate(catalogSchema, catalog, {maxErrors: 5});
  if (problems.length) throw new Error(`catalog.json이 catalog.schema.json과 다릅니다: ${problems.join('; ')}`);

  // 앞에 붙는 폴더 이름(예: GitHub Pages 프로젝트 주소의 /저장소이름/)은 모든 파일이 같아야 한다.
  let basePath;
  const relativePath = (url, label) => {
    const match = /^(.*\/)((?:scores|sources|publisher)\/[^/]+)$/.exec(url.pathname);
    if (!match) throw new Error(`${label}: 주소가 .../scores/<지문>.json, .../sources/<지문>.<확장자>, .../publisher/mark.<확장자> 모양이 아닙니다 (${url.pathname})`);
    basePath ??= match[1];
    if (match[1] !== basePath) throw new Error(`${label}: 파일마다 올리는 위치(주소 앞부분)가 다릅니다`);
    return match[2];
  };
  const readAsset = async (url, label, limit) => {
    const relative = relativePath(url, label);
    const path = resolve(directory, relative);
    if (!path.startsWith(directory + '/')) throw new Error(`${label}: 폴더 밖을 가리킵니다`);
    const size = (await stat(path)).size;
    if (size === 0 || size > limit) throw new Error(`${label}: 크기가 허용 범위(1바이트 ~ ${limit / 1024} KiB)를 벗어납니다`);
    return {bytes: await readFile(path), relative};
  };

  const ids = new Set(), sourceIDs = new Set(), drafts = [];
  let scores = 0, sources = 0;
  for (const entry of catalog.entries) {
    const label = `"${entry.title}"`;
    const key = entry.id.toLowerCase();
    if (ids.has(key)) throw new Error(`${label}: 같은 id가 두 번 나옵니다`);
    ids.add(key);
    const url = plainHTTPS(entry.url, label);
    const {bytes, relative} = await readAsset(url, label, MAX_ASSET);
    if (sha256(bytes) !== entry.sha256) throw new Error(`${label}: 파일 지문(SHA-256)이 목록과 다릅니다. 목록을 다시 만들어 함께 올리세요`);
    if (!relative.startsWith(entry.kind === 'source' ? 'sources/' : 'scores/') || !relative.includes(entry.sha256)) {
      throw new Error(`${label}: 파일 이름이 종류·지문과 맞지 않습니다 (${relative})`);
    }
    if (entry.kind === 'source') {
      sources++;
      sourceIDs.add(key);
      if (!SOURCE_EXTENSIONS.includes(extname(relative).slice(1).toLowerCase()) || entry.scoreSchemaVersion !== 1) {
        throw new Error(`${label}: 원본 파일의 확장자 또는 scoreSchemaVersion(1이어야 함)이 맞지 않습니다`);
      }
      if (entry.variants !== undefined) throw new Error(`${label}: 원본 사진·PDF에는 variants를 두지 않습니다`);
    } else {
      scores++;
      const score = JSON.parse(bytes.toString('utf8'));
      const scoreProblems = validate(scoreSchema, score, {maxErrors: 5});
      if (scoreProblems.length) throw new Error(`${label}: 악보가 score.schema.json과 다릅니다: ${scoreProblems.join('; ')}`);
      for (const field of ['sourceFileName', 'sourceReferences', 'download', 'collection', 'catalogSourceIDs', 'sourceCatalogAddresses']) {
        if (Object.hasOwn(score, field)) throw new Error(`${label}: 올리면 안 되는 칸 "${field}"이 들어 있습니다(내 기기 정보)`);
      }
      let reviewed = score.isReviewed === true;
      // 새 기능판(variants): 항목 주소와 같은 규칙(https·올리는 위치·지문)으로 검사하고, requires가 그 파일의 requiredFeatures와 같으며
      // 항목 파일(하위 호환판)의 requiredFeatures보다 많은지 본다. 앱은 모양이 틀린 판을 무시하지만, 올리는 쪽은 처음부터 맞게 만든다.
      for (const [index, variant] of (entry.variants ?? []).entries()) {
        const variantLabel = `${label} variants[${index}]`;
        const file = await readAsset(plainHTTPS(variant.url, variantLabel), variantLabel, MAX_ASSET);
        if (sha256(file.bytes) !== variant.sha256) throw new Error(`${variantLabel}: 파일 지문(SHA-256)이 목록과 다릅니다. 목록을 다시 만들어 함께 올리세요`);
        if (!file.relative.startsWith('scores/') || !file.relative.includes(variant.sha256)) throw new Error(`${variantLabel}: 파일 이름이 지문과 맞지 않습니다 (${file.relative})`);
        const full = JSON.parse(file.bytes.toString('utf8'));
        const fullProblems = validate(scoreSchema, full, {maxErrors: 5});
        if (fullProblems.length) throw new Error(`${variantLabel}: 악보가 score.schema.json과 다릅니다: ${fullProblems.join('; ')}`);
        for (const field of ['sourceFileName', 'sourceReferences', 'download', 'collection', 'catalogSourceIDs', 'sourceCatalogAddresses']) {
          if (Object.hasOwn(full, field)) throw new Error(`${variantLabel}: 올리면 안 되는 칸 "${field}"이 들어 있습니다(내 기기 정보)`);
        }
        const declared = new Set(full.requiredFeatures ?? []);
        const base = new Set(score.requiredFeatures ?? []);
        if (declared.size !== variant.requires.length || variant.requires.some(id => !declared.has(id))) {
          throw new Error(`${variantLabel}: requires가 그 파일의 requiredFeatures와 다릅니다`);
        }
        if ([...base].some(id => !declared.has(id)) || base.size >= declared.size) {
          throw new Error(`${variantLabel}: 항목 파일(하위 호환판)의 requiredFeatures가 새 기능판보다 적은 일부여야 합니다`);
        }
        if (full.title !== score.title) throw new Error(`${variantLabel}: 항목 파일과 악보 제목(title)이 다릅니다`);
        if (full.isReviewed !== true) reviewed = false;
      }
      if (!reviewed && entry.needsReview !== true) throw new Error(`${label}: 확인 안 된 악보에는 needsReview가 true여야 합니다`);
      if (!reviewed) drafts.push(entry.title);
    }
  }
  for (const entry of catalog.entries) {
    for (const id of entry.sourceEntryIDs ?? []) {
      if (!sourceIDs.has(id.toLowerCase())) throw new Error(`"${entry.title}": 연결한 원본(sourceEntryIDs)이 이 목록의 원본에 없습니다`);
    }
  }
  const publisher = catalog.publisher;
  if (publisher !== undefined) {
    const name = typeof publisher.name === 'string' ? publisher.name.trim() : '';
    if (!name || [...name].length > 60) throw new Error('publisher.name은 1~60자여야 합니다');
    if ((publisher.markURL === undefined) !== (publisher.markSHA256 === undefined)) throw new Error('publisher.markURL과 markSHA256은 함께 있어야 합니다');
    if (publisher.markURL !== undefined) {
      const {bytes} = await readAsset(plainHTTPS(publisher.markURL, 'publisher.markURL'), 'publisher.markURL', MAX_MARK);
      if (sha256(bytes) !== publisher.markSHA256) throw new Error('publisher 로고 지문이 목록과 다릅니다');
    }
  }
  return {scores, sources, drafts, basePath: basePath ?? '/', publisher: publisher?.name};
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  const directory = process.argv[2] ?? 'output';
  try {
    const report = await verify(directory);
    console.log(`검사 통과: 악보 ${report.scores}개 · 원본 ${report.sources}개 (올릴 위치 앞부분: ${report.basePath})`);
  } catch (error) {
    console.error(`검사 실패: ${error.message}`);
    process.exit(1);
  }
}
