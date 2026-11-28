import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, rm, mkdir, readdir, copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {build as kitBuild} from './build.mjs';
import {verify} from './verify.mjs';
import {init} from './init.mjs';

const kit = new URL('../', import.meta.url).pathname;
const BASE = 'https://scores.example.com/';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const temporary = async (name, body) => {
  const root = await mkdtemp(join(tmpdir(), `kit-${name}-`));
  try { return await body(root); } finally { await rm(root, {recursive: true, force: true}); }
};
const example = async name => JSON.parse(await readFile(join(kit, 'example', 'scores', name), 'utf8'));
// 저작권 안내·권리 관문(2026-11-28): 기존 시험은 잠근 저장소로 확인을 마친 설명 파일을 쓰고, 안내·요약 출력은 모은다.
const ACK = {visibility: 'locked', rightsAcknowledged: true};
const build = (input, output, base, options = {}) => kitBuild(input, output, base, {log: () => {}, ...options});
const descriptor = (scores, extra = {}) => ({...ACK, collections: [{repertoire: '곡 묶음', version: '판본', scores, ...extra}]});

test('예제 목록을 만들면 지문·원본 연결·초안 표시가 맞고 검사를 통과한다', async () => temporary('example', async root => {
  const entries = await build(join(kit, 'example', 'release.json'), join(root, 'output'), 'https://example.com/team/');
  assert.equal(entries.length, 4);
  const catalog = JSON.parse(await readFile(join(root, 'output', 'catalog.json'), 'utf8'));
  assert.equal(catalog.catalogVersion, 2);
  assert.equal(catalog.publisher.name, '예제 팀 (Example Team)');
  const [repique, caixa, rua, source] = catalog.entries;
  assert.deepEqual([repique.needsReview, caixa.needsReview, rua.needsReview], [false, false, true]);
  assert.deepEqual(rua.sourceEntryIDs, [source.id]);
  assert.equal(source.url, `https://example.com/team/sources/${source.sha256}.png`);
  const bytes = await readFile(join(root, 'output', 'scores', `${repique.sha256}.json`));
  assert.equal(sha(bytes), repique.sha256);
  const report = await verify(join(root, 'output'));
  assert.deepEqual([report.scores, report.sources, report.basePath], [3, 1, '/team/']);
  assert.deepEqual(report.drafts, ['Rua em Festa · 창작 바투카다']);
  assert.deepEqual((await readdir(join(root, 'output'))).sort(), ['_headers', 'catalog.json', 'scores', 'sources']);
}));

test('주소가 https가 아니거나 아이디·물음표가 붙으면 만들지 않는다', async () => {
  for (const base of ['http://scores.example.com/', 'https://user:pw' + '@scores.example.com/', 'https://scores.example.com/?a=1', 'https://scores.example.com/#x']) {
    await assert.rejects(build('/missing', '/missing', base), /plain HTTPS/);
  }
});

test('악보가 형식(schema)에 맞지 않으면 거절하고 이전 결과를 그대로 둔다', async () => temporary('schema', async root => {
  const score = await example('basic-caixa-v4.json');
  const input = join(root, 'release.json'), output = join(root, 'output');
  await writeFile(join(root, 'score.json'), JSON.stringify(score));
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: 'score.json'}])));
  await build(input, output, BASE);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  for (const broken of [{...score, bpm: 999}, {...score, tracks: 'x'}, {...score, id: 'not-a-uuid'}]) {
    await writeFile(join(root, 'score.json'), JSON.stringify(broken));
    await assert.rejects(build(input, output, BASE));
  }
  await writeFile(join(root, 'score.json'), JSON.stringify({...score, bpm: 999}));
  await assert.rejects(build(input, output, BASE), /score\.schema\.json.*200/);
  assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous);
}));

test('앱이 내보낸 겉봉(format/score)을 풀어 담고, 모르는 겉봉은 거절한다', async () => temporary('envelope', async root => {
  const score = await example('basic-repique-v4.json');
  const input = join(root, 'release.json'), output = join(root, 'output'), file = join(root, 'score.json');
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: 'score.json'}])));
  await writeFile(file, JSON.stringify(score));
  const raw = await build(input, output, BASE);
  const envelope = {format: 'na-batucada.score', scoreSchemaVersion: 4, score};
  await writeFile(file, JSON.stringify(envelope));
  const wrapped = await build(input, output, BASE);
  assert.equal(wrapped[0].sha256, raw[0].sha256);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  for (const invalid of [{...envelope, scoreSchemaVersion: 5}, {...envelope, format: 'unknown'}, {...envelope, score: null}]) {
    await writeFile(file, JSON.stringify(invalid));
    await assert.rejects(build(input, output, BASE));
    assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous);
  }
}));

