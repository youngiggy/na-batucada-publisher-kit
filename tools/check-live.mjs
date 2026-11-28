import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {validate} from './schema-lite.mjs';

// 올린 뒤에 "앱이 보는 것과 같은 방식으로" 주소를 확인한다.
// - 다른 주소로 넘겨주는(리디렉트) 응답이면 실패로 본다. 앱은 따라가지 않는다.
// - 목록과 모든 파일을 받아 크기·지문(SHA-256)을 목록과 비교한다.
// - 번호(--code 또는 환경변수 CATALOG_ACCESS_CODE)나 열쇠(CATALOG_ACCESS_TOKEN)를 주면 잠긴 저장소로 확인한다:
//   번호 없이는 목록·첫 악보 파일·첫 원본 파일이 401이어야 하고, 번호로 받은 열쇠로는 열려야 한다.
//   열쇠 없이 열리면 기본은 `주의:`이고, --strict면 실패다.
// - --expect <배포 폴더>: 실서버 catalog.json 바이트를 그 폴더의 catalog.json과 비교한다(다르면 어디가 다른지 알려 주고 실패).
// - --health: 목록과 같은 출처의 /health(주소 맨 앞, 번호 잠금 서버에만 있다)가 200인지 본다.
//   --expect-service <이름>을 주면 응답의 서비스 이름도 비교한다(--health를 함께 켠다).
// 이 도구는 인터넷에 요청을 보낸다. 올린 저장소 주소에만 보낸다(열쇠는 목록과 같은 출처에만 붙인다).
// 번호·열쇠는 출력하지 않는다.
const MAX_ASSET = 20 * 1024 * 1024;
const here = fileURLToPath(new URL('.', import.meta.url));

