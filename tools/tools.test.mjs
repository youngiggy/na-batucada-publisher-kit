import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {validate} from './schema-lite.mjs';
import {hashCode, makeKey} from './secrets.mjs';
import {checkLive, compareCatalogs, parseArgs} from './check-live.mjs';
import {scan} from './leak-scan.mjs';

const kit = new URL('../', import.meta.url).pathname;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('schema-lite: 모르는 낱말은 통과시키지 않고 오류를 낸다', () => {
  assert.deepEqual(validate({type: 'object', required: ['a'], properties: {a: {type: 'integer', minimum: 1}}}, {a: 1}), []);
  assert.equal(validate({type: 'object', required: ['a']}, {}).length, 1);
  assert.equal(validate({properties: {a: {enum: [1, 2]}}}, {a: 3}).length, 1);
  assert.equal(validate({type: 'array', uniqueItems: true}, [1, 1]).length, 1);
  assert.equal(validate({properties: {a: {format: 'uuid'}}}, {a: 'x'}).length, 1);
  assert.throws(() => validate({oneOf: []}, 1), /oneOf/);
  assert.throws(() => validate({$ref: 'http://x/y'}, 1), /\$ref/);
  const conditional = {if: {required: ['a']}, then: {required: ['b']}};
  assert.deepEqual(validate(conditional, {}), []);
  assert.equal(validate(conditional, {a: 1}).length, 1);
});

test('schema-lite: 글자 수는 앱처럼 글자 단위로 센다(이모지 120자 제목, shared/fixtures/score-cases.json)', async t => {
  // 앱 저장소 안에서만 공유 fixture가 있다. 공개 묶음만 받은 곳에서는 건너뛴다.
  const fixtures = new URL('../../../shared/fixtures/scores/', import.meta.url).pathname;
  let ok, over;
  try {
    ok = JSON.parse(await readFile(join(fixtures, 'emoji-title-120.json'), 'utf8'));
    over = JSON.parse(await readFile(join(fixtures, 'emoji-title-121.json'), 'utf8'));
  } catch { t.skip('앱 저장소의 shared/fixtures가 없음'); return; }
  const schema = JSON.parse(await readFile(join(kit, 'schema/score.schema.json'), 'utf8'));
  assert.deepEqual(validate(schema, ok), []);
  assert.deepEqual(validate(schema, over), ['.title: 글자 수가 120자 이하여야 합니다']);
  assert.deepEqual(validate({maxLength: 1}, '👨‍👩‍👧'), []);
  assert.equal(validate({maxLength: 1}, 'e\u0301x').length, 1);
});

test('schema-lite: not은 안쪽이 맞으면 실패시킨다', () => {
  const noB = {not: {required: ['b']}};
  assert.deepEqual(validate(noB, {a: 1}), []);
  assert.equal(validate(noB, {b: 1}).length, 1);
});

test('악보 스키마: 형식 버전별로 쓸 수 없는 칸을 거절한다(앱 검증기와 같은 판정, 2026-11-27)', async () => {
  const schema = JSON.parse(await readFile(join(kit, 'schema/score.schema.json'), 'utf8'));
  const note = (n, beat, extra = {}) => ({id: `00000000-0000-0000-0001-00000000000${n}`, beat, velocity: 0.75, isAccent: false, ...extra});
  const base = () => ({id: '00000000-0000-0000-0000-000000000000', title: 't', bpm: 100, beatsPerBar: 4, barCount: 2,
    tracks: [{id: '00000000-0000-0000-0000-000000000001', name: 'Caixa', sound: 'caixa', notes: [note(1, 0), note(2, 1)]}],
    reviewNote: '', isReviewed: false, createdAt: 0});
  const meter = {numerator: 4, denominator: 4};
  const sections = [{startBar: 0, barCount: 2, notatedMeter: meter, bpm: 100}];
  const cases = [
    ['v1 기본', {formatVersion: 1}, true],
    ['v1 + notatedMeter', {formatVersion: 1, notatedMeter: meter}, false],
    ['v1 + expression', {formatVersion: 1, expression: true}, false],
    ['v2 + notatedMeter·expression', {formatVersion: 2, notatedMeter: meter, expression: true}, true],
    ['v2 + timingSections', {formatVersion: 2, timingSections: sections}, false],
    ['v3 + timingSections', {formatVersion: 3, timingSections: sections}, true],
    ['formatVersion 없음 + timingSections·expression', {timingSections: sections, expression: true}, true],
    ['v1 + 기능 선언(앱도 받음)', {formatVersion: 1, requiredFeatures: ['note-expression-v1']}, true],
  ];
  for (const [name, change, ok] of cases) {
    const score = base();
    const {expression, ...rest} = change;
    Object.assign(score, rest);
    if (expression) score.tracks[0].notes[0].expression = {hand: 'right'};
    assert.equal(validate(schema, score).length === 0, ok, name);
  }
});