test('내 기기 정보(원본 경로·받은 기록)는 올라가는 파일에서 빠진다', async () => temporary('private-fields', async root => {
  const score = {...await example('basic-caixa-v4.json'), sourceFileName: '내사진.jpg', sourceReferences: [{file: '/x/y.jpg'}],
    download: {private: true}, collection: {repertoire: 'a', version: 'b'}};
  await writeFile(join(root, 'score.json'), JSON.stringify(score));
  await writeFile(join(root, 'release.json'), JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: 'score.json'}])));
  const [entry] = await build(join(root, 'release.json'), join(root, 'output'), BASE);
  const payload = JSON.parse(await readFile(join(root, 'output', 'scores', `${entry.sha256}.json`), 'utf8'));
  for (const field of ['sourceFileName', 'sourceReferences', 'download', 'collection']) assert.equal(field in payload, false);
  assert.equal(payload.isProtected, false);
}));

test('원본은 바이트 그대로이고, 고친 원본은 새 UUID를 써야 한다', async () => temporary('source', async root => {
  const input = join(root, 'release.json'), output = join(root, 'output');
  const sourceID = randomUUID();
  const release = {...ACK, collections: [{repertoire: '삼바', version: '원본', sources: [{id: sourceID, title: '원본', file: 'image.JPG'}]}]};
  const original = Buffer.from([255, 216, 255, 1, 2, 3]);
  await writeFile(join(root, 'image.JPG'), original);
  await writeFile(input, JSON.stringify(release));
  const [entry] = await build(input, output, BASE);
  assert.equal(entry.url.endsWith('.jpg'), true);
  assert.deepEqual(await readFile(join(output, 'sources', `${entry.sha256}.jpg`)), original);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  await writeFile(join(root, 'image.JPG'), Buffer.from([255, 216, 255, 4, 5, 6]));
  await assert.rejects(build(input, output, BASE), /new UUID/);
  assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous);
  release.collections[0].sources[0].id = randomUUID();
  await writeFile(input, JSON.stringify(release));
  await build(input, output, BASE);
}));

test('원본 연결(sourceEntryIDs)이 목록에 없거나 id가 겹치면 거절한다', async () => temporary('links', async root => {
  const score = await example('basic-caixa-v4.json');
  await writeFile(join(root, 'score.json'), JSON.stringify(score));
  const item = extra => ({id: randomUUID(), title: '연습', file: 'score.json', ...extra});
  const input = join(root, 'release.json');
  await writeFile(input, JSON.stringify(descriptor([item({sourceEntryIDs: [randomUUID()]})])));
  await assert.rejects(build(input, join(root, 'a'), BASE), /Source entry reference/);
  const same = randomUUID();
  await writeFile(input, JSON.stringify(descriptor([item({id: same}), item({id: same.toUpperCase()})])));
  await assert.rejects(build(input, join(root, 'b'), BASE), /unique stable UUID/);
}));

test('악기·기능 선언이 어긋난 악보(아고고)는 거절한다', async () => temporary('agogo', async root => {
  const score = await example('rua-em-festa-v4.json');
  const input = join(root, 'release.json');
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '합주', file: 'score.json'}])));
  score.requiredFeatures = score.requiredFeatures.filter(feature => feature !== 'agogo-sound-v1');
  await writeFile(join(root, 'score.json'), JSON.stringify(score));
  await assert.rejects(build(input, join(root, 'out'), BASE), /agogo-sound-v1/);
}));

test('팀 이름과 로고는 목록의 출처에서 나가고, 잘못된 값은 거절한다', async () => temporary('publisher', async root => {
  const mark = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
  await writeFile(join(root, 'mark.png'), mark);
  await writeFile(join(root, 'score.json'), JSON.stringify(await example('basic-caixa-v4.json')));
  const release = {publisher: {name: '  우리 팀  ', homepage: 'https://example.org/team', mark: 'mark.png'},
    ...descriptor([{id: randomUUID(), title: '연습', file: 'score.json'}])};
  const input = join(root, 'release.json'), output = join(root, 'output');
  await writeFile(input, JSON.stringify(release));
  await build(input, output, 'https://scores.example.com/team/');
  const catalog = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8'));
  assert.deepEqual(catalog.publisher, {name: '우리 팀', homepage: 'https://example.org/team',
    markURL: 'https://scores.example.com/team/publisher/mark.png', markSHA256: sha(mark)});
  assert.equal((await verify(output)).publisher, '우리 팀');
  for (const publisher of [{name: ''}, {name: 'x'.repeat(61)}, {name: 'a\nb'}, {name: 'ok', homepage: 'http://example.org/'}, {name: 'ok', mark: 'mark.gif'}]) {
    await writeFile(input, JSON.stringify({...release, publisher}));
    await assert.rejects(build(input, output, BASE));
  }
}));

test('검사(verify)는 바뀐 파일·빠진 파일·섞인 올리는 위치를 찾아낸다', async () => temporary('verify', async root => {
  const output = join(root, 'output');
  await build(join(kit, 'example', 'release.json'), output, 'https://example.com/team/');
  const catalog = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8'));
  const score = catalog.entries[0];
  const path = join(output, 'scores', `${score.sha256}.json`);
  const original = await readFile(path);
  await writeFile(path, Buffer.concat([original, Buffer.from(' ')]));
  await assert.rejects(verify(output), /지문/);
  await rm(path);
  await assert.rejects(verify(output), /ENOENT/);
  await writeFile(path, original);
  assert.equal((await verify(output)).scores, 3);
  // 목록의 주소 앞부분이 파일마다 다르면(올리는 위치가 섞이면) 실패
  catalog.entries[1].url = catalog.entries[1].url.replace('/team/', '/other/');
  await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog));
  await assert.rejects(verify(output), /위치/);
  // https가 아닌 주소
  catalog.entries[1].url = catalog.entries[1].url.replace('https://', 'http://');
  await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog));
  await assert.rejects(verify(output));
}));