export async function checkLive(catalogURL, {code, token, fetcher = fetch, allowInsecureLocalhost = false, log = () => {},
  expect, health = false, expectService, strict = false} = {}) {
  const base = new URL(catalogURL);
  const local = allowInsecureLocalhost && base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname);
  if (!local && (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash)) {
    throw new Error('링크는 https://로 시작하고 아이디·비밀번호·물음표(?)·#이 없어야 앱에 등록됩니다');
  }
  const note = [];
  if (!base.pathname.endsWith('/catalog.json')) note.push('링크가 catalog.json으로 끝나지 않습니다. 팀원이 그대로 넣을 링크가 맞는지 확인하세요');
  const get = async (url, headers = {}, init = {}) => {
    const response = await fetcher(url, {redirect: 'manual', headers, ...init});
    // 브라우저형 fetch는 'manual'일 때 opaqueredirect(상태 0)를 준다.
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      throw new Error(`${url} 이(가) 다른 주소로 넘겨줍니다(리디렉트${response.headers?.get?.('location') ? ' → ' + response.headers.get('location') : ''}). 앱은 따라가지 않으니 최종 주소로 목록을 다시 만들어 올려야 합니다`);
    }
    return response;
  };
  // 잠긴 저장소인데 열쇠 없이 열리는 곳(--strict면 실패로 끝낸다).
  const exposed = [];
  const expected = expect ? await readExpected(expect) : undefined;

  if (health || expectService) {
    // /health는 출처의 맨 앞에 있다(번호 잠금 서버). 열쇠는 보내지 않는다(서버도 요구하지 않는다).
    const healthURL = new URL('/health', base).href;
    const reply = await get(healthURL);
    if (reply.status !== 200) throw new Error(`${healthURL} 응답이 ${reply.status}입니다(/health는 번호 잠금 서버에만 있습니다. 정적 호스팅이면 --health를 빼세요)`);
    let body;
    try { body = JSON.parse(await reply.text()); } catch { throw new Error(`${healthURL} 응답이 JSON이 아닙니다`); }
    if (body?.status !== 'ok') throw new Error(`${healthURL} 응답의 status가 "ok"가 아닙니다`);
    if (expectService && body.service !== expectService) {
      throw new Error(`${healthURL}의 서비스 이름이 ${JSON.stringify(body.service)}입니다(기대: ${JSON.stringify(expectService)}). 다른 서버에 올렸는지 확인하세요`);
    }
    log(`/health 200${typeof body.service === 'string' ? ` (서비스 ${body.service})` : ''}`);
  }

  let bearer = token;
  const locked = Boolean(code || token);
  if (code) {
    const exchange = await get(new URL('/api/access', base).href, {'Content-Type': 'application/json'},
      {method: 'POST', body: JSON.stringify({code})});
    if (exchange.status === 401) throw new Error('접근 번호가 맞지 않습니다(서버의 CATALOG_ACCESS_CODE_SHA256과 다름)');
    if (exchange.status === 429) throw new Error('번호 확인을 너무 자주 했습니다(대략 1분에 5번). 잠시 뒤 다시 하세요');
    if (exchange.status === 503) throw new Error('서버에 접근 번호 설정이 아직 없습니다(비밀값 CATALOG_ACCESS_CODE_SHA256·CATALOG_ACCESS_TOKEN, 속도 제한 ACCESS_RATE_LIMIT)');
    if (!exchange.ok) throw new Error(`번호 확인 응답이 이상합니다(${exchange.status})`);
    bearer = (await exchange.json()).accessToken;
    if (typeof bearer !== 'string' || bearer.length < 32 || bearer.length > 512) throw new Error('번호 확인 응답에 열쇠(accessToken)가 없거나 길이가 맞지 않습니다');
    log('접근 번호로 열쇠를 받았습니다(열쇠는 표시하지 않습니다)');
  }
  if (locked) {
    const anonymous = await get(base.href);
    if (anonymous.status !== 401) exposed.push(`열쇠 없이도 목록이 열립니다(응답 ${anonymous.status}). 잠긴 저장소가 아닌지 확인하세요`);
    else log('열쇠 없이는 401로 막힙니다');
  }
  const sameOrigin = url => new URL(url).origin === base.origin;
  const authorization = url => bearer && sameOrigin(url) ? {Authorization: `Bearer ${bearer}`} : {};

  const response = await get(base.href, authorization(base.href));
  if (response.status === 401) throw new Error('목록이 401입니다. 잠긴 저장소라면 --code(접근 번호)를 주세요');
  if (response.status !== 200) throw new Error(`목록 응답이 ${response.status}입니다(주소와 올린 위치를 확인하세요)`);
  const liveBytes = Buffer.from(await response.arrayBuffer());
  if (liveBytes.length > 1024 * 1024) throw new Error('목록이 1 MiB를 넘습니다');
  let catalog;
  try { catalog = JSON.parse(liveBytes.toString('utf8')); } catch { throw new Error('목록이 JSON이 아닙니다(호스팅이 다른 화면을 돌려주고 있을 수 있습니다)'); }
  const schema = JSON.parse(await readFile(join(here, '..', 'schema', 'catalog.schema.json'), 'utf8'));
  const problems = validate(schema, catalog, {maxErrors: 5});
  if (problems.length) throw new Error(`목록이 형식과 다릅니다: ${problems.join('; ')}`);
  if (expected) {
    const differences = compareCatalogs(expected, liveBytes, catalog);
    if (differences.length) throw new Error(`실서버 목록이 배포 폴더(${expect})의 catalog.json과 다릅니다:\n  - ${differences.join('\n  - ')}`);
    log(`실서버 목록이 배포 폴더의 catalog.json과 바이트까지 같습니다(${liveBytes.length}바이트)`);
  }
  if (locked) {
    // 목록만 막고 파일은 열린 서버를 잡는다: 첫 악보·첫 원본을 열쇠 없이 받아 본다.
    // 다른 출처의 파일은 앱도 열쇠를 보내지 않으므로(열려 있어야 받는다) 보지 않는다.
    for (const kind of ['score', 'source']) {
      const sample = catalog.entries.find(entry => entry.kind === kind);
      if (!sample || !sameOrigin(sample.url)) continue;
      const anonymousFile = await get(sample.url);
      const label = kind === 'score' ? '악보' : '원본';
      if (anonymousFile.status !== 401) exposed.push(`열쇠 없이도 ${label} 파일이 열립니다(응답 ${anonymousFile.status}, ${sample.url})`);
      else log(`열쇠 없이는 ${label} 파일도 401로 막힙니다`);
    }
  }

  let checked = 0;
  // 항목 파일과 새 기능판(variants)을 같은 규칙으로 받는다: https, 리디렉트 거절, 열쇠는 같은 출처에만, 크기·지문 대조.
  const files = catalog.entries.flatMap(entry => [{label: `"${entry.title}"`, url: entry.url, sha256: entry.sha256},
    ...(entry.variants ?? []).map((variant, index) => ({label: `"${entry.title}" variants[${index}]`, url: variant.url, sha256: variant.sha256}))]);
  for (const file of files) {
    const url = new URL(file.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`${file.label} 파일 주소가 https://가 아니거나 아이디·비밀번호가 붙어 있습니다 (${file.url})`);
    const asset = await get(file.url, authorization(file.url));
    if (asset.status !== 200) throw new Error(`${file.label} 파일 응답이 ${asset.status}입니다 (${file.url}). 올린 위치가 목록을 만들 때 쓴 주소와 같은지 확인하세요`);
    const bytes = Buffer.from(await asset.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_ASSET) throw new Error(`${file.label} 파일 크기가 허용 범위를 벗어납니다`);
    if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw new Error(`${file.label} 파일 지문(SHA-256)이 목록과 다릅니다. 목록과 파일을 같은 때에 올렸는지 확인하세요`);
    checked++;
  }
  if (catalog.publisher?.markURL) {
    const mark = await get(catalog.publisher.markURL, authorization(catalog.publisher.markURL));
    if (mark.status !== 200 || createHash('sha256').update(Buffer.from(await mark.arrayBuffer())).digest('hex') !== catalog.publisher.markSHA256) {
      note.push('팀 로고가 받아지지 않거나 지문이 다릅니다(로고만 앱에서 빠집니다)');
    }
  }
  if (strict && exposed.length) throw new Error(`잠긴 저장소가 열쇠 없이 열립니다(--strict):\n  - ${exposed.join('\n  - ')}`);
  return {entries: catalog.entries.length, checked, locked, notes: [...exposed, ...note], exposed, expected: Boolean(expected)};
}