test('도구를 심볼릭 링크 경로로 실행해도 실제로 돈다(macOS /tmp·/var 같은 링크 경로)', async () => {
  const {symlink, mkdtemp, rm} = await import('node:fs/promises');
  const {tmpdir} = await import('node:os');
  const {spawnSync} = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'kit-link-'));
  const link = join(dir, 'kit');
  try {
    await symlink(kit, link);
    const result = spawnSync(process.execPath, [join(link, 'tools/verify.mjs'), join(dir, 'no-such-output')], {encoding: 'utf8'});
    assert.notEqual(result.status, 0, '없는 폴더를 검사하면 실패해야 한다(전에는 링크 경로에서 아무것도 안 하고 0으로 끝났다)');
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

test('권리 표기 해석이 두 앱과 같다(공유 fixture attribution-cases.json의 read 사례)', async t => {
  const {readAttribution} = await import('./rights.mjs');
  const {existsSync} = await import('node:fs');
  const fixture = join(kit, '../../shared/fixtures/attribution-cases.json');
  if (!existsSync(fixture)) { t.skip('공개 묶음만 있는 곳에는 shared/가 없다'); return; }
  const cases = JSON.parse(await readFile(fixture, 'utf8')).read;
  const sorted = value => value && Object.fromEntries(Object.entries(value).sort());
  for (const item of cases) {
    const got = readAttribution(item.ext?.attribution).attribution ?? null;
    assert.deepEqual(sorted(got), sorted(item.expect.attribution ?? null), item.name);
  }
});

test('접근 번호 지문과 열쇠 만들기', () => {
  // 1234의 SHA-256(서버가 비교하는 값과 같은 방식)
  assert.equal(hashCode('1234'), '03ac674216f3e15c761e' + 'e1a5e255f067953623c8b388b4459e13f978d7c846f4');
  for (const bad of ['', '123', '1234567890123', 'abcd', '12 34', '１２３４']) assert.throws(() => hashCode(bad), /4~12/);
  const key = makeKey();
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.notEqual(key, makeKey());
});

// 가짜 호스팅: 주소 → 응답
function hosting(files, {redirect, token, tamper} = {}) {
  return async (url, init = {}) => {
    const path = new URL(url).pathname;
    const auth = init.headers?.Authorization;
    if (path === '/api/access') {
      const code = JSON.parse(init.body).code;
      return code === '1234' ? Response.json({accessToken: token}) : Response.json({error: 'invalid_code'}, {status: 401});
    }
    if (token && auth !== `Bearer ${token}`) return Response.json({error: 'unauthorized'}, {status: 401});
    if (redirect === path) return new Response(null, {status: 301, headers: {location: 'https://other.example/x'}});
    const body = files[path];
    if (body === undefined) return new Response('nope', {status: 404});
    return new Response(tamper === path ? Buffer.concat([Buffer.from(body), Buffer.from('x')]) : body);
  };
}
async function publicSite() {
  const score = Buffer.from(JSON.stringify({a: 1}));
  const scoreEntry = {id: randomUUID(), collection: {repertoire: 'r', version: 'v'}, title: '악보', kind: 'score', scoreSchemaVersion: 4,
    url: `https://team.example/scores/${sha(score)}.json`, sha256: sha(score)};
  const catalog = Buffer.from(JSON.stringify({catalogVersion: 1, entries: [scoreEntry]}));
  return {files: {'/catalog.json': catalog, [`/scores/${sha(score)}.json`]: score}, scorePath: `/scores/${sha(score)}.json`};
}

test('check-live: 정상 공개 저장소는 통과하고, 리디렉트·404·지문 불일치는 이유와 함께 실패한다', async () => {
  const {files, scorePath} = await publicSite();
  const ok = await checkLive('https://team.example/catalog.json', {fetcher: hosting(files)});
  assert.deepEqual([ok.entries, ok.checked, ok.locked, ok.notes], [1, 1, false, []]);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting(files, {redirect: '/catalog.json'})}), /리디렉트.*other\.example/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting(files, {redirect: scorePath})}), /리디렉트/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting({'/catalog.json': files['/catalog.json']})}), /404/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting(files, {tamper: scorePath})}), /지문/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting({'/catalog.json': Buffer.from('<html>')})}), /JSON이 아닙니다/);
  await assert.rejects(checkLive('http://team.example/catalog.json', {fetcher: hosting(files)}), /https/);
  await assert.rejects(checkLive('https://team.example/catalog.json?x=1', {fetcher: hosting(files)}), /https/);
  const odd = await checkLive('https://team.example/list.json', {fetcher: hosting({...files, '/list.json': files['/catalog.json']})});
  assert.match(odd.notes[0], /catalog\.json으로 끝나지/);
});