test('init은 폴더의 악보·사진으로 release.json 초안을 만들고 덮어쓰지 않는다', async () => temporary('init', async root => {
  await copyFile(join(kit, 'example', 'scores', 'basic-caixa-v4.json'), join(root, '악보1.json'));
  await copyFile(join(kit, 'example', 'sources', 'rua-em-festa-source.png'), join(root, '사진1.png'));
  await writeFile(join(root, '메모.json'), '{"memo":true}');
  const result = await init(root);
  assert.deepEqual([result.scores, result.sources], [1, 1]);
  const release = JSON.parse(await readFile(join(root, 'release.json'), 'utf8'));
  assert.equal(release.collections[0].scores[0].file, '악보1.json');
  assert.equal(release.collections[0].sources[0].file, '사진1.png');
  // 저작권: 초안은 잠근 저장소·확인 전이고 빈 attribution 자리를 둔다. 확인 전에는 아무것도 만들지 않는다.
  assert.deepEqual([release.visibility, release.rightsAcknowledged], ['locked', false]);
  assert.deepEqual(Object.keys(release.collections[0].attribution), ['composer', 'arranger', 'source', 'copyright', 'license', 'url', 'note']);
  assert.equal(release.collections[0].scores[0].attribution.license, '');
  await assert.rejects(build(join(root, 'release.json'), join(root, 'output'), BASE), /Rights not acknowledged/);
  await assert.rejects(readdir(join(root, 'output')), /ENOENT/);
  // 확인만 true로 바꾸면 빈 자리는 채우지 않은 칸으로 보고 목록이 나온다(잠근 저장소라 주의만)
  await writeFile(join(root, 'release.json'), JSON.stringify({...release, rightsAcknowledged: true}));
  const entries = await build(join(root, 'release.json'), join(root, 'output'), BASE);
  assert.equal(entries.length, 2);
  await assert.rejects(init(root), /이미 있습니다/);
  await mkdir(join(root, 'empty'));
  await assert.rejects(init(join(root, 'empty')), /찾지 못했습니다/);
}));

// 목록 variants(2026-11-27): 하위 호환판(compatFile)은 항목 자체로, 새 기능판(file)은 variants로 싣는다.
const richer = score => {
  const full = structuredClone(score);
  full.tracks[0].notes[0].expression = {head: 'circleX'};
  full.requiredFeatures = [...(full.requiredFeatures ?? []), 'circle-x-notehead-v1'];
  full.ext = {features: [{id: 'circle-x-notehead-v1', label: {ko: ' 원형 X 음표머리 ', en: ''}}, {id: 'not-required-v1', label: {ko: '빠짐'}}, 'broken']};
  return full;
};

test('compatFile: 항목은 하위 호환판, variants는 새 기능판(requires·이름표)이고 검사를 통과한다', async () => temporary('variants', async root => {
  const compat = await example('basic-caixa-v4.json');
  const input = join(root, 'release.json'), output = join(root, 'output');
  await writeFile(join(root, '곡-compat.json'), JSON.stringify(compat));
  await writeFile(join(root, '곡.json'), JSON.stringify(richer(compat)));
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: '곡.json', compatFile: '곡-compat.json'}])));
  await build(input, output, BASE);
  const catalog = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8'));
  const [entry] = catalog.entries;
  assert.equal(catalog.entries.length, 1);
  const compatBytes = await readFile(join(output, 'scores', `${entry.sha256}.json`));
  assert.deepEqual(JSON.parse(compatBytes).requiredFeatures, ['notation-v1']);
  assert.equal(entry.variants.length, 1);
  const [variant] = entry.variants;
  assert.deepEqual(variant.requires, ['notation-v1', 'circle-x-notehead-v1']);
  assert.equal(variant.scoreSchemaVersion, 4);
  assert.equal(variant.url, `${BASE}scores/${variant.sha256}.json`);
  assert.deepEqual(variant.features, [{id: 'circle-x-notehead-v1', label: {ko: '원형 X 음표머리'}}]);
  assert.equal(sha(await readFile(join(output, 'scores', `${variant.sha256}.json`))), variant.sha256);
  assert.equal((await verify(output)).scores, 1);
  // verify: 새 기능판 파일이 바뀌거나 requires가 파일과 다르거나 https가 아니면 실패
  const path = join(output, 'scores', `${variant.sha256}.json`);
  const original = await readFile(path);
  await writeFile(path, Buffer.concat([original, Buffer.from(' ')]));
  await assert.rejects(verify(output), /variants\[0\].*지문/);
  await writeFile(path, original);
  await writeFile(join(output, 'catalog.json'), JSON.stringify({...catalog, entries: [{...entry, variants: [{...variant, requires: ['notation-v1', 'agogo-sound-v1']}]}]}));
  await assert.rejects(verify(output), /requires/);
  await writeFile(join(output, 'catalog.json'), JSON.stringify({...catalog, entries: [{...entry, variants: [{...variant, url: variant.url.replace('https://', 'http://')}]}]}));
  await assert.rejects(verify(output));
}));

