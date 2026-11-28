import {realpathSync} from 'node:fs';
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { resolve, dirname, join, extname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { validate } from './schema-lite.mjs';
import { verify } from './verify.mjs';
import { RIGHTS_NOTICE, acknowledgeRights, readAttribution, releaseAttribution, rightsGate } from './rights.mjs';

// Na Batucada 팀 악보 저장소 목록 만들기 도구 (catalog-kit).
// 입력: 앱에서 「파일로 내보내기」한 악보 JSON, 원본 사진/PDF, 설명 파일(release.json) 하나.
// 출력: 정적 호스팅에 그대로 올릴 폴더(catalog.json + scores/ + sources/ [+ publisher/]).
// Input: score JSON files exported from the app, original photos/PDFs and one release descriptor.
// Output: a static folder (catalog.json, scores/, sources/) whose files are named by SHA-256.
const here = dirname(fileURLToPath(import.meta.url));
const loadSchema = async name => JSON.parse(await readFile(join(here, '..', 'schema', name), 'utf8'));

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value) => typeof value === 'string' && value.trim().length > 0 && [...value].length <= 120;
// 앱이 올리지 않는 기기 전용 칸. 기본은 지우고 올리고, scoreBytes "verbatim"이면 지울 수 없으니 거절한다.
const deviceOnlyKeys = ['sourceFileName', 'download', 'collection', 'catalogSourceIDs', 'sourceReferences', 'sourceCatalogAddresses'];
// updatedAt(2026-11-27): 두 앱의 손 파서(iOS ScoreCatalog.updatedInstant, Android 같은 이름)가 읽는 두 모양만 받는다.
// "YYYY-MM-DD" 또는 "YYYY-MM-DDTHH:MM:SS" + "Z"/"±HH:MM"(초 소수점·소문자 z 없음, 시차 18:00 이하, 실제 있는 날짜).
const updatedAtPattern = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:Z|[+-](\d{2}):(\d{2})))?$/;
const validUpdatedAt = value => {
  const match = typeof value === 'string' ? updatedAtPattern.exec(value) : null;
  if (!match) return false;
  const [year, month, day, hour = 0, minute = 0, second = 0, offsetHour = 0, offsetMinute = 0] = match.slice(1).map(part => part === undefined ? undefined : Number(part));
  const daysInMonth = new Date(Date.UTC(2000, month, 0)).getUTCDate() - (month === 2 && !(year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 1 : 0);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth && hour <= 23 && minute <= 59 && second <= 59 &&
    offsetMinute <= 59 && offsetHour * 60 + offsetMinute <= 18 * 60;
};

const mergeAttribution = (...layers) => {
  const merged = Object.assign({}, ...layers.filter(Boolean));
  return Object.keys(merged).length ? merged : undefined;
};

// 설명 파일(release descriptor)에 적은 파일만 쓴다. 폴더를 통째로 올리지 않는다.
export async function build(input, output, baseURL, {log = line => console.error(line)} = {}) {
  // 저작권 안내(2026-11-28): 만들 때마다 먼저 보인다. 권리 표기는 요약·관문에만 쓰고 악보 바이트에 넣지 않는다.
  log(RIGHTS_NOTICE);
  const [scoreSchema, catalogSchema] = await Promise.all([loadSchema('score.schema.json'), loadSchema('catalog.schema.json')]);
  const base = new URL(baseURL);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('baseURL must be a plain HTTPS URL');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const descriptor = JSON.parse(await readFile(input, 'utf8'));
  if (!Array.isArray(descriptor.collections)) throw new Error('collections array required');
  // 권리 확인(2026-11-28): visibility("public" | "locked")와 rightsAcknowledged: true가 없으면 아무것도 읽거나 쓰지 않고 멈춘다.
  const visibility = acknowledgeRights(descriptor);
  // scoreBytes "verbatim"(2026-11-27): 이미 배포한 악보 파일의 지문(=URL)을 그대로 두고 옮겨 오려는 게시자용.
  // 다시 쓰지 않고 받은 바이트를 올리므로, 다시 쓰면 고쳐지던 것(겉봉·기기 칸·잠금)이 있으면 거절한다.
  if (descriptor.scoreBytes !== undefined && descriptor.scoreBytes !== 'verbatim') throw new Error('scoreBytes must be "verbatim" or omitted');
  const verbatim = descriptor.scoreBytes === 'verbatim';
  const entries = [], assets = new Map(), ids = new Set(), rights = [];
  const addEntry = (item, collection, path, payload, scoreSchemaVersion, kind) => {
    const sha256 = createHash('sha256').update(payload).digest('hex');
    const resolvedPath = path.replace('{sha256}', sha256);
    assets.set(resolvedPath, payload);
    entries.push({id: item.id, collection: {repertoire: collection.repertoire, version: collection.version},
      title: item.title, kind, scoreSchemaVersion, url: new URL(resolvedPath, base).href, sha256});
  };
  const checkItem = item => {
    if (!uuid.test(item.id) || ids.has(item.id.toLowerCase()) || !text(item.title) || typeof item.file !== 'string') {
      throw new Error('Each score/source needs a unique stable UUID, title, and local file');
    }
    ids.add(item.id.toLowerCase());
  };
  // 하위 호환판(compatFile)과 새 기능판(file)을 잇는 목록 variants 한 칸(2026-11-27). 옛 앱은 variants를 모르고 항목의 url(하위 호환판)을,
  // 새 앱은 requires를 모두 아는 판 중 가장 풍부한 것을 받기 전에 고른다(규칙: catalog.schema.json "variants").
  // 하위 호환판을 자동으로 만들지 않는다 — 대체 규칙이 필요한 필수 기능이 아직 없다. 생기면 여기서 full로부터 compat를 만든다.
  const compatVariant = (compat, full) => {
    const fullFeatures = [...new Set(full.score.requiredFeatures ?? [])];
    const compatFeatures = new Set(compat.requiredFeatures ?? []);
    if (![...compatFeatures].every(feature => fullFeatures.includes(feature)) || compatFeatures.size >= fullFeatures.length) {
      throw new Error('compatFile must declare a strict subset of the requiredFeatures of file');
    }
    if (compat.title !== full.score.title) throw new Error('compatFile and file must have the same title');
    const sha256 = createHash('sha256').update(full.payload).digest('hex');
    const path = `scores/${sha256}.json`;
    assets.set(path, full.payload);
    // 앱이 모르는 기능의 이름(업데이트 안내용)은 새 기능판의 맨 위 ext.features에서 requires에 있는 것만 옮긴다.
    const features = [];
    for (const feature of Array.isArray(full.score.ext?.features) ? full.score.ext.features : []) {
      const id = typeof feature?.id === 'string' ? feature.id.trim() : '';
      if (!fullFeatures.includes(id) || features.some(item => item.id === id)) continue;
      const label = {};
      for (const language of ['ko', 'en']) {
        const value = typeof feature.label?.[language] === 'string' ? feature.label[language].trim() : '';
        if (value && [...value].length <= 80) label[language] = value;
      }
      features.push(Object.keys(label).length ? {id, label} : {id});
    }
    return {requires: fullFeatures, url: new URL(path, base).href, sha256, scoreSchemaVersion: full.scoreSchemaVersion,
      ...(features.length ? {features} : {})};
  };
  for (const collection of descriptor.collections) {
    if (!text(collection.repertoire) || !text(collection.version) ||
        (collection.scores !== undefined && !Array.isArray(collection.scores)) ||
        (collection.sources !== undefined && !Array.isArray(collection.sources))) {
      throw new Error('Each collection needs repertoire, free-text version, and scores/sources arrays');
    }
    // 실제 권리 표기 = release.json 악보·원본별 > 악보 파일 ext.attribution > release.json 묶음별(칸마다).
    const collectionAttribution = releaseAttribution(collection.attribution, `collection "${collection.repertoire}"`);
    for (const item of collection.scores ?? []) {
      checkItem(item);
      // compatFile(2026-11-27, 목록 variants): 옛 앱도 여는 하위 호환판을 항목 자체(url)로, file(새 기능판)을 variants로 싣는다.
      if (item.compatFile !== undefined && (typeof item.compatFile !== 'string' || item.compatFile === item.file)) {
        throw new Error('compatFile must be a different local score file');
      }
      // reviewed(2026-11-29, #187): 원본과 대조를 마친 운영자가 release.json에서 「확인 끝」을 적는다(앱에서는 바꾸지 않는다).
      // true면 올리는 악보 파일(file·compatFile 모두)의 isReviewed를 true로 고쳐 올려 목록의 needsReview도 false가 된다.
      // scoreBytes "verbatim"은 바이트를 고칠 수 없으니 파일이 이미 isReviewed: true여야 한다. false나 없음은 파일 그대로다.
      if (item.reviewed !== undefined && typeof item.reviewed !== 'boolean') throw new Error(`reviewed of "${item.title}" must be true, false, or omitted`);
      const prepared = [];
      for (const file of item.compatFile === undefined ? [item.file] : [item.compatFile, item.file]) {
        const bytes = await readFile(resolve(dirname(input), file));
        if (bytes.length > 20 * 1024 * 1024) throw new Error('Score exceeds 20 MiB');
        let document;
        if (verbatim) {
          if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) throw new Error(`scoreBytes "verbatim": ${file} starts with a UTF-8 BOM`);
          let decoded;
          try { decoded = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes); }
          catch { throw new Error(`scoreBytes "verbatim": ${file} is not valid UTF-8`); }
          try { document = JSON.parse(decoded); }
          catch (error) { throw new Error(`scoreBytes "verbatim": ${file} is not valid JSON (${error.message})`); }
        } else document = JSON.parse(bytes.toString('utf8'));
        let score = document;
        // App exports wrap mapped timing so older apps cannot ignore its sections.
        // Catalog assets remain raw scores behind the catalog's own schema gate.
        if (document && typeof document === 'object' && ('format' in document || 'score' in document)) {
          if (!['na-batucada.grid-score', 'na-batucada.score'].includes(document.format) || ![3, 4].includes(document.scoreSchemaVersion)) {
            throw new Error('Unsupported exported score format or schema version');
          }
          if (verbatim) throw new Error(`scoreBytes "verbatim": ${file} is a share envelope (format/score); use the plain score JSON`);
          score = document.score;
        }
        if (!score || typeof score !== 'object' || !uuid.test(score.id) || !Array.isArray(score.tracks) || !score.tracks.length || !text(score.title)) {
          throw new Error('Expected an exported PracticeScore JSON; photos/PDFs belong in sources');
        }
        if (score.formatVersion != null && ![1, 2, 3, 4].includes(score.formatVersion)) throw new Error('Unsupported score format version');
        if ((score.requiredFeatures ?? []).some(feature => !['notation-v1', 'timing-sections-v1', 'note-expression-v1', 'circle-x-notehead-v1', 'printed-bar-repeats-v1', 'agogo-sound-v1', 'inverted-triangle-notehead-v1'].includes(feature))) throw new Error('Unsupported required score feature');
        // An agogo part is unreadable to apps before agogo-sound-v1; the declaration must match the payload exactly.
        if(score.tracks.some(track=>track?.sound==='agogo')!==(score.requiredFeatures??[]).includes('agogo-sound-v1')) throw new Error('An agogo part requires exactly the agogo-sound-v1 capability');
        const heads=score.tracks.flatMap(track=>Array.isArray(track.notes)?track.notes.map(note=>note.expression?.head):[]);
        if(heads.some(head=>head!=null&&!['normal','cross','doubleHead','circleX','invertedTriangle'].includes(head))) throw new Error('Unsupported notehead');
        if(heads.includes('circleX')!==(score.requiredFeatures??[]).includes('circle-x-notehead-v1')) throw new Error('circleX requires exactly the circle-x-notehead-v1 capability');
        if(heads.includes('invertedTriangle')!==(score.requiredFeatures??[]).includes('inverted-triangle-notehead-v1')) throw new Error('invertedTriangle requires exactly the inverted-triangle-notehead-v1 capability');
        const repeatsFeature=(score.requiredFeatures??[]).includes('printed-bar-repeats-v1');
        if(repeatsFeature!==Object.hasOwn(score,'printedRepeats')) throw new Error('Printed repeats require exactly the printed-bar-repeats-v1 capability');
        if(repeatsFeature) {
          const form=score.printedRepeats;
          const object=value=>value!=null&&typeof value==='object'&&!Array.isArray(value);
          const only=(value,keys)=>object(value)&&Object.keys(value).every(key=>keys.includes(key));
          if(score.formatVersion!==4||!score.notation||!only(form,['version','identitySeed','source','marks','plan','bars','elements'])||form.version!==1||
              !only(form.source,['bpm','beatsPerBar','barCount','tracks','notatedMeter','timingSections','requiredFeatures','notation'])||
              !['marks','plan','bars','elements'].every(key=>Array.isArray(form[key])&&form[key].length>0)||
              new Set(score.requiredFeatures).size!==score.requiredFeatures.length) throw new Error('Invalid printed repeat structure; validate the complete music and mapping with the Swift CLI');
        }
        // The catalog serves notation only. Never publish local source references or download receipts.
        if (verbatim) {
          const deviceOnly = deviceOnlyKeys.filter(key => Object.hasOwn(score, key));
          if (deviceOnly.length) throw new Error(`scoreBytes "verbatim": ${file} contains device-only keys (${deviceOnly.join(', ')})`);
          if (score.isProtected !== undefined && score.isProtected !== false) throw new Error(`scoreBytes "verbatim": ${file} has isProtected other than false`);
        } else {
          for (const key of deviceOnlyKeys) delete score[key];
          score.isProtected = false;
        }
        if (item.reviewed === true) {
          if (!verbatim) score.isReviewed = true;
          else if (score.isReviewed !== true) throw new Error(`scoreBytes "verbatim": ${file} does not say isReviewed: true, but "${item.title}" has "reviewed": true; verbatim keeps the bytes, so the file itself must already say isReviewed: true`);
        }
        // 구조 검사(schema/score.schema.json). 음가 합·마디 길이 같은 음악적 의미는 앱 쪽 검사 몫이다.
        const problems = validate(scoreSchema, score, {maxErrors: 5});
        if (problems.length) throw new Error(`Score "${item.title}"${file === item.file ? '' : ' (compatFile)'} does not match score.schema.json: ${problems.join('; ')}`);
        const payload = verbatim ? bytes : Buffer.from(JSON.stringify(score));
        if (payload.length > 20 * 1024 * 1024) throw new Error('Score exceeds 20 MiB');
        const expandedNotation = score.notatedMeter != null || score.tracks.some(track =>
          Array.isArray(track.notes) && track.notes.some(note => note.expression != null));
        prepared.push({score, payload, scoreSchemaVersion: score.notation != null || score.formatVersion === 4 ? 4 : (score.timingSections != null ? 3 : (expandedNotation ? 2 : 1))});
      }
      const [entryFile, full] = prepared;
      // 새 기능판(file)의 표기를 쓴다. ext가 { }가 아니면 없는 것으로 본다(SPEC 8.1).
      const ext = (full ?? entryFile).score.ext;
      const fileAttribution = readAttribution(ext !== null && typeof ext === 'object' && !Array.isArray(ext) ? ext.attribution : undefined);
      rights.push({title: item.title, kind: 'score', problems: fileAttribution.problems, attribution: mergeAttribution(
        collectionAttribution, fileAttribution.attribution, releaseAttribution(item.attribution, `score "${item.title}"`))});
      addEntry(item, collection, 'scores/{sha256}.json', entryFile.payload, entryFile.scoreSchemaVersion, 'score');
      entries.at(-1).needsReview = prepared.some(({score}) => score.isReviewed !== true);
      if (item.updatedAt !== undefined) {
        if (!validUpdatedAt(item.updatedAt)) throw new Error(`updatedAt of "${item.title}" must be YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS followed by Z or ±HH:MM`);
        entries.at(-1).updatedAt = item.updatedAt;
      }
      if (full) entries.at(-1).variants = [compatVariant(entryFile.score, full)];
      if (item.sourceEntryIDs !== undefined) {
        if (!Array.isArray(item.sourceEntryIDs) || item.sourceEntryIDs.length > 32 ||
            item.sourceEntryIDs.some(id => typeof id !== 'string' || !uuid.test(id)) ||
            new Set(item.sourceEntryIDs.map(id => id.toLowerCase())).size !== item.sourceEntryIDs.length) {
          throw new Error('Invalid source entry references');
        }
        entries.at(-1).sourceEntryIDs = item.sourceEntryIDs;
      }
    }
    for (const item of collection.sources ?? []) {
      checkItem(item);
      if (item.updatedAt !== undefined) throw new Error('updatedAt is only for scores, not sources');
      if (item.reviewed !== undefined) throw new Error('reviewed is only for scores, not sources');
      const bytes = await readFile(resolve(dirname(input), item.file));
      if (bytes.length === 0 || bytes.length > 20 * 1024 * 1024) throw new Error('Source must be 1 byte to 20 MiB');
      let extension = extname(item.file).slice(1).toLowerCase();
      if (!['jpg', 'jpeg', 'png', 'pdf', 'heic', 'heif', 'tif', 'tiff', 'webp'].includes(extension)) {
        throw new Error('Unsupported source image/PDF extension');
      }
      addEntry(item, collection, `sources/{sha256}.${extension}`, bytes, 1, 'source');
      rights.push({title: item.title, kind: 'source', attribution: mergeAttribution(collectionAttribution, releaseAttribution(item.attribution, `source "${item.title}"`))});
    }
  }
  if (entries.length > 2000) throw new Error('At most 2000 entries');
  // Validate after collecting every source: printed order can cross collections or refer forward.
  const sourceIDs = new Set(entries.filter(entry => entry.kind === 'source').map(entry => entry.id.toLowerCase()));
  for (const entry of entries) {
    if ((entry.sourceEntryIDs ?? []).some(id => !sourceIDs.has(id.toLowerCase()))) {
      throw new Error('Source entry reference must point to a source in this release');
    }
  }
  // 권리 요약 표는 늘 보이고, 공개 저장소에 공개용 라이선스가 아닌 항목이 있으면 아무것도 쓰기 전에 멈춘다.
  rightsGate(visibility, rights, log);
  // 확인 전 악보 알림(2026-11-29, #187): 오류가 아니라 안내다. 팀원 폰에 초안 표시가 붙는 악보와 표시를 없애는 방법을 알려 준다.
  const drafts = entries.filter(entry => entry.needsReview === true).map(entry => entry.title);
  if (drafts.length) {
    log(`확인 전(전사 초안)으로 나갈 악보 ${drafts.length}곡: ${drafts.join(', ')}`);
    log('  팀원 폰에 「전사 초안 · 원본 대조 필요」가 붙습니다. 원본과 대조를 마쳤으면 release.json의 그 악보에 "reviewed": true 를 적으세요.');
  }
  // Original entry IDs identify immutable binary revisions. A changed original needs a new UUID
  // so an installed score can keep referring to the exact image/PDF it was transcribed from.
  let previous;
  try { previous = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (previous !== undefined) {
    if (!Array.isArray(previous.entries)) throw new Error('Previous catalog needs an entries array');
    const previousSources = new Map(previous.entries.filter(entry => entry.kind === 'source')
      .map(entry => [entry.id.toLowerCase(), entry.sha256]));
    for (const entry of entries.filter(entry => entry.kind === 'source')) {
      const id = entry.id.toLowerCase();
      if (previousSources.has(id) && previousSources.get(id) !== entry.sha256) {
        throw new Error(`Source ${entry.id} changed bytes; use a new UUID for the revised original`);
      }
    }
  }
  // Optional publisher name/mark (format contract 2026-11-09). The mark is served from this release's own
  // origin at /publisher/mark.{png,jpg} so the app fetches it with the same access as the catalog.
  let publisher;
  if (descriptor.publisher !== undefined) {
    const value = descriptor.publisher;
    const name = typeof value?.name === 'string' ? value.name.trim() : '';
    if (!name || [...name].length > 60 || /\p{Cc}/u.test(name)) throw new Error('publisher.name must be 1-60 characters without control characters');
    publisher = {name};
    if (value.homepage !== undefined) {
      const homepage = new URL(value.homepage);
      if (homepage.protocol !== 'https:' || homepage.username || homepage.password) throw new Error('publisher.homepage must be HTTPS');
      publisher.homepage = homepage.href;
    }
    if (value.mark !== undefined) {
      const extension = extname(String(value.mark)).slice(1).toLowerCase().replace('jpeg', 'jpg');
      if (!['png', 'jpg'].includes(extension)) throw new Error('publisher.mark must be a PNG or JPEG file');
      const bytes = await readFile(resolve(dirname(input), value.mark));
      if (bytes.length === 0 || bytes.length > 512 * 1024) throw new Error('publisher.mark must be 1 byte to 512 KiB');
      const path = `publisher/mark.${extension}`;
      assets.set(path, bytes);
      publisher.markURL = new URL(path, base).href;
      publisher.markSHA256 = createHash('sha256').update(bytes).digest('hex');
    }
  }
  const catalogObject = {catalogVersion: entries.some(entry => entry.kind === 'source') ? 2 : 1, ...(publisher ? {publisher} : {}), entries};
  const catalogProblems = validate(catalogSchema, catalogObject, {maxErrors: 5});
  if (catalogProblems.length) throw new Error(`catalog.json does not match catalog.schema.json: ${catalogProblems.join('; ')}`);
  const catalog = JSON.stringify(catalogObject);
  if (Buffer.byteLength(catalog) > 1024 * 1024) throw new Error('Catalog exceeds 1 MiB');
  // Validate all input before touching the previous release. Build beside it, then swap directories.
  const temporary = `${resolve(output)}.building-${randomUUID()}`;
  const backup = `${resolve(output)}.previous-${randomUUID()}`;
  let moved = false;
  try {
    await mkdir(join(temporary, 'scores'), {recursive: true});
    await mkdir(join(temporary, 'sources'), {recursive: true});
    if (publisher?.markURL) await mkdir(join(temporary, 'publisher'), {recursive: true});
    for (const [path, data] of assets) await writeFile(join(temporary, path), data);
    await writeFile(join(temporary, 'catalog.json'), catalog + '\n');
    await writeFile(join(temporary, '_headers'), '/*\n  Cache-Control: private, no-store\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n');
    try { await rename(output, backup); moved = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { await rename(temporary, output); }
    catch (error) { if (moved) await rename(backup, output); throw error; }
    if (moved) await rm(backup, {recursive: true});
  } finally { await rm(temporary, {recursive: true, force: true}); }
  return entries;
}

// 자주 만나는 오류를 쉬운 말로 풀어 준다(원문 메시지도 함께 보여 준다).
const hints = [
  [/Rights not acknowledged/, 'release.json 맨 위에 "visibility": "public" 또는 "locked" 와 "rightsAcknowledged": true 를 적어야 만듭니다. 위의 저작권 안내를 읽고 확인한 뒤 적으세요(docs/release-json.md "권리 확인").'],
  [/needs an open license/, '공개 저장소("visibility": "public")에는 license가 공개용인 악보·원본만 올립니다. 위 「오류:」 줄의 항목에 attribution의 license를 적거나, 권리가 없으면 빼거나, 번호로 잠근 저장소("locked")로 올리세요.'],
  [/attribution of .* is invalid/, 'release.json의 attribution 모양이 틀렸습니다. composer·arranger·source·copyright·license·url·note만, 1~200자 글자(url은 https:// 500자 이하), license는 정해진 값만 씁니다(docs/release-json.md "권리 표기").'],
  [/baseURL must be a plain HTTPS URL/, '주소는 https:// 로 시작해야 하고, 아이디:비밀번호·물음표(?)·# 가 붙으면 안 됩니다.'],
  [/new UUID/, '원본 사진/PDF를 고쳤다면 release.json에서 그 원본의 id를 새 UUID로 바꿔야 합니다(앱이 이미 받은 원본과 구분하려고).'],
  [/unique stable UUID/, 'release.json의 모든 악보·원본에는 서로 다른 id(UUID)·제목·file이 있어야 합니다.'],
  [/does not match score\.schema/, '악보 파일이 형식(schema/score.schema.json)에 맞지 않습니다. 앱에서 「파일로 내보내기」한 파일이 맞는지 확인하세요.'],
  [/Unsupported required score feature/, '이 도구가 아직 모르는 악보 기능이 들어 있습니다. 도구(kit)를 새 버전으로 바꾸세요.'],
  [/compatFile must declare a strict subset/, 'compatFile(하위 호환판)의 requiredFeatures는 file(새 기능판)의 requiredFeatures 중 일부여야 하고, 더 적어야 합니다.'],
  [/compatFile and file must have the same title/, 'compatFile과 file은 같은 곡의 두 판이라 악보 제목(title)이 같아야 합니다.'],
  [/compatFile must be a different/, 'compatFile에는 file과 다른 악보 파일 경로를 적습니다.'],
  [/"reviewed": true; verbatim/, 'scoreBytes "verbatim"은 파일을 고치지 않고 올리므로 "reviewed": true 로 확인 표시를 넣을 수 없습니다. 악보 파일의 isReviewed를 true로 고친 파일을 쓰거나, 이번 판에서는 scoreBytes "verbatim"을 빼세요(빼면 지문이 바뀝니다).'],
  [/scoreBytes "verbatim"/, 'scoreBytes "verbatim"은 받은 파일을 고치지 않고 올립니다. 겉봉 없는 악보 JSON이어야 하고, 기기 전용 칸·isProtected true·BOM이 없어야 합니다. 이 옵션을 빼면 도구가 고쳐서 올립니다(지문이 바뀝니다).'],
  [/scoreBytes must be/, 'scoreBytes에는 "verbatim"만 쓸 수 있습니다. 필요 없으면 칸을 지우세요.'],
  [/reviewed (of|is only)/, 'reviewed는 악보에만 쓰고 true 또는 false만 씁니다(따옴표 없이). 원본과 대조를 마친 악보에 "reviewed": true 를 적으면 전사 초안 표시가 사라집니다.'],
  [/updatedAt/, 'updatedAt은 악보에만 쓰고, 2026-11-27 또는 2026-11-27T09:30:00Z / 2026-11-27T18:30:00+09:00 모양이어야 합니다(초 소수점 없음).'],
  [/Source entry reference/,'sourceEntryIDs에 적은 id가 같은 release.json의 sources에 없습니다.'],
  [/ENOENT/, 'release.json에 적은 file 경로에 파일이 없습니다. 경로는 release.json이 있는 폴더 기준입니다.'],
];

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  const [input, baseURL, output = 'output'] = process.argv.slice(2);
  if (!input || !baseURL) {
    console.error('사용법: node tools/build.mjs <release.json> <최종 https 주소/> [출력 폴더=output]');
    console.error('Usage:  node tools/build.mjs <release.json> <final https address/> [output folder=output]');
    process.exit(2);
  }
  try {
    await build(resolve(input), resolve(output), baseURL);
    const report = await verify(resolve(output));
    // 전사 초안으로 나갈 악보 목록은 build()가 권리 요약 다음에 알려 준다(두 도구가 같은 줄을 낸다).
    console.log(`목록을 만들었습니다: 악보 ${report.scores}개 · 원본 ${report.sources}개 → ${output}/`);
    const link = new URL('catalog.json', baseURL.endsWith('/') ? baseURL : baseURL + '/').href;
    console.log(`팀원에게 줄 링크: ${link}`);
    console.log(`다음: ${output}/ 폴더 안의 내용을 이 주소에 올리세요. 올린 뒤 확인: node tools/check-live.mjs ${link}`);
  } catch (error) {
    console.error(`오류: ${error.message}`);
    const hint = hints.find(([pattern]) => pattern.test(error.message) || pattern.test(error.code ?? ''));
    if (hint) console.error(`뜻: ${hint[1]}`);
    process.exit(1);
  }
}