test('check-live: 잠긴 저장소는 번호로 열쇠를 받아 열리고, 틀린 번호는 실패한다', async () => {
  const {files} = await publicSite();
  const token = 'k'.repeat(64);
  const locked = await checkLive('https://team.example/catalog.json', {code: '1234', fetcher: hosting(files, {token})});
  assert.deepEqual([locked.locked, locked.checked, locked.notes], [true, 1, []]);
  await assert.rejects(checkLive('https://team.example/catalog.json', {code: '9999', fetcher: hosting(files, {token})}), /번호가 맞지 않/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting(files, {token})}), /401/);
  // 열쇠 없이도 열리는 저장소에 번호를 주면 경고
  const open = await checkLive('https://team.example/catalog.json', {token, fetcher: async (url, init) => hosting(files)(url, {...init, headers: {}})});
  assert.match(open.notes[0], /열쇠 없이도/);
});

test('check-live: 열쇠는 목록과 같은 출처에만 붙인다', async () => {
  const {files} = await publicSite();
  const entries = JSON.parse(files['/catalog.json']);
  entries.entries[0].url = entries.entries[0].url.replace('team.example', 'cdn.example');
  const seen = [];
  const fetcher = async (url, init = {}) => {
    seen.push([new URL(url).host, init.headers?.Authorization !== undefined]);
    const path = new URL(url).pathname;
    return path === '/catalog.json' ? new Response(JSON.stringify(entries)) : new Response(files[path]);
  };
  await checkLive('https://team.example/catalog.json', {token: 'k'.repeat(64), fetcher});
  assert.deepEqual(seen.filter(([host]) => host === 'cdn.example').map(([, sent]) => sent), [false]);
});