test('compatFile: 기능이 더 적은 일부가 아니거나 제목이 다르면 거절하고 이전 결과를 그대로 둔다', async () => temporary('variants-invalid', async root => {
  const compat = await example('basic-caixa-v4.json');
  const input = join(root, 'release.json'), output = join(root, 'output');
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: '곡.json', compatFile: '곡-compat.json'}])));
  await writeFile(join(root, '곡-compat.json'), JSON.stringify(compat));
  await writeFile(join(root, '곡.json'), JSON.stringify(richer(compat)));
  await build(input, output, BASE);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  for (const [full, reason] of [[compat, /strict subset/], [{...richer(compat), title: '다른 곡'}, /same title/]]) {
    await writeFile(join(root, '곡.json'), JSON.stringify(full));
    await assert.rejects(build(input, output, BASE), reason);
    assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous);
  }
  await writeFile(join(root, '곡.json'), JSON.stringify(richer(compat)));
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: '곡.json', compatFile: '곡.json'}])));
  await assert.rejects(build(input, output, BASE), /different local score file/);
}));

test('init은 곡.json과 곡-compat.json을 한 항목(compatFile)으로 묶는다', async () => temporary('init-compat', async root => {
  const compat = await example('basic-caixa-v4.json');
  await writeFile(join(root, '곡-compat.json'), JSON.stringify(compat));
  await writeFile(join(root, '곡.json'), JSON.stringify(richer(compat)));
  const result = await init(root);
  assert.equal(result.scores, 1);
  const release = JSON.parse(await readFile(join(root, 'release.json'), 'utf8'));
  assert.deepEqual([release.collections[0].scores[0].file, release.collections[0].scores[0].compatFile], ['곡.json', '곡-compat.json']);
  await writeFile(join(root, 'release.json'), JSON.stringify({...release, rightsAcknowledged: true}));
  const entries = await build(join(root, 'release.json'), join(root, 'output'), BASE);
  assert.equal(entries[0].variants.length, 1);
}));

test('scoreBytes "verbatim": 받은 악보 바이트(끝 줄바꿈·0.0 숫자)를 그대로 올리고 지문도 그 바이트로 계산한다', async () => temporary('verbatim', async root => {
  const original = await readFile(join(kit, 'example', 'scores', 'basic-caixa-v4.json'));
  assert.equal(original.at(-1), 0x0a);
  assert.match(original.toString('utf8'), /\d\.0[,\n]/);
  await writeFile(join(root, 'score.json'), original);
  const id = randomUUID();
  await writeFile(join(root, 'release.json'), JSON.stringify({scoreBytes: 'verbatim', ...descriptor([{id, title: '연습', file: 'score.json'}])}));
  const [entry] = await build(join(root, 'release.json'), join(root, 'output'), BASE);
  assert.equal(entry.sha256, sha(original));
  assert.deepEqual(await readFile(join(root, 'output', 'scores', `${entry.sha256}.json`)), original);
  await verify(join(root, 'output'));
  // 옵션이 없으면 지금처럼 다시 써서(끝 줄바꿈·.0이 사라져) 지문이 달라진다.
  await writeFile(join(root, 'release.json'), JSON.stringify(descriptor([{id, title: '연습', file: 'score.json'}])));
  const [normalized] = await build(join(root, 'release.json'), join(root, 'normalized'), BASE);
  assert.notEqual(normalized.sha256, entry.sha256);
}));

test('scoreBytes "verbatim": 고쳐야 올릴 수 있는 파일은 파일 이름과 함께 거절하고 이전 결과를 그대로 둔다', async () => temporary('verbatim-reject', async root => {
  const text = await readFile(join(kit, 'example', 'scores', 'basic-caixa-v4.json'), 'utf8');
  const score = JSON.parse(text);
  const input = join(root, 'release.json'), output = join(root, 'output'), file = join(root, 'score.json');
  await writeFile(input, JSON.stringify({scoreBytes: 'verbatim', ...descriptor([{id: randomUUID(), title: '연습', file: 'score.json'}])}));
  await writeFile(file, text);
  await build(input, output, BASE);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  const cases = [
    ['겉봉', JSON.stringify({format: 'na-batucada.score', scoreSchemaVersion: 4, score}), /score\.json is a share envelope/],
    ...['sourceFileName', 'download', 'collection', 'catalogSourceIDs', 'sourceReferences', 'sourceCatalogAddresses'].map(key =>
      [key, JSON.stringify({...score, [key]: key === 'sourceFileName' ? 'x.jpg' : []}), new RegExp(`score\\.json contains device-only keys \\(${key}\\)`)]),
    ['잠금', JSON.stringify({...score, isProtected: true}), /score\.json has isProtected/],
    ['BOM', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]), /score\.json starts with a UTF-8 BOM/],
    ['UTF-8 아님', Buffer.concat([Buffer.from(text.trimEnd().slice(0, -1)), Buffer.from([0xff]), Buffer.from('}\n')]), /score\.json is not valid UTF-8/],
    ['JSON 아님', text + ',', /score\.json is not valid JSON/],
    ['스키마', JSON.stringify({...score, bpm: 999}), /score\.schema\.json/],
    ['의미(아고고 선언)', JSON.stringify({...score, requiredFeatures: [...score.requiredFeatures, 'agogo-sound-v1']}), /agogo-sound-v1/]
  ];
  for (const [label, bytes, pattern] of cases) {
    await writeFile(file, bytes);
    await assert.rejects(build(input, output, BASE), pattern, label);
    assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous, label);
  }
  await writeFile(file, text);
  for (const scoreBytes of ['raw', true, 'Verbatim']) {
    await writeFile(input, JSON.stringify({scoreBytes, ...descriptor([{id: randomUUID(), title: '연습', file: 'score.json'}])}));
    await assert.rejects(build(input, output, BASE), /scoreBytes must be "verbatim"/);
  }
}));

