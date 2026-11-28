import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createWorker, digest} from './worker.mjs';

const access = 'test-access-key-with-at-least-32-characters';
const worker = createWorker();

// 가짜 파일 저장소: 요청이 열쇠 없이(Authorization 없이) 파일 쪽으로 넘어가는지도 확인한다.
function environment(overrides = {}) {
  return {CATALOG_ACCESS_TOKEN: access,
    ASSETS: {fetch: async request => {
      assert.equal(request.headers.get('Authorization'), null, '열쇠는 파일 저장소로 넘기지 않는다');
      return new Response(`asset:${new URL(request.url).pathname}`, {headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600'}});
    }}, ...overrides};
}
function request(path, {method = 'GET', body, token = access, headers = {}} = {}) {
  return new Request('https://scores.example' + path, {method,
    headers: {...headers, ...(token ? {Authorization: `Bearer ${token}`} : {}), ...(body !== undefined ? {'Content-Type': 'application/json'} : {})},
    ...(body !== undefined ? {body: JSON.stringify(body)} : {})});
}
const hash = value => createHash('sha256').update(value).digest('hex');
const limiter = (allowed = true) => ({calls: [], async limit(arg) { this.calls.push(arg); return {success: allowed}; }});
const withCode = (code, extra = {}) => environment({CATALOG_ACCESS_CODE_SHA256: hash(code), ACCESS_RATE_LIMIT: limiter(), ...extra});
const post = (code, headers) => request('/api/access', {method: 'POST', body: {code}, token: null, headers});

test('/health는 열쇠 없이 최소 정보만 돌려준다', async () => {
  const response = await worker.fetch(request('/health', {token: null}), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {service: 'na-batucada-catalog-kit', status: 'ok'});
  assert.match(response.headers.get('Cache-Control'), /no-store/);
});

test('목록·악보·원본·로고는 열쇠가 있어야 나가고, 응답은 공용 캐시에 남지 않는다', async () => {
  const sha = 'a'.repeat(64);
  const paths = ['/catalog.json', `/scores/${sha}.json`, `/sources/${sha}.png`, `/sources/${sha}.pdf`, '/publisher/mark.png', '/publisher/mark.jpg'];
  for (const path of paths) {
    assert.equal((await worker.fetch(request(path, {token: null}), environment())).status, 401, path);
    assert.equal((await worker.fetch(request(path, {token: 'wrong-key-with-at-least-32-characters!!'}), environment())).status, 401, path);
    const ok = await worker.fetch(request(path), environment());
    assert.equal(ok.status, 200, path);
    assert.equal(await ok.text(), `asset:${path}`);
    assert.equal(ok.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(ok.headers.get('Vary'), 'Authorization');
    assert.equal(ok.headers.get('X-Content-Type-Options'), 'nosniff');
  }
  assert.equal((await worker.fetch(request('/catalog.json', {method: 'HEAD'}), environment())).status, 200);
});

test('목록에 없는 경로·방법은 열쇠가 있어도 거절한다(앱이 쓰지 않는 알림·기기·관리자 경로 포함)', async () => {
  for (const path of ['/', '/secret.txt', '/scores/abc.json', '/_headers', '/api/status', '/api/publish',
    `/api/devices/${randomUUID()}`, '/sources/' + 'a'.repeat(64) + '.exe']) {
    const response = await worker.fetch(request(path), environment());
    assert.ok([404, 405].includes(response.status), `${path} → ${response.status}`);
  }
  for (const method of ['POST', 'PUT', 'DELETE']) {
    assert.equal((await worker.fetch(request('/catalog.json', {method, body: {}}), environment())).status, 405);
  }
  // 열쇠가 없으면 존재 여부도 알려 주지 않는다
  assert.equal((await worker.fetch(request('/api/publish', {method: 'POST', body: {}, token: null}), environment())).status, 401);
});

test('열쇠 비밀값이 없거나 짧으면 아무것도 내주지 않는다', async () => {
  for (const CATALOG_ACCESS_TOKEN of [undefined, '', 'short']) {
    const response = await worker.fetch(request('/catalog.json', {token: 'short'}), environment({CATALOG_ACCESS_TOKEN}));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {error: 'access_not_configured'});
  }
});

test('접근 번호는 열쇠 없이 보내 열쇠로 바꾼다(앱이 기대하는 응답 모양)', async () => {
  const env = withCode('1234');
  const response = await worker.fetch(post('1234', {'CF-Connecting-IP': '203.0.113.7'}), env);
  assert.equal(response.status, 200);
  const {accessToken} = await response.json();
  assert.equal(accessToken, access);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  // 속도 제한은 IP의 지문으로 센다(IP 원문을 넘기지 않는다)
  assert.deepEqual(env.ACCESS_RATE_LIMIT.calls, [{key: await digest('203.0.113.7')}]);
  // 받은 열쇠로 목록을 연다
  assert.equal((await worker.fetch(request('/catalog.json', {token: accessToken}), env)).status, 200);
  // 지문은 공백·대문자가 섞여도 같은 값으로 읽는다
  const padded = withCode('1234', {CATALOG_ACCESS_CODE_SHA256: ` ${hash('1234').toUpperCase()}\n`});
  assert.equal((await worker.fetch(post('1234'), padded)).status, 200);
});

test('틀린 번호·모양이 틀린 번호·잘못된 요청은 열쇠를 알려 주지 않는다', async () => {
  const env = withCode('1234');
  const attempts = [[post('9999'), 401, 'invalid_code'], [post('123'), 400, 'invalid_code'], [post('1234567890123'), 400, 'invalid_code'],
    [post('12a4'), 400, 'invalid_code'], [post(1234), 400, 'invalid_code']];
  for (const [req, status, error] of attempts) {
    const response = await worker.fetch(req, env);
    assert.equal(response.status, status);
    const text = await response.text();
    assert.equal(JSON.parse(text).error, error);
    assert.equal(text.includes(access), false);
  }
  const notJSON = new Request('https://scores.example/api/access', {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: '1234'});
  assert.equal((await worker.fetch(notJSON, env)).status, 415);
  const broken = new Request('https://scores.example/api/access', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{nope'});
  assert.equal((await worker.fetch(broken, env)).status, 400);
  const big = new Request('https://scores.example/api/access', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({code: '1'.repeat(3000)})});
  assert.equal((await worker.fetch(big, env)).status, 413);
  assert.equal((await worker.fetch(request('/api/access', {token: null}), env)).status, 405);
});

test('번호 확인은 비밀값과 속도 제한기가 모두 있어야 열리고, 없으면 닫힌 채 503이다', async () => {
  for (const env of [environment(), withCode('1234', {CATALOG_ACCESS_CODE_SHA256: 'not-a-digest'}),
    withCode('1234', {ACCESS_RATE_LIMIT: undefined}), withCode('1234', {CATALOG_ACCESS_TOKEN: 'short'})]) {
    const response = await worker.fetch(post('1234'), env);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {error: 'access_code_not_configured'});
  }
});

test('번호 시도는 번호를 비교하기 전에 속도 제한에 걸린다', async () => {
  const blocked = withCode('1234', {ACCESS_RATE_LIMIT: limiter(false)});
  const response = await worker.fetch(post('1234'), blocked);
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), {error: 'rate_limited'});
});