async function readExpected(folder) {
  const path = join(folder, 'catalog.json');
  try { return await readFile(path); } catch (error) {
    throw new Error(`배포 폴더에서 catalog.json을 읽지 못했습니다(${path}: ${error.code ?? error.message})`);
  }
}

// 배포 폴더의 목록과 실서버 목록의 차이를 사람이 읽을 수 있게 적는다. 바이트가 같으면 빈 배열.
export function compareCatalogs(localBytes, liveBytes, liveCatalog) {
  if (Buffer.compare(localBytes, liveBytes) === 0) return [];
  let offset = 0;
  while (offset < localBytes.length && offset < liveBytes.length && localBytes[offset] === liveBytes[offset]) offset++;
  const differences = [`바이트가 다릅니다: 배포 폴더 ${localBytes.length}바이트, 실서버 ${liveBytes.length}바이트, 처음 다른 위치 ${offset}바이트째`];
  let local;
  try { local = JSON.parse(localBytes.toString('utf8')); } catch {
    differences.push('배포 폴더의 catalog.json이 JSON이 아닙니다');
    return differences;
  }
  const key = entry => `${entry.kind}:${entry.id}`;
  const name = entry => `${entry.kind === 'source' ? '원본' : '악보'} "${entry.title}" (${entry.id})`;
  const localEntries = new Map((Array.isArray(local.entries) ? local.entries : []).map(entry => [key(entry), entry]));
  const liveEntries = new Map(liveCatalog.entries.map(entry => [key(entry), entry]));
  const listed = [];
  for (const [id, entry] of localEntries) if (!liveEntries.has(id)) listed.push(`실서버에 없는 항목: ${name(entry)}`);
  for (const [id, entry] of liveEntries) if (!localEntries.has(id)) listed.push(`배포 폴더에 없는 항목(실서버에만 있음): ${name(entry)}`);
  for (const [id, entry] of localEntries) {
    const live = liveEntries.get(id);
    if (!live) continue;
    const fields = [...new Set([...Object.keys(entry), ...Object.keys(live)])]
      .filter(field => JSON.stringify(entry[field]) !== JSON.stringify(live[field]));
    if (fields.length) listed.push(`내용이 다른 항목: ${name(entry)} — 칸 ${fields.join(', ')}`);
  }
  const top = [...new Set([...Object.keys(local), ...Object.keys(liveCatalog)])]
    .filter(field => field !== 'entries' && JSON.stringify(local[field]) !== JSON.stringify(liveCatalog[field]));
  if (top.length) listed.push(`목록 칸이 다릅니다: ${top.join(', ')}`);
  if (!listed.length && [...localEntries.keys()].join('\n') !== [...liveEntries.keys()].join('\n')) listed.push('항목 순서가 다릅니다');
  if (!listed.length) listed.push('항목과 칸은 같고 쓰는 모양(띄어쓰기·칸 순서·끝 줄바꿈 등)만 다릅니다');
  const limit = 20;
  differences.push(...listed.slice(0, limit));
  if (listed.length > limit) differences.push(`… 그 밖에 ${listed.length - limit}건 더`);
  return differences;
}