test('updatedAt: 두 앱이 읽는 모양만 받아 needsReview 바로 다음에 싣고, 그 밖의 모양·원본 항목은 거절한다', async () => temporary('updated-at', async root => {
  await writeFile(join(root, 'score.json'), await readFile(join(kit, 'example', 'scores', 'basic-caixa-v4.json')));
  await writeFile(join(root, 'image.png'), Buffer.from([137, 80, 78, 71]));
  const input = join(root, 'release.json');
  const release = updatedAt => ({...ACK, collections: [{repertoire: '곡 묶음', version: '판본',
    scores: [{id: randomUUID(), title: '연습', file: 'score.json', updatedAt}]}]});
  for (const value of ['2026-11-27', '2024-02-29', '2026-11-27T09:30:00Z', '2026-11-27T18:30:00+09:00', '2026-11-27T04:30:00-05:00',
    '2026-11-27T00:00:00+18:00', '2026-11-27T23:59:59-00:00']) {
    await writeFile(input, JSON.stringify(release(value)));
    const output = join(root, 'ok');
    await build(input, output, BASE);
    const [entry] = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8')).entries;
    assert.equal(entry.updatedAt, value);
    const keys = Object.keys(entry);
    assert.equal(keys[keys.indexOf('needsReview') + 1], 'updatedAt', value);
  }
  for (const value of ['2026-11-27T09:30:00.5Z', '2026-11-27t09:30:00z', '2026-11-27T09:30:00', '2026-11-27T09:30Z', '2026-11-27 09:30:00Z',
    '2026-02-30', '2023-02-29', '2026-13-01', '2026-00-10', '0000-01-01', '2026-11-27T24:00:00Z', '2026-11-27T11:59:60Z',
    '2026-11-27T12:00:00+18:30', '2026-11-27T12:00:00+09:60', '2026-11-27T12:00:00+0900', ' 2026-11-27', '2026-11-27\n', '', 20261127, null, '２０２６-11-27']) {
    await writeFile(input, JSON.stringify(release(value)));
    await assert.rejects(build(input, join(root, 'bad'), BASE), /updatedAt/, String(value));
  }
  await writeFile(input, JSON.stringify({...ACK, collections: [{repertoire: '곡 묶음', version: '판본',
    sources: [{id: randomUUID(), title: '원본', file: 'image.png', updatedAt: '2026-11-27'}]}]}));
  await assert.rejects(build(input, join(root, 'bad'), BASE), /updatedAt is only for scores/);
}));

// 저작권 안내와 권리 관문(2026-11-28).
// bare: visibility·rightsAcknowledged 없는 설명 파일(시험마다 직접 적는다).
const bare = (scores, extra = {}) => ({collections: descriptor(scores, extra).collections});
const capture = () => { const lines = []; return {lines, log: line => lines.push(...String(line).split('\n'))}; };