test('check-live: 새 기능판(variants)도 앱처럼 받아 지문·리디렉트를 확인하고, 열쇠는 같은 출처에만 붙인다', async () => {
  const {files} = await publicSite();
  const full = Buffer.from(JSON.stringify({a: 2}));
  const fullPath = `/scores/${sha(full)}.json`;
  const catalog = JSON.parse(files['/catalog.json']);
  catalog.entries[0].variants = [{requires: ['notation-v1', 'circle-x-notehead-v1'], url: `https://team.example${fullPath}`, sha256: sha(full), scoreSchemaVersion: 4}];
  const site = {...files, '/catalog.json': Buffer.from(JSON.stringify(catalog)), [fullPath]: full};
  const ok = await checkLive('https://team.example/catalog.json', {fetcher: hosting(site)});
  assert.deepEqual([ok.entries, ok.checked], [1, 2]);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting(site, {tamper: fullPath})}), /variants\[0\].*지문/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting(site, {redirect: fullPath})}), /리디렉트/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {fetcher: hosting({...site, [fullPath]: undefined})}), /variants\[0\].*404/);
  catalog.entries[0].variants[0].url = `https://cdn.example${fullPath}`;
  const seen = [];
  const fetcher = async (url, init = {}) => {
    seen.push([new URL(url).host, init.headers?.Authorization !== undefined]);
    const path = new URL(url).pathname;
    return path === '/catalog.json' ? new Response(JSON.stringify(catalog)) : new Response(site[path]);
  };
  await checkLive('https://team.example/catalog.json', {token: 'k'.repeat(64), fetcher});
  assert.deepEqual(seen.filter(([host]) => host === 'cdn.example').map(([, sent]) => sent), [false]);
});

async function lockedSite() {
  const {files, scorePath} = await publicSite();
  const source = Buffer.from('source-bytes');
  const sourcePath = `/sources/${sha(source)}.png`;
  const catalog = JSON.parse(files['/catalog.json']);
  catalog.entries.push({id: randomUUID(), collection: {repertoire: 'r', version: 'v'}, title: '원본', kind: 'source',
    scoreSchemaVersion: 1, url: `https://team.example${sourcePath}`, sha256: sha(source)});
  return {files: {...files, '/catalog.json': Buffer.from(JSON.stringify(catalog)), [sourcePath]: source}, scorePath, sourcePath};
}

async function withFolder(bytes, body) {
  const {mkdtemp, writeFile, rm} = await import('node:fs/promises');
  const {tmpdir} = await import('node:os');
  const dir = await mkdtemp(join(tmpdir(), 'kit-expect-'));
  try {
    if (bytes !== undefined) await writeFile(join(dir, 'catalog.json'), bytes);
    return await body(dir);
  } finally { await rm(dir, {recursive: true, force: true}); }
}

test('check-live --expect: 배포 폴더의 catalog.json과 바이트까지 같으면 통과, 다르면 어디가 다른지 알려 주고 실패한다', async () => {
  const {files} = await publicSite();
  const live = files['/catalog.json'];
  await withFolder(live, async dir => {
    const ok = await checkLive('https://team.example/catalog.json', {expect: dir, fetcher: hosting(files)});
    assert.equal(ok.expected, true);
  });
  // 쓰는 모양만 다름(끝 줄바꿈)
  await withFolder(Buffer.concat([live, Buffer.from('\n')]), async dir => {
    await assert.rejects(checkLive('https://team.example/catalog.json', {expect: dir, fetcher: hosting(files)}),
      error => /바이트가 다릅니다: 배포 폴더 \d+바이트, 실서버 \d+바이트/.test(error.message) && /쓰는 모양/.test(error.message));
  });
  // 항목 차이: 로컬에만 있는 항목, 내용이 다른 항목, 목록 칸 차이
  const catalog = JSON.parse(live);
  const changed = structuredClone(catalog);
  changed.entries[0].title = '고친 제목';
  changed.entries.push({...catalog.entries[0], id: '00000000-0000-4000-8000-000000000001', title: '새 곡'});
  changed.publisher = {name: '팀'};
  await withFolder(Buffer.from(JSON.stringify(changed)), async dir => {
    const error = await checkLive('https://team.example/catalog.json', {expect: dir, fetcher: hosting(files)}).then(() => null, e => e);
    assert.ok(error);
    assert.match(error.message, /실서버에 없는 항목: 악보 "새 곡" \(00000000-0000-4000-8000-000000000001\)/);
    assert.match(error.message, /내용이 다른 항목: 악보 "고친 제목" .*칸 title/);
    assert.match(error.message, /목록 칸이 다릅니다: publisher/);
  });
  // 실서버에만 있는 항목
  const fewer = {...catalog, entries: []};
  await withFolder(Buffer.from(JSON.stringify(fewer)), async dir => {
    await assert.rejects(checkLive('https://team.example/catalog.json', {expect: dir, fetcher: hosting(files)}), /배포 폴더에 없는 항목\(실서버에만 있음\): 악보 "악보"/);
  });
  // 폴더에 catalog.json이 없으면 인터넷에 묻기 전에 실패
  let asked = false;
  await withFolder(undefined, async dir => {
    await assert.rejects(checkLive('https://team.example/catalog.json', {expect: dir, fetcher: async () => { asked = true; return new Response(''); }}), /catalog\.json을 읽지 못했습니다/);
  });
  assert.equal(asked, false);
});