export const USAGE = [
  '사용법: node tools/check-live.mjs <https://…/catalog.json> [--expect 배포폴더] [--health] [--expect-service 이름] [--strict] [--code 접근번호]',
  '  --expect 배포폴더      실서버 catalog.json이 그 폴더의 catalog.json과 바이트까지 같은지 봅니다',
  '  --health               같은 출처의 /health가 200인지 봅니다(번호 잠금 서버용. 정적 호스팅에는 없습니다)',
  '  --expect-service 이름  /health 응답의 서비스 이름도 비교합니다(--health 포함)',
  '  --strict               잠긴 저장소가 열쇠 없이 열리면 주의가 아니라 실패로 끝냅니다',
  '번호·열쇠는 환경변수 CATALOG_ACCESS_CODE · CATALOG_ACCESS_TOKEN 으로도 줄 수 있습니다(명령 기록에 남기지 않으려면 환경변수 권장).'
].join('\n');

// 명령줄을 읽는다. 잘못되면 Error(사용법과 함께 보여 줄 이유).
export function parseArgs(args) {
  const options = {health: false, strict: false};
  const valued = {'--code': 'code', '--expect': 'expect', '--expect-service': 'expectService'};
  let link;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (Object.hasOwn(valued, arg)) {
      const value = args[++index];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} 뒤에 값이 필요합니다`);
      options[valued[arg]] = value;
    } else if (arg === '--health') options.health = true;
    else if (arg === '--strict') options.strict = true;
    else if (arg.startsWith('--')) throw new Error(`모르는 옵션입니다: ${arg}`);
    else if (link) throw new Error('주소는 하나만 줄 수 있습니다');
    else link = arg;
  }
  if (!link) throw new Error('확인할 catalog.json 주소가 필요합니다');
  if (options.expectService) options.health = true;
  return {link, ...options};
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  let parsed;
  try { parsed = parseArgs(process.argv.slice(2)); } catch (error) {
    console.error(`${error.message}\n${USAGE}`);
    process.exit(2);
  }
  const {link, code, ...options} = parsed;
  try {
    const report = await checkLive(link, {
      ...options,
      code: code ?? process.env.CATALOG_ACCESS_CODE,
      token: process.env.CATALOG_ACCESS_TOKEN,
      log: message => console.log(`- ${message}`)
    });
    console.log(`확인 통과: 목록 ${report.entries}개 항목, 파일 ${report.checked}개의 지문이 모두 맞습니다${report.locked ? ' (잠긴 저장소)' : ''}${report.expected ? ', 배포 폴더의 목록과 바이트까지 같습니다' : ''}.`);
    for (const message of report.notes) console.log(`주의: ${message}`);
  } catch (error) {
    console.error(`확인 실패: ${error.message}`);
    process.exit(1);
  }
}