// reviewed(2026-11-29, #187): 원본과 대조를 마친 운영자가 release.json에 "reviewed": true 를 적으면 초안 표시가 사라진다.
test('reviewed: true면 올리는 악보(하위 호환판 포함)의 isReviewed가 true가 되고 needsReview가 false다', async () => temporary('reviewed', async root => {
  const draft = {...await example('basic-caixa-v4.json'), isReviewed: false};
  await writeFile(join(root, 'draft.json'), JSON.stringify(draft));
  await writeFile(join(root, 'draft-compat.json'), JSON.stringify(draft));
  await writeFile(join(root, 'draft-full.json'), JSON.stringify(richer(draft)));
  const input = join(root, 'release.json');
  const run = async (reviewed, name) => {
    const extra = reviewed === undefined ? {} : {reviewed};
    await writeFile(input, JSON.stringify(descriptor([
      {id: randomUUID(), title: '초안', file: 'draft.json', ...extra},
      {id: randomUUID(), title: '두 판', file: 'draft-full.json', compatFile: 'draft-compat.json', ...extra}])));
    const out = capture();
    await build(input, join(root, name), BASE, {log: out.log});
    const catalog = JSON.parse(await readFile(join(root, name, 'catalog.json'), 'utf8'));
    const scores = [];
    for (const sha256 of [catalog.entries[0].sha256, catalog.entries[1].sha256, catalog.entries[1].variants[0].sha256]) {
      scores.push(JSON.parse(await readFile(join(root, name, 'scores', `${sha256}.json`), 'utf8')));
    }
    return {catalog, scores, lines: out.lines};
  };
  const marked = await run(true, 'marked');
  assert.deepEqual(marked.catalog.entries.map(entry => entry.needsReview), [false, false]);
  assert.deepEqual(marked.scores.map(score => score.isReviewed), [true, true, true]);
  assert.ok(!JSON.stringify(marked.catalog).includes('reviewed"'), 'reviewed는 목록에 싣지 않는다');
  assert.ok(!marked.lines.some(line => line.includes('확인 전(전사 초안)')));
  assert.deepEqual((await verify(join(root, 'marked'))).drafts, []);
  // false와 없음은 지금처럼 파일 그대로다. 초안으로 나갈 악보 이름과 고치는 방법을 안내한다(오류 아님).
  for (const reviewed of [false, undefined]) {
    const {catalog, scores, lines} = await run(reviewed, `kept-${reviewed}`);
    assert.deepEqual(catalog.entries.map(entry => entry.needsReview), [true, true], String(reviewed));
    assert.deepEqual(scores.map(score => score.isReviewed), [false, false, false], String(reviewed));
    assert.ok(lines.includes('확인 전(전사 초안)으로 나갈 악보 2곡: 초안, 두 판'), String(reviewed));
    assert.ok(lines.some(line => line.includes('"reviewed": true') && line.includes('「전사 초안 · 원본 대조 필요」')), String(reviewed));
  }
}));

test('reviewed: 참/거짓이 아닌 값·원본 항목은 거절하고, verbatim은 파일이 이미 확인된 것만 받는다', async () => temporary('reviewed-invalid', async root => {
  const text = await readFile(join(kit, 'example', 'scores', 'basic-caixa-v4.json'), 'utf8');
  await writeFile(join(root, 'reviewed.json'), text);
  await writeFile(join(root, 'draft.json'), JSON.stringify({...JSON.parse(text), isReviewed: false}, null, 2) + '\n');
  await writeFile(join(root, 'image.png'), Buffer.from([137, 80, 78, 71]));
  const input = join(root, 'release.json'), output = join(root, 'output');
  await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: 'draft.json'}])));
  await build(input, output, BASE);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  for (const reviewed of ['true', 1, null, 'yes', {}]) {
    await writeFile(input, JSON.stringify(descriptor([{id: randomUUID(), title: '연습', file: 'draft.json', reviewed}])));
    await assert.rejects(build(input, output, BASE), /reviewed of "연습" must be true, false, or omitted/, String(reviewed));
  }
  await writeFile(input, JSON.stringify({...ACK, collections: [{repertoire: '곡 묶음', version: '판본',
    sources: [{id: randomUUID(), title: '원본', file: 'image.png', reviewed: true}]}]}));
  await assert.rejects(build(input, output, BASE), /reviewed is only for scores/);
  // verbatim은 바이트를 고칠 수 없다: 확인 전 파일에 reviewed: true면 거절, 이미 확인된 파일은 바이트 그대로 올린다.
  await writeFile(input, JSON.stringify({scoreBytes: 'verbatim', ...descriptor([{id: randomUUID(), title: '연습', file: 'draft.json', reviewed: true}])}));
  await assert.rejects(build(input, output, BASE), /scoreBytes "verbatim": draft\.json does not say isReviewed: true/);
  assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous);
  await writeFile(input, JSON.stringify({scoreBytes: 'verbatim', ...descriptor([{id: randomUUID(), title: '연습', file: 'reviewed.json', reviewed: true}])}));
  const [entry] = await build(input, output, BASE);
  assert.equal(entry.needsReview, false);
  assert.equal(entry.sha256, sha(Buffer.from(text)));
  assert.deepEqual(await readFile(join(output, 'scores', `${entry.sha256}.json`)), Buffer.from(text));
}));

test('init은 확인 전 악보(isReviewed가 true가 아님)에 "reviewed": false 자리를 둔다', async () => temporary('init-reviewed', async root => {
  await copyFile(join(kit, 'example', 'scores', 'basic-caixa-v4.json'), join(root, '확인됨.json'));
  await copyFile(join(kit, 'example', 'scores', 'rua-em-festa-v4.json'), join(root, '초안.json'));
  const compat = await example('basic-caixa-v4.json');
  await writeFile(join(root, '두 판-compat.json'), JSON.stringify({...compat, isReviewed: false}));
  await writeFile(join(root, '두 판.json'), JSON.stringify(richer(compat)));
  await init(root);
  const release = JSON.parse(await readFile(join(root, 'release.json'), 'utf8'));
  const byFile = Object.fromEntries(release.collections[0].scores.map(item => [item.file, item]));
  assert.equal(byFile['확인됨.json'].reviewed, undefined);
  assert.equal(byFile['초안.json'].reviewed, false);
  assert.equal(byFile['두 판.json'].reviewed, false, '하위 호환판이 확인 전이면 항목도 확인 전');
}));
const rightsCase = async (root, {release, ext}) => {
  const score = await example('basic-caixa-v4.json');
  if (ext !== undefined) score.ext = ext;
  await writeFile(join(root, 'score.json'), JSON.stringify(score));
  await writeFile(join(root, 'image.png'), Buffer.from([137, 80, 78, 71]));
  await writeFile(join(root, 'release.json'), JSON.stringify(release));
  return join(root, 'release.json');
};

