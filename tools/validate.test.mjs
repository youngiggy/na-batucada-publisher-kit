import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {checkFile, checkScoreText, checkCatalogText, parseJSON, resolveExtension, resolveTechnique, secondsAt, suggestedKey} from './validate.mjs';
import {validate} from './schema-lite.mjs';

// 의미 검사기(validate.mjs)가 앱과 같은 판정을 내는지 본다. 적합성 묶음은 키트 안 사본(spec/conformance, 2026-11-28부터
// 공개 키트에도 있다 — 앱 저장소 tools/kit-spec/sync.py가 정본과 같게 유지)을 쓴다. 앱 저장소 안에서만 있는 공유 fixture는
// 공개 묶음만 받은 곳에서는 건너뛴다(schema-lite 시험과 같은 방식).
const repository = new URL('../../../', import.meta.url).pathname;
const conformance = new URL('../spec/conformance', import.meta.url).pathname;
const fixtures = join(repository, 'shared/fixtures');
const exists = async path => { try { await readdir(path); return true; } catch { return false; } };
const round6 = value => Math.round(value * 1e6) / 1e6;
const codes = result => result.problems.map(p => p.code);

test('JSON 읽기: 끝 쉼표·BOM은 받고 주석·끊긴 글은 줄 번호와 함께 거절(앱 진단 해석기와 같다)', () => {
  assert.deepEqual(parseJSON('﻿{"a": [1, 2,],}'), Object.assign(Object.create(null), {a: [1, 2]}));
  assert.throws(() => parseJSON('{\n  // 주석\n  "a": 1\n}'), /2번째 줄/);
  assert.throws(() => parseJSON('{"a": 1e999}'));
  assert.throws(() => parseJSON('{"a": NaN}'));
});

test('오타 칸 이름 권하기: 대소문자만 다르면 그 칸, 아니면 편집 거리 2 이하', () => {
  assert.equal(suggestedKey('isAccented', ['beat', 'expression', 'ext', 'id', 'isAccent', 'velocity']), 'isAccent');
  assert.equal(suggestedKey('reviewnote', ['reviewNote', 'title']), 'reviewNote');
  assert.equal(suggestedKey('composer', ['reviewNote', 'title']), null);
});

test('대체 재생: id를 알면 id, 모르면 fallback의 아는 첫 값, 그것도 없으면 옛 칸 값(단순화됨)', () => {
  assert.deepEqual(resolveExtension('caixa', {sound: {id: 'cuica-v1', fallback: ['apito-v1', 'timbau']}}, 'sound'), {value: 'timbau', simplified: true});
  assert.deepEqual(resolveExtension('caixa', {sound: {id: 'timbau'}}, 'sound'), {value: 'timbau', simplified: false});
  assert.deepEqual(resolveExtension('cross', {head: {id: 'slash-v1'}}, 'head'), {value: 'cross', simplified: true});
  assert.deepEqual(resolveExtension('cross', {head: {id: ''}}, 'head'), {value: 'cross', simplified: false});
  assert.deepEqual(resolveExtension('cross', {head: {id: 'x', fallback: 'circleX'}}, 'head'), {value: 'cross', simplified: false});
});

test('주법별 소리: 파트 소리에 맞는 주법만 고르고, 모양이 틀리면 단순화로 세지 않는다', () => {
  const resolve = (sound, technique, expression = {}) => resolveTechnique(sound, {...expression, ext: {technique}});
  for (const [sound, id] of [['repique', 'rimshot'], ['caixa', 'rimshot'], ['marcacao', 'muted'], ['fundo', 'muted'], ['timbau', 'slap']]) {
    assert.deepEqual(resolve(sound, {id}), {value: id, simplified: false});
  }
  assert.deepEqual(resolve('fundo', {id: 'muted'}, {surdoTechnique: 'muffle'}), {value: 'muted', simplified: false});
  assert.deepEqual(resolve('timbau', {id: 'rimshot', fallback: ['unknown', 'muted', 'slap']}), {value: 'slap', simplified: true});
  assert.deepEqual(resolve('caixa', {id: 'Rimshot'}), {value: null, simplified: true});
  assert.deepEqual(resolve('agogo', {id: 'rimshot'}), {value: null, simplified: true});
  assert.deepEqual(resolve('caixa', {id: 'rimshot'}, {roll: 'buzz'}), {value: null, simplified: true});
  for (const request of ['rimshot', {id: ''}, {id: 1}, {id: 'rimshot', fallback: null}, {id: 'rimshot', fallback: [1]}]) {
    assert.deepEqual(resolve('caixa', request), {value: null, simplified: false});
  }
});