test('compareCatalogs: 차이가 많으면 20건까지만 적고 나머지 수를 알린다', () => {
  const entry = n => ({id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, kind: 'score', title: `곡${n}`});
  const local = Buffer.from(JSON.stringify({catalogVersion: 1, entries: Array.from({length: 25}, (_, n) => entry(n))}));
  const liveCatalog = {catalogVersion: 1, entries: []};
  const lines = compareCatalogs(local, Buffer.from(JSON.stringify(liveCatalog)), liveCatalog);
  assert.equal(lines.length, 1 + 20 + 1);
  assert.match(lines.at(-1), /그 밖에 5건 더/);
  assert.deepEqual(compareCatalogs(local, local, JSON.parse(local)), []);
});

test('check-live --health: 같은 출처 맨 앞의 /health가 200이어야 하고, --expect-service는 서비스 이름까지 본다', async () => {
  const {files} = await publicSite();
  const seen = [];
  const withHealth = (body, status = 200) => async (url, init = {}) => {
    if (new URL(url).pathname === '/health') {
      seen.push([url, init.headers?.Authorization !== undefined]);
      return typeof body === 'string' ? new Response(body, {status}) : Response.json(body, {status});
    }
    return hosting(files)(url, init);
  };
  const ok = await checkLive('https://team.example/team/catalog.json', {health: true, fetcher: async (url, init) =>
    new URL(url).pathname === '/team/catalog.json' ? hosting(files)('https://team.example/catalog.json', init) : withHealth({service: 'kit', status: 'ok'})(url, init)});
  assert.equal(ok.entries, 1);
  assert.deepEqual(seen, [['https://team.example/health', false]]);
  await checkLive('https://team.example/catalog.json', {expectService: 'kit', token: 'k'.repeat(64),
    fetcher: async (url, init) => withHealth({service: 'kit', status: 'ok'})(url, {...init, headers: {}})});
  assert.equal(seen.at(-1)[1], false, '/health에는 열쇠를 보내지 않는다');
  await assert.rejects(checkLive('https://team.example/catalog.json', {expectService: 'kit', fetcher: withHealth({service: 'other', status: 'ok'})}), /서비스 이름이 "other".*기대: "kit"/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {health: true, fetcher: hosting(files)}), /\/health 응답이 404.*--health를 빼세요/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {health: true, fetcher: withHealth('<html>')}), /JSON이 아닙니다/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {health: true, fetcher: withHealth({status: 'down'})}), /status가 "ok"가 아닙니다/);
  // 켜지 않으면 정적 호스팅(/health 없음)에서도 통과
  const quiet = [];
  await checkLive('https://team.example/catalog.json', {fetcher: async (url, init) => { quiet.push(new URL(url).pathname); return hosting(files)(url, init); }});
  assert.ok(!quiet.includes('/health'));
});