test('권리 확인(visibility·rightsAcknowledged)이 없거나 틀리면 저작권 안내를 보이고 아무것도 쓰지 않는다', async () => temporary('rights-ack', async root => {
  const scores = [{id: randomUUID(), title: '연습', file: 'score.json'}];
  const input = await rightsCase(root, {release: descriptor(scores)});
  const output = join(root, 'output');
  await build(input, output, BASE);
  const previous = await readFile(join(output, 'catalog.json'), 'utf8');
  const {collections} = descriptor(scores);
  for (const release of [{collections}, {visibility: 'locked', collections}, {rightsAcknowledged: true, collections},
    {visibility: 'private', rightsAcknowledged: true, collections}, {visibility: 'locked', rightsAcknowledged: 'true', collections},
    {visibility: 'public', rightsAcknowledged: false, collections}]) {
    await writeFile(input, JSON.stringify(release));
    const out = capture();
    await assert.rejects(build(input, output, BASE, {log: out.log}), /Rights not acknowledged/);
    const text = out.lines.join('\n');
    for (const phrase of ['저작권 안내', '나눠 줄 권리', '공개 저장소', '되돌릴 수 없습니다', 'SHA-256', 'ext.attribution', 'English:', 'integrity, not permission']) {
      assert.ok(text.includes(phrase), phrase);
    }
    assert.ok(!text.includes('권리 요약'), '확인 전에는 파일을 읽지 않는다');
  }
  assert.equal(await readFile(join(output, 'catalog.json'), 'utf8'), previous);
  await assert.rejects(build(input, join(root, 'fresh'), BASE), /Rights not acknowledged/);
  await assert.rejects(readdir(join(root, 'fresh')), /ENOENT/);
}));

test('만들 때마다 저작권 안내와 권리 요약 표(제목·라이선스·작곡/편곡·출처)를 보인다', async () => temporary('rights-summary', async root => {
  const out = capture();
  await build(join(kit, 'example', 'release.json'), join(root, 'output'), BASE, {log: out.log});
  const text = out.lines.join('\n');
  assert.ok(text.indexOf('저작권 안내') < text.indexOf('권리 요약'));
  assert.ok(text.includes('권리 요약 (Rights summary) — visibility: public'));
  for (const title of ['기본 예제 · Repique', '기본 예제 · Caixa', 'Rua em Festa · 창작 바투카다', 'Rua em Festa · 원본 악보 r3']) {
    assert.ok(out.lines.some(line => line.includes(`| ${title} | CC0-1.0 |`)), title);
  }
  assert.ok(!text.includes('오류:') && !text.includes('주의:'));
}));

test('공개 저장소는 라이선스가 공개용이 아니거나 없는 악보·원본이 하나라도 있으면 그 이름을 보이고 만들지 않는다', async () => temporary('rights-public', async root => {
  const output = join(root, 'output');
  const sources = [{id: randomUUID(), title: '원본 사진', file: 'image.png'}];
  const open = {visibility: 'public', rightsAcknowledged: true};
  for (const [label, release, blocked] of [
    ['라이선스 없음', {...open, ...bare([{id: randomUUID(), title: '모르는 곡', file: 'score.json'}])}, '모르는 곡'],
    ['공개 불가 라이선스', {...open, ...bare([{id: randomUUID(), title: '팀 전용 곡', file: 'score.json', attribution: {license: 'private-use'}}])}, '팀 전용 곡'],
    ['모든 권리 보유', {...open, ...bare([{id: randomUUID(), title: '출판 악보', file: 'score.json', attribution: {license: 'all-rights-reserved'}}])}, '출판 악보'],
    ['원본 사진도 라이선스가 있어야 함', {...open, ...bare([{id: randomUUID(), title: '내 곡', file: 'score.json', attribution: {license: 'CC0-1.0'}}], {sources})}, '원본 사진']]) {
    const out = capture();
    await assert.rejects(build(await rightsCase(root, {release}), output, BASE, {log: out.log}), new RegExp(`needs an open license.*: ${blocked}$`), label);
    assert.ok(out.lines.some(line => line.startsWith('오류:') && line.includes(blocked)), label);
    await assert.rejects(readdir(output), /ENOENT/, `${label}: 아무것도 쓰지 않는다`);
  }
  // 묶음 기본값이 원본 사진에도 적용되면 만든다
  const release = {...open, ...bare([{id: randomUUID(), title: '내 곡', file: 'score.json'}], {sources, attribution: {license: 'CC-BY-4.0', copyright: '우리 팀'}})};
  const entries = await build(await rightsCase(root, {release}), output, BASE);
  assert.equal(entries.length, 2);
}));