test('주법별 소리: 가져오기를 허용하고 잘 구성된 요청이 단순화될 때만 경고한다', async () => {
  const path = join(conformance, 'v2/accept/technique-sounds.json');
  const score = JSON.parse(await readFile(path, 'utf8'));
  const schema = JSON.parse(await readFile(new URL('../schema/score.schema.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate(schema, score), []);
  const result = await checkFile(path);
  assert.equal(result.accepted, true);
  assert.deepEqual(result.warnings.map(w => [w.code, w.where]), [
    ['techniqueSimplified', 'Caixa 파트 1마디(2번째 음표, beat 1)'],
    ['techniqueSimplified', 'Caixa 파트 1마디(4번째 음표, beat 3)']
  ]);
  assert.match(result.warnings[0].message, /"rimshot" 주법/);
  assert.match(result.warnings[1].message, /기본 버즈/);

  score.tracks[2].notes[0].expression.ext.technique = {id: 'rimshot'};
  const inapplicable = await checkScoreText(JSON.stringify(score));
  assert.equal(inapplicable.accepted, true);
  assert.equal(inapplicable.warnings[2].code, 'techniqueSimplified');
  assert.match(inapplicable.warnings[2].message, /timbau.*기본 타격/);

  score.requiredFeatures = ['technique-sounds-v1'];
  assert.deepEqual(codes(await checkScoreText(JSON.stringify(score))), ['featureUnknown']);
});

test('정밀도: 기보가 있으면 beat는 기보 onset과 0.000001 안이어야 하고, 같은 위치 판정은 정확히 같은 수다', async () => {
  const score = (beats, extra = {}) => JSON.stringify({id: '00000000-0000-0000-0000-000000000000', title: 't', bpm: 100, beatsPerBar: 4, barCount: 2,
    tracks: [{id: '00000000-0000-0000-0000-000000000001', name: 'Caixa', sound: 'caixa',
      notes: beats.map((beat, i) => ({id: `00000000-0000-0000-0001-00000000000${i}`, beat, velocity: 0.75, isAccent: false}))}],
    reviewNote: '', isReviewed: false, createdAt: 0, ...extra});
  assert.equal((await checkScoreText(score([4.333, 4.333333]))).accepted, true, '격자 악보에서 4.333과 4.333333은 다른 위치');
  assert.deepEqual(codes(await checkScoreText(score([4.333333, 4.333333]))), ['duplicatePosition']);
});

test('적합성 묶음: accept/는 받고 reject/는 rule 코드로 거절하며, 해석 결과가 앱(expected.json)과 같다', async t => {
  assert.ok(await exists(conformance), 'spec/conformance 사본이 없음 — 앱 저장소에서 tools/kit-spec/sync.py를 돌리세요');
  for (const folder of ['v1', 'v2', 'v3', 'v4', 'catalog']) {
    const expected = JSON.parse(await readFile(join(conformance, folder, 'expected.json'), 'utf8'));
    for (const verdict of ['accept', 'reject']) {
      const files = await readdir(join(conformance, folder, verdict));
      assert.deepEqual(expected.cases.filter(c => c.file.startsWith(`${verdict}/`)).map(c => c.file).sort(),
        files.map(file => `${verdict}/${file}`).sort(), `${folder}/${verdict} 사례 목록`);
    }
    for (const testCase of expected.cases) {
      const label = `${folder}/${testCase.file}`;
      const result = await checkFile(join(conformance, folder, testCase.file));
      assert.equal(result.accepted, testCase.file.startsWith('accept/'), `${label}: ${JSON.stringify(result.problems)}`);
      assert.equal(result.accepted, testCase.expect.accepted, `${label}: 앱 판정과 다름`);
      if (!result.accepted) {
        assert.ok(codes(result).includes(testCase.rule), `${label}: rule ${testCase.rule}이 없음 — ${codes(result)}`);
        continue;
      }
      if (folder === 'catalog') {
        assert.deepEqual(result.entries.map(e => ({...e, id: e.id.toUpperCase()})), testCase.expect.entries, label);
        continue;
      }
      const expect = testCase.expect;
      const {score, timeline} = result;
      assert.equal(score.effectiveFormatVersion, expect.formatVersion, label);
      assert.equal(result.totalBeats, expect.totalQuarters, label);
      assert.equal(round6(result.duration), expect.durationSeconds, label);
      assert.equal(score.barCount, expect.barCount, label);
      assert.deepEqual(timeline.bars.map(b => ({startQuarter: b.startBeat, quarters: b.beats, bpm: b.bpm, startSeconds: round6(b.startSeconds),
        meter: `${b.meter.numerator}/${b.meter.denominator}`})),
      expect.bars.map(b => ({startQuarter: b.startQuarter, quarters: b.quarters, bpm: b.bpm, startSeconds: b.startSeconds, meter: b.meter})), label);
      let simplified = false;
      score.tracks.forEach((track, index) => {
        const want = expect.tracks[index];
        const sound = resolveExtension(track.sound, track.ext, 'sound');
        simplified ||= sound.simplified;
        assert.equal(sound.value, want.effectiveSound, `${label} ${track.part} 소리`);
        const notes = [...track.notes].sort((a, b) => a.beat - b.beat || a.index - b.index);
        assert.deepEqual(notes.map(note => {
          const head = resolveExtension(note.expression?.head, note.expression?.ext, 'head');
          simplified ||= head.simplified || resolveTechnique(sound.value, note.expression).simplified;
          return {id: note.id.toUpperCase(), quarter: note.beat, seconds: round6(secondsAt(score, timeline, note.beat)), isAccent: note.isAccent,
            velocity: note.velocity, head: note.expression?.head ?? null, effectiveHead: head.value};
        }), want.notes.map(({frame24k, ...rest}) => rest), `${label} ${track.part} 음표`);
      });
      assert.equal(simplified, expect.simplified, `${label} 단순화됨`);
      assert.deepEqual(result.warnings.filter(w => ['unknownKey', 'extNotObject'].includes(w.code)).map(w => w.code), expect.warnings, `${label} 경고`);
    }
  }
});

test('앱 가져오기 진단 fixture(import-diagnosis-cases.json)와 받음/거절이 같다', async t => {
  if (!await exists(fixtures)) { t.skip('앱 저장소의 shared/fixtures가 없음'); return; }
  const document = JSON.parse(await readFile(join(fixtures, 'import-diagnosis-cases.json'), 'utf8'));
  for (const testCase of document.cases) {
    const result = await checkFile(join(fixtures, testCase.file));
    assert.equal(result.accepted, testCase.expect.imports, `${testCase.name}: ${JSON.stringify(result.problems)}`);
    // 앱 진단이 코드를 찾은 거절이면 첫 코드를 이 검사기도 낸다.
    if (!testCase.expect.imports && testCase.expect.codes?.length) {
      assert.ok(codes(result).includes(testCase.expect.codes[0]), `${testCase.name}: 앱 ${testCase.expect.codes} / 검사기 ${codes(result)}`);
    }
  }
});

test('출시 판별 호환 표(compat-cases.json)의 main 판정과 같다', async t => {
  if (!await exists(fixtures)) { t.skip('앱 저장소의 shared/fixtures가 없음'); return; }
  const document = JSON.parse(await readFile(join(fixtures, 'compat-cases.json'), 'utf8'));
  for (const testCase of document.cases) {
    const result = await checkFile(join(repository, testCase.file));
    assert.equal(result.accepted ? 'accept' : 'reject', testCase.expect.main, `${testCase.name}: ${JSON.stringify(result.problems)}`);
  }
});

test('목록: 모르는 기능 판은 건너뛰고, 모양이 틀린 판은 그 판만 무시한다', () => {
  const sha = c => c.repeat(64);
  const result = checkCatalogText(JSON.stringify({catalogVersion: 2, entries: [{id: '00000000-0000-4000-8000-000000000001',
    collection: {repertoire: 'r', version: 'v'}, title: 't', scoreSchemaVersion: 4, url: `https://h.example/scores/${sha('a')}.json`, sha256: sha('a'),
    variants: [{requires: ['notation-v1'], url: 'http://h.example/x.json', sha256: sha('b'), scoreSchemaVersion: 4},
      {requires: ['notation-v1'], url: 'https://h.example/y.json', sha256: sha('c'), scoreSchemaVersion: 4}]}]}));
  assert.equal(result.accepted, true);
  assert.equal(result.entries[0].selected.sha256, sha('c'));
  assert.deepEqual(result.warnings.map(w => w.code), ['variantIgnored']);
});

test('ext.attribution: 모양이 맞으면 경고 없이 받고, 틀린 칸·모르는 license는 경고만 하고 거절하지 않는다', async () => {
  const example = JSON.parse(await readFile(new URL('../example/scores/basic-caixa-v4.json', import.meta.url), 'utf8'));
  const full = await checkScoreText(JSON.stringify({...example, ext: {attribution: {composer: '작곡가', arranger: '편곡자', source: '팀 연습 자료',
    copyright: '© 우리 팀', license: 'CC-BY-4.0', url: 'https://example.com/score', note: '메모'}}}));
  assert.equal(full.accepted, true);
  assert.deepEqual(full.warnings.filter(w => w.code === 'attributionIgnored'), []);
  const broken = await checkScoreText(JSON.stringify({...example, ext: {attribution: {composer: '', license: 'MIT', url: 'http://example.com/', note: 'x'.repeat(201), year: 2026}}}));
  assert.equal(broken.accepted, true);
  assert.deepEqual(broken.warnings.filter(w => w.code === 'attributionIgnored').map(w => w.message.split(':')[0]),
    ['ext.attribution.composer', 'ext.attribution.license', 'ext.attribution.url', 'ext.attribution.note', 'ext.attribution.year']);
  const notObject = await checkScoreText(JSON.stringify({...example, ext: {attribution: ['CC0-1.0']}}));
  assert.equal(notObject.accepted, true);
  assert.equal(notObject.warnings.filter(w => w.code === 'attributionIgnored').length, 1);
});