test('check-live: 잠긴 저장소는 첫 악보·첫 원본 파일도 열쇠 없이 401이어야 하고, --strict면 열쇠 없이 열릴 때 실패한다', async () => {
  const {files, scorePath, sourcePath} = await lockedSite();
  const token = 'k'.repeat(64);
  const anonymous = [];
  const ok = await checkLive('https://team.example/catalog.json', {code: '1234', strict: true, fetcher: async (url, init = {}) => {
    if (!init.headers?.Authorization && init.method !== 'POST') anonymous.push(new URL(url).pathname);
    return hosting(files, {token})(url, init);
  }});
  assert.deepEqual([ok.locked, ok.checked, ok.exposed], [true, 2, []]);
  assert.deepEqual(anonymous, ['/catalog.json', scorePath, sourcePath]);

  // 목록만 막고 파일은 열어 둔 서버
  const leaky = async (url, init = {}) => new URL(url).pathname === '/catalog.json' ? hosting(files, {token})(url, init) : hosting(files)(url, init);
  const warned = await checkLive('https://team.example/catalog.json', {token, fetcher: leaky});
  assert.equal(warned.exposed.length, 2);
  assert.match(warned.notes[0], /열쇠 없이도 악보 파일이 열립니다\(응답 200/);
  assert.match(warned.notes[1], /열쇠 없이도 원본 파일이 열립니다/);
  await assert.rejects(checkLive('https://team.example/catalog.json', {token, strict: true, fetcher: leaky}), /--strict[\s\S]*악보 파일[\s\S]*원본 파일/);

  // 목록까지 열린 저장소(예전 주의:)도 --strict면 실패, 아니면 주의
  const open = async (url, init) => hosting(files)(url, {...init, headers: {}});
  assert.equal((await checkLive('https://team.example/catalog.json', {token, fetcher: open})).exposed.length, 3);
  await assert.rejects(checkLive('https://team.example/catalog.json', {token, strict: true, fetcher: open}), /열쇠 없이도 목록이 열립니다/);
  // 공개 저장소(번호·열쇠 없음)에는 --strict가 영향을 주지 않는다
  assert.equal((await checkLive('https://team.example/catalog.json', {strict: true, fetcher: hosting(files)})).checked, 2);
});

test('check-live: 다른 출처에 둔 파일은 열쇠 없이 열려야 하므로 401 표본으로 보지 않는다', async () => {
  const {files} = await lockedSite();
  const catalog = JSON.parse(files['/catalog.json']);
  for (const entry of catalog.entries) entry.url = entry.url.replace('team.example', 'cdn.example');
  const token = 'k'.repeat(64);
  const site = {...files, '/catalog.json': Buffer.from(JSON.stringify(catalog))};
  const fetcher = async (url, init = {}) => new URL(url).host === 'cdn.example' ? hosting(site)(url, init) : hosting(site, {token})(url, init);
  const report = await checkLive('https://team.example/catalog.json', {token, strict: true, fetcher});
  assert.deepEqual(report.exposed, []);
});

test('check-live: 이 묶음의 번호 잠금 서버(locked-worker)에 모든 새 옵션을 켜고 돌리면 통과한다', async () => {
  const {createWorker} = await import('../locked-worker/src/worker.mjs');
  const {files, sourcePath} = await lockedSite();
  const token = 'test-access-key-with-at-least-32-characters';
  const env = {CATALOG_ACCESS_TOKEN: token, CATALOG_ACCESS_CODE_SHA256: sha('1234'),
    ACCESS_RATE_LIMIT: {limit: async () => ({success: true})},
    ASSETS: {fetch: async request => {
      const body = files[new URL(request.url).pathname];
      return body === undefined ? new Response('nope', {status: 404}) : new Response(body);
    }}};
  const worker = createWorker();
  const fetcher = (url, init = {}) => worker.fetch(new Request(url, init), env);
  await withFolder(files['/catalog.json'], async dir => {
    const report = await checkLive('https://team.example/catalog.json', {code: '1234', expect: dir, expectService: 'na-batucada-catalog-kit', strict: true, fetcher});
    assert.deepEqual([report.locked, report.checked, report.exposed, report.expected], [true, 2, [], true]);
  });
  // 서버가 원본 파일만 열쇠 없이 내보내면(--strict) 실패
  const leaky = async (url, init = {}) => new URL(url).pathname === sourcePath ? hosting(files)(url, init) : fetcher(url, init);
  await assert.rejects(checkLive('https://team.example/catalog.json', {code: '1234', strict: true, fetcher: leaky}), /원본 파일이 열립니다/);
});

test('check-live 명령줄: 옵션을 읽고, 모르는 옵션·값 빠짐·주소 없음은 거절한다', () => {
  assert.deepEqual(parseArgs(['https://a.example/catalog.json']), {link: 'https://a.example/catalog.json', health: false, strict: false});
  assert.deepEqual(parseArgs(['--expect', 'out', 'https://a.example/catalog.json', '--strict', '--expect-service', 'svc']),
    {link: 'https://a.example/catalog.json', expect: 'out', expectService: 'svc', health: true, strict: true});
  assert.equal(parseArgs(['https://a.example/catalog.json', '--health']).health, true);
  assert.equal(parseArgs(['--code', '1234', 'https://a.example/catalog.json']).link, 'https://a.example/catalog.json');
  assert.throws(() => parseArgs(['https://a.example/catalog.json', '--expect']), /--expect 뒤에 값이 필요/);
  assert.throws(() => parseArgs(['https://a.example/catalog.json', '--expect', '--strict']), /값이 필요/);
  assert.throws(() => parseArgs(['https://a.example/catalog.json', '--nope']), /모르는 옵션/);
  assert.throws(() => parseArgs(['--strict']), /주소가 필요/);
  assert.throws(() => parseArgs(['https://a.example/catalog.json', 'https://b.example/catalog.json']), /하나만/);
});

test('check-live 명령줄: 잘못된 옵션이면 사용법과 함께 종료 코드 2, 번호는 출력에 나오지 않는다', async () => {
  const {spawnSync} = await import('node:child_process');
  const result = spawnSync(process.execPath, [join(kit, 'tools/check-live.mjs'), 'https://a.example/catalog.json', '--nope'],
    {encoding: 'utf8', env: {...process.env, CATALOG_ACCESS_CODE: '987654'}});
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--expect 배포폴더/);
  assert.doesNotMatch(result.stdout + result.stderr, /987654/);
});

test('묶음 안에 공개하면 안 되는 모양(계정 id·주소·비공개 폴더·이름 등)이 없다', async () => {
  const {findings} = await scan(kit);
  assert.deepEqual(findings, []);
});

test('누출 검사는 한 글자만 반복한 자리표시 지문은 건너뛰고, 같은 파일의 진짜 같은 값은 잡는다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'leak-'));
  await writeFile(join(dir, 'a.json'), JSON.stringify({sha256: 'a'.repeat(64)}));
  assert.deepEqual((await scan(dir)).findings, []);
  await writeFile(join(dir, 'b.json'), JSON.stringify({x: 'c'.repeat(64), y: '3f'.repeat(32)}));
  const {findings} = await scan(dir);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].file, 'b.json');
  assert.equal(findings[0].sample, '3f'.repeat(20));
});

test('예제 사본은 앱 내장 예제와 reviewNote 한 문장만 다르다는 것이 README에 적혀 있다', async () => {
  const note = await readFile(join(kit, 'example', 'RIGHTS.md'), 'utf8');
  assert.match(note, /reviewNote/);
});