test('잠근 저장소는 권리 정보가 없어도 만들고 주의만 보인다', async () => temporary('rights-locked', async root => {
  const out = capture();
  const release = {visibility: 'locked', rightsAcknowledged: true, ...bare([{id: randomUUID(), title: '모르는 곡', file: 'score.json'},
    {id: randomUUID(), title: '팀 전용 곡', file: 'score.json', attribution: {license: 'private-use'}}])};
  const entries = await build(await rightsCase(root, {release}), join(root, 'output'), BASE, {log: out.log});
  assert.equal(entries.length, 2);
  assert.ok(out.lines.some(line => line.startsWith('주의: 권리 정보(license)가 없는 항목 1개: 모르는 곡')));
  assert.ok(out.lines.some(line => line.includes('| 팀 전용 곡 | private-use |')));
}));

test('실제 권리 표기 = release.json 악보별 > 악보 파일 ext.attribution > 묶음 기본값(칸마다)', async () => temporary('rights-precedence', async root => {
  const output = join(root, 'output');
  const ext = {attribution: {composer: '파일의 작곡가', license: 'all-rights-reserved'}};
  const collection = {attribution: {license: 'CC0-1.0', source: '묶음의 출처', composer: '묶음의 작곡가'}};
  const item = attribution => ({id: '6f0e3c7e-2d55-4a8b-9a51-8f3e7c2b1d40', title: '곡', file: 'score.json', ...(attribution ? {attribution} : {})});
  const open = {visibility: 'public', rightsAcknowledged: true};
  // 파일의 license가 묶음 기본값을 이긴다 → 공개 불가
  const blocked = capture();
  await assert.rejects(build(await rightsCase(root, {ext, release: {...open, ...bare([item()], collection)}}), output, BASE, {log: blocked.log}), /needs an open license/);
  assert.ok(blocked.lines.some(line => line.includes('| 곡 | all-rights-reserved | 파일의 작곡가 / - | 묶음의 출처')));
  // release.json 악보별 칸이 파일을 이긴다. 적지 않은 칸은 파일·묶음 값이 남는다.
  const out = capture();
  await build(await rightsCase(root, {ext, release: {...open, ...bare([item({license: 'permission-granted', arranger: '편곡자', note: '권리자 서면 허락'})], collection)}}), output, BASE, {log: out.log});
  assert.ok(out.lines.some(line => line.includes('| 곡 | permission-granted | 파일의 작곡가 / 편곡자 | 묶음의 출처')));
  // 권리 표기는 악보 바이트에 넣지 않는다(파일에 이미 있던 ext만 그대로)
  const catalog = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8'));
  const published = JSON.parse(await readFile(join(output, 'scores', `${catalog.entries[0].sha256}.json`), 'utf8'));
  assert.deepEqual(published.ext, ext);
  assert.ok(!JSON.stringify(catalog).includes('attribution'));
}));

test('scoreBytes "verbatim"은 권리 기본값이 있어도 받은 바이트·지문이 그대로다', async () => temporary('rights-verbatim', async root => {
  const score = await example('basic-caixa-v4.json');
  score.ext = {attribution: {composer: '작곡가', license: 'CC-BY-4.0'}};
  const bytes = Buffer.from(JSON.stringify(score, null, 2) + '\n');
  await writeFile(join(root, 'score.json'), bytes);
  await writeFile(join(root, 'release.json'), JSON.stringify({scoreBytes: 'verbatim', visibility: 'public', rightsAcknowledged: true,
    ...bare([{id: randomUUID(), title: '연습', file: 'score.json', attribution: {arranger: '편곡자', copyright: '우리 팀'}}], {attribution: {source: '팀 연습 자료'}})}));
  const [entry] = await build(join(root, 'release.json'), join(root, 'output'), BASE);
  assert.equal(entry.sha256, sha(bytes));
  assert.deepEqual(await readFile(join(root, 'output', 'scores', `${entry.sha256}.json`)), bytes);
}));

test('release.json의 attribution 모양이 틀리면 멈추고, 악보 파일의 틀린 ext.attribution은 주의만 보이고 버린다', async () => temporary('rights-malformed', async root => {
  const output = join(root, 'output');
  for (const attribution of [{license: 'MIT'}, {url: 'http://example.com/'}, {composer: 'x'.repeat(201)}, {composer: 3}, {publisher: '모르는 칸'}, 'CC0-1.0', null, []]) {
    const release = {visibility: 'locked', rightsAcknowledged: true, ...bare([{id: randomUUID(), title: '곡', file: 'score.json', attribution}])};
    await assert.rejects(build(await rightsCase(root, {release}), output, BASE), /attribution of score "곡" is invalid/, JSON.stringify(attribution));
  }
  await assert.rejects(readdir(output), /ENOENT/);
  const out = capture();
  const ext = {attribution: {composer: '  작곡가  ', license: 'MIT', url: 'http://example.com/', note: ''}};
  const release = {visibility: 'public', rightsAcknowledged: true, ...bare([{id: randomUUID(), title: '곡', file: 'score.json'}], {attribution: {license: 'CC0-1.0'}})};
  await build(await rightsCase(root, {ext, release}), output, BASE, {log: out.log});
  assert.ok(out.lines.some(line => line.includes('| 곡 | CC0-1.0 | 작곡가 / - |')));
  for (const field of ['license', 'url', 'note']) assert.ok(out.lines.some(line => line.startsWith(`주의: "곡" 악보 파일의 ext.attribution.${field}`)), field);
}));