test('읽기 속도 제한이 걸리면 429이다', async () => {
  const response = await worker.fetch(request('/catalog.json'), environment({READ_RATE_LIMIT: limiter(false)}));
  assert.equal(response.status, 429);
});

test('wrangler 틀: 파일보다 서버가 먼저, 미리보기 주소 끔, 알림용 설정 없음, 계정·id는 자리표시', async () => {
  const text = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.assets.not_found_handling, 'none');
  assert.equal(config.preview_urls, false);
  assert.equal(config.main, 'src/worker.mjs');
  assert.deepEqual(config.ratelimits.map(item => item.name).sort(), ['ACCESS_RATE_LIMIT', 'READ_RATE_LIMIT']);
  assert.equal(config.ratelimits.find(item => item.name === 'ACCESS_RATE_LIMIT').simple.limit, 5);
  assert.equal(config.kv_namespaces, undefined);
  assert.equal(config.vars, undefined);
  assert.match(config.account_id, /^<.*>$/);
  assert.match(config.name, /^<.*>$/);
  assert.doesNotMatch(text, /[0-9a-f]{32}/i);
});

test('서버 프로그램은 알림·기기 등록·관리자 기능을 갖지 않는다', async () => {
  const source = await readFile(new URL('./worker.mjs', import.meta.url), 'utf8');
  for (const word of ['AP' + 'NS', 'ap' + 'ns', 'DEVICES', 'ADMIN', 'api/devices', 'api/publish', 'api/status']) {
    assert.equal(source.includes(word), false, word);
  }
});
