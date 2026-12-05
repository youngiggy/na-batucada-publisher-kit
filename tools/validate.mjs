import {realpathSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {validate as schemaValidate, graphemeCount} from './schema-lite.mjs';
import {readAttribution} from './rights.mjs';

// 악보 파일(formatVersion 1–4)과 목록(catalog.json, catalogVersion 1–2)의 의미 검사기. 설치할 것이 없다(Node 24+).
// 앱의 「악보 JSON 가져오기」와 같은 판정(받음/거절)을 내는 것이 목표이고, 거절 이유를 사람이 읽는 한국어 줄로 보인다.
// 규칙의 정본은 스펙 문서(SPEC.md, 앱 저장소 docs/formats/)이고, 규칙 코드(beatRange 등)는 그 문서의 검증 규칙 표와 같다.
//
// 앱과 판정을 맞춘 범위: 구조(칸·형식·값 범위), 형식 버전·기능 선언, 박자·템포 구간, 마디 길이, 음표 위치·중복·롤,
// 명시 기보(notation-v1)의 음가 합·붙임줄·잇단음표·빔, 목록 항목 규칙.
// 앱과 맞추지 못한 범위(경고로만 알린다): 인쇄 반복(printedRepeats)의 펼친 재생·방문 연결이 인쇄 정본과 같은지,
// 앱이 기기 안에서만 쓰는 칸(collection·download·sharing 등)의 세부 규칙. 이 둘은 앱(또는 앱 저장소의 Swift 검증기)으로 확인한다.
// Directive: 판정을 앱보다 엄격하게 만들지 않는다(앱이 받는 파일을 여기서 거절하면 팀이 올바른 악보를 못 올린다).
// 앱 판정이 바뀌면 스펙·스키마·이 파일·적합성 묶음을 같이 고치고, 앱 저장소의 validate.test.mjs로 판정이 같은지 확인한다.

const here = fileURLToPath(new URL('.', import.meta.url));
let scoreSchema;
async function loadScoreSchema() {
  scoreSchema ??= JSON.parse(await readFile(join(here, '..', 'schema', 'score.schema.json'), 'utf8'));
  return scoreSchema;
}

// ---------------------------------------------------------------- 앱이 아는 값 (capabilities 목록과 같아야 한다)
export const KNOWN_FEATURES = ['notation-v1', 'timing-sections-v1', 'note-expression-v1', 'circle-x-notehead-v1',
  'printed-bar-repeats-v1', 'agogo-sound-v1', 'inverted-triangle-notehead-v1'];
export const SOUNDS = ['repique', 'caixa', 'timbau', 'marcacao', 'fundo', 'agogo'];
export const HEADS = ['normal', 'cross', 'doubleHead', 'circleX', 'invertedTriangle'];
// ext에만 실리는(대체 가능 등급) 새 소리·머리 중 앱이 아는 것. 아직 없다.
export const EXTENSION_SOUNDS = [];
export const EXTENSION_HEADS = [];
const ENUMS = {
  roll: ['buzz'], hand: ['right', 'left'], head: HEADS, staffPosition: ['upper', 'lower'],
  auxiliary: ['beforeUnresolved', 'afterUnresolved'], surdoTechnique: ['harmonics', 'muffle'],
  surdoVoice: ['first', 'second', 'bookPositions'], sound: SOUNDS
};
const FEATURE = {circleX: 'circle-x-notehead-v1', agogo: 'agogo-sound-v1', triangle: 'inverted-triangle-notehead-v1',
  repeats: 'printed-bar-repeats-v1', notation: 'notation-v1'};
// 앱이 기기 안에서만 쓰는 칸. 외부에서 만드는 파일에는 쓰지 않는다(SPEC 4.6). 이 검사기는 세부 규칙을 보지 않는다.
const APP_FIELDS = ['sourceFileName', 'catalogSourceIDs', 'sourceReferences', 'sourceRanges', 'collection', 'download',
  'composition', 'sourceCatalogAddresses', 'publisherName', 'sharing'];
const KNOWN_KEYS = {
  score: ['barCount', 'beatsPerBar', 'bpm', 'catalogSourceIDs', 'collection', 'composition', 'createdAt', 'download', 'ext',
    'formatVersion', 'id', 'isProtected', 'isReviewed', 'notatedMeter', 'notation', 'printedRepeats', 'publisherName',
    'requiredFeatures', 'reviewNote', 'sharing', 'sourceCatalogAddresses', 'sourceFileName', 'sourceRanges', 'sourceReferences',
    'timingSections', 'title', 'tracks'],
  track: ['ext', 'id', 'name', 'notationNote', 'notes', 'sound', 'surdoVoice'],
  note: ['beat', 'expression', 'ext', 'id', 'isAccent', 'velocity'],
  expression: ['auxiliary', 'durationBeats', 'ext', 'hand', 'head', 'isGhost', 'roll', 'sourceMark', 'staffPosition', 'surdoTechnique']
};
const SWIFT_WHITESPACE = new Set(['\u0009', '\u000A', '\u000B', '\u000C', '\u000D', ' ', '\u0085', ' ', ' ',
  ...Array.from({length: 12}, (_, i) => String.fromCharCode(0x2000 + i)), ' ', ' ', ' ', ' ', '　']);
const isBlank = text => [...text].every(c => SWIFT_WHITESPACE.has(c));
const TOLERANCE = 0.000001; // 앱이 위치·길이를 비교할 때 쓰는 허용 오차(4분음표 단위). 같은 위치(중복) 판정은 정확히 같은 수.

// ---------------------------------------------------------------- JSON 읽기 (앱 진단 해석기와 같은 규칙)
// 끝 쉼표({"a": 1,})와 맨 앞 BOM은 받고, 주석·NaN·작은따옴표는 받지 않는다. 오류는 줄 번호와 함께.
export class JSONSyntaxError extends Error {
  constructor(line) { super(`JSON 문법이 ${line}번째 줄 근처에서 맞지 않아요. 따옴표·쉼표·괄호 짝을 확인해 주세요.`); this.line = line; }
}

export function parseJSON(text) {
  let index = text.charCodeAt(0) === 0xFEFF ? 1 : 0;
  let depth = 0;
  const failure = () => {
    let line = 1;
    for (let i = 0; i < Math.min(index, text.length); i++) if (text.charCodeAt(i) === 0x0A) line++;
    return new JSONSyntaxError(line);
  };
  const space = () => { while (index < text.length && ' \t\n\r'.includes(text[index])) index++; };
  const enter = () => { if (++depth > 256) throw failure(); };
  function value() {
    if (index >= text.length) throw failure();
    const c = text[index];
    if (c === '{') return object();
    if (c === '[') return array();
    if (c === '"') return string();
    if (c === 't') return literal('true', true);
    if (c === 'f') return literal('false', false);
    if (c === 'n') return literal('null', null);
    if (c === '-' || (c >= '0' && c <= '9')) return number();
    throw failure();
  }
  function object() {
    enter(); index++;
    const result = Object.create(null);
    space();
    if (text[index] === '}') { index++; depth--; return result; }
    for (;;) {
      space();
      if (text[index] !== '"') throw failure();
      const key = string();
      space();
      if (text[index] !== ':') throw failure();
      index++; space();
      result[key] = value();
      space();
      if (index >= text.length) throw failure();
      if (text[index] === ',') {
        index++; space();
        if (text[index] === '}') { index++; depth--; return result; }
        continue;
      }
      if (text[index] === '}') { index++; depth--; return result; }
      throw failure();
    }
  }
  function array() {
    enter(); index++;
    const result = [];
    space();
    if (text[index] === ']') { index++; depth--; return result; }
    for (;;) {
      space();
      result.push(value());
      space();
      if (index >= text.length) throw failure();
      if (text[index] === ',') {
        index++; space();
        if (text[index] === ']') { index++; depth--; return result; }
        continue;
      }
      if (text[index] === ']') { index++; depth--; return result; }
      throw failure();
    }
  }
  function string() {
    index++;
    let result = '';
    for (;;) {
      if (index >= text.length) throw failure();
      const code = text.charCodeAt(index);
      if (code === 0x22) { index++; return result; }
      if (code < 0x20) throw failure();
      if (code !== 0x5C) { result += text[index++]; continue; }
      index++;
      const escape = text[index];
      const simple = {'"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t'}[escape];
      if (simple !== undefined) result += simple;
      else if (escape === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(index + 1, index + 5))) {
        result += String.fromCharCode(parseInt(text.slice(index + 1, index + 5), 16));
        index += 4;
      } else throw failure();
      index++;
    }
  }
  function number() {
    const match = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(index, index + 400));
    if (!match) throw failure();
    index += match[0].length;
    const result = Number(match[0]);
    if (!Number.isFinite(result)) throw failure(); // 1e999처럼 Double을 넘는 수는 앱도 거절한다
    return result;
  }
  function literal(word, result) {
    if (text.slice(index, index + word.length) !== word) throw failure();
    index += word.length;
    return result;
  }
  space();
  const result = value();
  space();
  if (index !== text.length) throw failure();
  return result;
}

// ---------------------------------------------------------------- 유리수(기보 onset·duration, 앱 ScoreRational과 같다)
const R_MIN = -1_000_000, R_MAX = 1_000_000, D_MAX = 65_536;
const bounded = (n, d) => Number.isInteger(n) && Number.isInteger(d) && n >= R_MIN && n <= R_MAX && d >= 1 && d <= D_MAX;
const gcd = (a, b) => { while (b !== 0) [a, b] = [b, a % b]; return Math.max(1, a); };
function rat(n, d = 1) {
  if (!bounded(n, d)) return {n, d};
  const g = gcd(Math.abs(n), d);
  return {n: n / g, d: d / g};
}
const valid = r => bounded(r.n, r.d);
const radd = (a, b) => {
  if (!valid(a) || !valid(b)) return {n: 0, d: 0};
  const n = a.n * b.d + b.n * a.d, d = a.d * b.d, g = gcd(Math.abs(n), d);
  return rat(n / g, d / g);
};
const rless = (a, b) => (valid(a) && valid(b)) ? a.n * b.d < b.n * a.d : a.n / a.d < b.n / b.d;
const req = (a, b) => a.n === b.n && a.d === b.d;
const rdouble = r => r.n / r.d;
const VALUE_QUARTERS = {whole: rat(4), half: rat(2), quarter: rat(1), eighth: rat(1, 2), sixteenth: rat(1, 4), thirtySecond: rat(1, 8), sixtyFourth: rat(1, 16)};
const BEAMS = {whole: 0, half: 0, quarter: 0, eighth: 1, sixteenth: 2, thirtySecond: 3, sixtyFourth: 4};
function writtenDuration(element, duration) {
  if (element.isMeasureRest === true) return duration;
  if (!(element.dots >= 0 && element.dots <= 2)) return {n: 0, d: 0};
  const base = VALUE_QUARTERS[element.value];
  const dotN = (1 << (element.dots + 1)) - 1, dotD = 1 << element.dots;
  const tuplet = element.tuplet;
  if (!tuplet) return rat(base.n * dotN, base.d * dotD);
  if (!(tuplet.actual >= 2 && tuplet.actual <= 9 && tuplet.normal >= 1 && tuplet.normal <= 8 && tuplet.actual !== tuplet.normal)) return {n: 0, d: 0};
  return rat(base.n * dotN * tuplet.normal, base.d * dotD * tuplet.actual);
}
// 앱 ScoreNotation.rational: 마디 시작 위치(정수 박)를 1/16 단위 유리수로.
function quarterRational(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1000) return {n: 0, d: 0};
  const units = Math.round(value * 16);
  if (Math.abs(units / 16 - value) >= TOLERANCE) return {n: 0, d: 0};
  return rat(units, 16);
}

// ---------------------------------------------------------------- 박자·템포 시간표(앱 ScoreTimeline과 같다)
export function timeline(score) {
  const fail = {bars: [], totalBeats: NaN, duration: NaN, valid: false};
  if (!(score.barCount >= 1 && score.barCount <= 32 && score.beatsPerBar >= 2 && score.beatsPerBar <= 12 && score.bpm >= 40 && score.bpm <= 200)) return fail;
  const meterOf = m => m ?? {numerator: score.beatsPerBar, denominator: 4};
  const sections = score.timingSections ?? [{startBar: 0, barCount: score.barCount, notatedMeter: meterOf(score.notatedMeter), bpm: score.bpm}];
  if (sections.length === 0 || sections.length > 32) return fail;
  const bars = [];
  let nextBar = 0, beat = 0, seconds = 0;
  for (const section of sections) {
    const meter = section.notatedMeter;
    const length = meter.numerator * 4 / meter.denominator;
    if (!(section.startBar === nextBar && section.barCount > 0 && section.barCount <= score.barCount - nextBar
      && meter.numerator >= 1 && meter.numerator <= 32 && [2, 4, 8, 16].includes(meter.denominator)
      && Number.isInteger(length) && length >= 2 && length <= 12 && section.bpm >= 40 && section.bpm <= 200)) return fail;
    for (let i = 0; i < section.barCount; i++) {
      if (!score.timingSections) seconds = nextBar * length * 60 / section.bpm;
      const end = !score.timingSections ? (nextBar + 1) * length * 60 / section.bpm : seconds + length * 60 / section.bpm;
      bars.push({index: nextBar, startBeat: beat, beats: length, bpm: section.bpm, meter, startSeconds: seconds});
      nextBar++; beat += length; seconds = end;
    }
  }
  if (nextBar !== score.barCount) return fail;
  const first = bars[0];
  if (score.timingSections && (first.beats !== score.beatsPerBar || first.bpm !== score.bpm
    || (score.notatedMeter && (score.notatedMeter.numerator !== first.meter.numerator || score.notatedMeter.denominator !== first.meter.denominator)))) return fail;
  const duration = score.timingSections ? seconds : score.beatsPerBar * score.barCount * 60 / score.bpm;
  return {bars, totalBeats: beat, duration, valid: true};
}
function barIndexOf(line, beat) {
  let index = 0;
  for (const bar of line.bars) if (bar.startBeat <= beat) index = bar.index;
  return index;
}
export function secondsAt(score, line, beat) {
  if (!score.timingSections) return beat * 60 / score.bpm;
  const bar = line.bars[barIndexOf(line, beat)];
  return bar.startSeconds + (beat - bar.startBeat) * 60 / bar.bpm;
}

// ---------------------------------------------------------------- 대체 재생(ext.sound·expression.ext.head·expression.ext.technique)
const TECHNIQUES_BY_SOUND = new Map([
  ['repique', ['rimshot']],
  ['caixa', ['rimshot']],
  ['marcacao', ['muted']],
  ['fundo', ['muted']],
  ['timbau', ['slap']]
]);

function extensionRequest(ext, key) {
  const raw = ext?.[key];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.id !== 'string' || raw.id === '') return null;
  if (raw.fallback === undefined || (key !== 'technique' && raw.fallback === null)) return {id: raw.id, fallback: []};
  if (!Array.isArray(raw.fallback) || !raw.fallback.every(item => typeof item === 'string')) return null;
  return {id: raw.id, fallback: raw.fallback};
}
export function resolveExtension(base, ext, key) {
  const known = key === 'sound' ? [...SOUNDS, ...EXTENSION_SOUNDS] : [...HEADS, ...EXTENSION_HEADS];
  return resolveRequest(base, extensionRequest(ext, key), known);
}

function resolveRequest(base, request, known) {
  if (!request) return {value: base ?? null, simplified: false};
  if (known.includes(request.id)) return {value: request.id, simplified: false};
  const usable = request.fallback.find(item => known.includes(item));
  return {value: usable ?? base ?? null, simplified: true};
}

export function resolveTechnique(sound, expression) {
  const request = extensionRequest(expression?.ext, 'technique');
  const known = expression?.roll === 'buzz' ? [] : TECHNIQUES_BY_SOUND.get(sound) ?? [];
  return resolveRequest(null, request, known);
}

// ---------------------------------------------------------------- 위치 이름(앱 진단 줄과 같은 모양)
function partName(track, index) {
  const name = typeof track?.name === 'string' && !isBlank(track.name) && graphemeCount(track.name) <= 80 ? track.name : null;
  return name ? `${name} 파트` : `${index + 1}번째 파트`;
}
const shown = value => Number.isInteger(value) ? String(value) : String(value);

// ---------------------------------------------------------------- 악보 검사
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

class Report {
  constructor() { this.problems = []; this.warnings = []; }
  fail(code, where, message) { this.problems.push({code, where, message}); }
  warn(code, where, message) { this.warnings.push({code, where, message}); }
}

// Swift Codable과 같은 칸 읽기: 없거나 null이면 필수 칸은 「없음」, 선택 칸은 없는 것. 형식이 틀리면 「형식」.
class Reader {
  constructor(report) { this.report = report; }
  get(object, key, kind, where, {required = false, choices} = {}) {
    const value = object[key];
    if (value === undefined || value === null) {
      if (required) this.report.fail('missing', where, `‘${key}’ 칸이 없어요.${typoHint(object, key)}`);
      return undefined;
    }
    const ok = kind === 'number' ? typeof value === 'number'
      : kind === 'integer' ? typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 2 ** 63
        : kind === 'string' ? typeof value === 'string'
          : kind === 'bool' ? typeof value === 'boolean'
            : kind === 'array' ? Array.isArray(value)
              : kind === 'object' ? isObject(value)
                : kind === 'uuid' ? typeof value === 'string' : true;
    if (!ok) {
      const name = {number: '숫자', integer: '정수', string: '글자', bool: 'true 또는 false', array: '[ ] 목록', object: '{ } 묶음', uuid: '글자'}[kind];
      this.report.fail('type', where, `‘${key}’ 칸에는 ${name} 값을 넣어야 해요.`);
      return undefined;
    }
    if (kind === 'uuid' && !UUID_PATTERN.test(value)) {
      this.report.fail('uuid', where, `‘${key}’ 값이 ID 모양(8-4-4-4-12자리, 0~9와 a~f)이 아니에요.`);
      return undefined;
    }
    if (choices && !choices.includes(value)) {
      this.report.fail('enum', where, `‘${key}’ 칸에 ‘${value}’ 값은 쓸 수 없어요. ${choices.join(', ')} 중 하나여야 해요.`);
      return undefined;
    }
    return value;
  }
}

// 가장 가까운 아는 칸(대소문자만 다르거나 편집 거리 2 이하). 앱 「확인이 필요한 칸」과 같은 규칙.
function editDistance(a, b) {
  let previous = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const current = [i + 1];
    for (let j = 0; j < b.length; j++) current[j + 1] = Math.min(previous[j + 1] + 1, current[j] + 1, previous[j] + (a[i] === b[j] ? 0 : 1));
    previous = current;
  }
  return previous[b.length];
}
const asciiLower = text => text.replace(/[A-Z]/g, c => c.toLowerCase());
const byUnits = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export function suggestedKey(key, known) {
  const candidates = known.filter(k => k !== 'ext').sort(byUnits);
  const target = asciiLower(key);
  const same = candidates.find(k => asciiLower(k) === target);
  if (same) return same;
  let best = null;
  for (const candidate of candidates) {
    const distance = editDistance(target, asciiLower(candidate));
    if (distance <= 2 && (best === null || distance < best.distance)) best = {key: candidate, distance};
  }
  return best?.key ?? null;
}
function typoHint(object, key) {
  for (const candidate of Object.keys(object).sort(byUnits)) {
    for (const level of Object.keys(KNOWN_KEYS)) {
      const known = KNOWN_KEYS[level];
      if (!known.includes(key) || known.includes(candidate)) continue;
      if (suggestedKey(candidate, known) === key) return ` "${candidate}" 칸을 잘못 쓴 건가요?`;
    }
  }
  return '';
}

// 인쇄 반복 안쪽은 앱이 모르는 칸·null을 거절한다(스키마의 칸 목록으로 확인).
function unknownInside(node, value, path, schema, out) {
  if (node.$ref) node = node.$ref.slice(2).split('/').reduce((n, k) => n[k], schema);
  if (Array.isArray(value) && node.items) value.forEach((item, i) => unknownInside(node.items, item, `${path}[${i}]`, schema, out));
  if (isObject(value) && node.properties) {
    for (const [key, child] of Object.entries(value)) {
      if (!Object.hasOwn(node.properties, key) || child === null) out.push(`${path}.${key}`);
      else unknownInside(node.properties[key], child, `${path}.${key}`, schema, out);
    }
  }
}

/** 악보 JSON 글자를 앱의 파일 가져오기처럼 판정한다. 반환: {accepted, problems, warnings, score, timeline} */
export async function checkScoreText(text) {
  const report = new Report();
  const result = () => ({accepted: report.problems.length === 0, problems: report.problems, warnings: report.warnings});
  let root;
  try { root = parseJSON(text); } catch (error) {
    if (error instanceof JSONSyntaxError) { report.fail('syntax', null, error.message); return result(); }
    throw error;
  }
  if (!isObject(root)) { report.fail('notObject', null, '파일 맨 바깥이 { }로 감싼 악보 하나가 아니에요.'); return result(); }
  const read = new Reader(report);
  let payload = root, envelopeVersion = null;
  if (root.format !== undefined || root.score !== undefined) {
    // 공유 봉투 {"format", "scoreSchemaVersion", "score"}: 안의 악보를 본다.
    const format = read.get(root, 'format', 'string', '봉투', {required: true});
    envelopeVersion = read.get(root, 'scoreSchemaVersion', 'integer', '봉투', {required: true});
    payload = read.get(root, 'score', 'object', '봉투', {required: true});
    if (format !== undefined && !['na-batucada.score', 'na-batucada.grid-score'].includes(format)) {
      report.fail('envelope', '봉투', `format은 "na-batucada.score" 또는 "na-batucada.grid-score"여야 해요(지금 "${format}").`);
    }
    if (envelopeVersion !== undefined && !(envelopeVersion >= 1 && envelopeVersion <= 4)) {
      report.fail('envelope', '봉투', `scoreSchemaVersion은 1~4여야 해요(지금 ${envelopeVersion}).`);
    }
    if (!payload) return result();
  }
  const schema = await loadScoreSchema();

  // 1) 기능 선언을 다른 칸보다 먼저 본다(모르는 기능이면 새 enum 값을 읽기 전에 거절 — 앱과 같은 순서).
  let declared = [];
  if (payload.requiredFeatures !== undefined && payload.requiredFeatures !== null) {
    if (!Array.isArray(payload.requiredFeatures) || !payload.requiredFeatures.every(item => typeof item === 'string')) {
      report.fail('type', null, '‘requiredFeatures’ 칸에는 [ ] 목록(글자) 값을 넣어야 해요.');
    } else {
      declared = payload.requiredFeatures;
      if (declared.length > 16) report.fail('featureTooMany', null, `requiredFeatures는 16개 이하여야 해요(지금 ${declared.length}개).`);
      const listed = new Set();
      for (const feature of declared) {
        if (!KNOWN_FEATURES.includes(feature)) report.fail('featureUnknown', null, `requiredFeatures의 "${feature}" 항목은 이 앱이 모르는 기능이에요.`);
        else if (listed.has(feature)) report.fail('featureDuplicate', null, `requiredFeatures에 "${feature}" 항목이 두 번 있어요. 한 번만 넣어 주세요.`);
        listed.add(feature);
      }
    }
  }
  if (report.problems.some(p => p.code === 'featureUnknown')) return result();

  // 2) 칸 읽기(구조). 앱이 기기에서만 쓰는 칸은 판정하지 않고 경고한다.
  const score = {};
  for (const key of ['id']) score.id = read.get(payload, key, 'uuid', null, {required: true});
  score.title = read.get(payload, 'title', 'string', null, {required: true});
  score.bpm = read.get(payload, 'bpm', 'number', null, {required: true});
  score.beatsPerBar = read.get(payload, 'beatsPerBar', 'integer', null, {required: true});
  score.barCount = read.get(payload, 'barCount', 'integer', null, {required: true});
  const rawTracks = read.get(payload, 'tracks', 'array', null, {required: true});
  score.reviewNote = read.get(payload, 'reviewNote', 'string', null, {required: true});
  read.get(payload, 'isReviewed', 'bool', null, {required: true});
  read.get(payload, 'createdAt', 'number', null, {required: true});
  read.get(payload, 'isProtected', 'bool', null);
  score.formatVersion = read.get(payload, 'formatVersion', 'integer', null);
  score.requiredFeatures = declared.length || Array.isArray(payload.requiredFeatures) ? declared : undefined;
  const meter = (value, where) => {
    if (!isObject(value)) return undefined;
    const numerator = read.get(value, 'numerator', 'integer', where, {required: true});
    const denominator = read.get(value, 'denominator', 'integer', where, {required: true});
    return numerator === undefined || denominator === undefined ? undefined : {numerator, denominator};
  };
  const rawMeter = read.get(payload, 'notatedMeter', 'object', null);
  score.notatedMeter = rawMeter && meter(rawMeter, 'notatedMeter');
  const rawSections = read.get(payload, 'timingSections', 'array', null);
  if (rawSections) {
    score.timingSections = rawSections.map((section, index) => {
      const where = `timingSections ${index + 1}번째 구간`;
      if (!isObject(section)) { report.fail('entry', where, '이 칸은 { } 묶음이어야 해요.'); return null; }
      const notated = read.get(section, 'notatedMeter', 'object', where, {required: true});
      return {startBar: read.get(section, 'startBar', 'integer', where, {required: true}),
        barCount: read.get(section, 'barCount', 'integer', where, {required: true}),
        notatedMeter: notated && meter(notated, where), bpm: read.get(section, 'bpm', 'number', where, {required: true})};
    });
  }
  for (const key of APP_FIELDS) {
    if (payload[key] !== undefined && payload[key] !== null) {
      report.warn('appField', null, `‘${key}’ 칸은 앱이 기기 안에서 쓰는 칸이에요. 이 검사기는 세부 규칙을 보지 않아요. 나누는 파일에는 넣지 마세요.`);
    }
  }
  if (payload.ext !== undefined && payload.ext !== null && !isObject(payload.ext)) {
    report.warn('extNotObject', '악보', '"ext" 칸은 { } 묶음이 아니라서 쓰지 않아요.');
  }
  // ext.attribution(2026-11-28, 무시 가능 등급): 누가 권리를 가졌는지 적는 칸. 모양이 틀린 칸은 버리고 경고만 한다(거절하지 않는다).
  if (isObject(payload.ext)) {
    for (const problem of readAttribution(payload.ext.attribution).problems) report.warn('attributionIgnored', '악보', `ext.${problem}.`);
  }
  for (const key of Object.keys(payload).sort(byUnits)) {
    if (KNOWN_KEYS.score.includes(key)) continue;
    const suggestion = suggestedKey(key, KNOWN_KEYS.score);
    report.warn('unknownKey', '악보', `"${key}" 칸은 앱이 모르는 칸이라 쓰지 않아요.${suggestion ? ` "${suggestion}"의 오타인가요?` : ''}`);
  }

  // 기보·인쇄 반복의 구조는 스키마로 본다(앱의 칸 목록·범위와 같다).
  const notation = payload.notation === null ? undefined : payload.notation;
  const printed = payload.printedRepeats === null ? undefined : payload.printedRepeats;
  for (const [key, value, def] of [['notation', notation, 'notation'], ['printedRepeats', printed, 'printedRepeats']]) {
    if (value === undefined) continue;
    const errors = schemaValidate({$defs: schema.$defs, $ref: `#/$defs/${def}`}, value, {maxErrors: 3});
    for (const error of errors) report.fail(key === 'notation' ? 'notation' : 'printedRepeats', key, `구조가 맞지 않아요: ${error}`);
    if (key === 'printedRepeats') {
      const unknown = [];
      unknownInside(schema.$defs.printedRepeats, value, 'printedRepeats', schema, unknown);
      for (const path of unknown.slice(0, 3)) report.fail('printedRepeats', path, '인쇄 반복 안에는 앱이 모르는 칸이나 null 값을 둘 수 없어요.');
    }
  }
  score.notation = notation;
  score.printedRepeats = printed;

  // 파트·음표
  score.tracks = [];
  for (const [index, rawTrack] of (rawTracks ?? []).entries()) {
    const part = partName(rawTrack, index);
    if (!isObject(rawTrack)) { report.fail('entry', part, '이 칸은 { } 묶음이어야 해요.'); continue; }
    const track = {
      raw: rawTrack, part,
      id: read.get(rawTrack, 'id', 'uuid', part, {required: true}),
      name: read.get(rawTrack, 'name', 'string', part, {required: true}),
      sound: read.get(rawTrack, 'sound', 'string', part, {required: true, choices: SOUNDS}),
      notationNote: read.get(rawTrack, 'notationNote', 'string', part),
      ext: isObject(rawTrack.ext) ? rawTrack.ext : undefined,
      notes: []
    };
    read.get(rawTrack, 'surdoVoice', 'string', part, {choices: ENUMS.surdoVoice});
    if (rawTrack.ext !== undefined && rawTrack.ext !== null && !isObject(rawTrack.ext)) report.warn('extNotObject', part, '"ext" 칸은 { } 묶음이 아니라서 쓰지 않아요.');
    for (const key of Object.keys(rawTrack).sort(byUnits)) {
      if (KNOWN_KEYS.track.includes(key)) continue;
      const suggestion = suggestedKey(key, KNOWN_KEYS.track);
      report.warn('unknownKey', part, `"${key}" 칸은 앱이 모르는 칸이라 쓰지 않아요.${suggestion ? ` "${suggestion}"의 오타인가요?` : ''}`);
    }
    const rawNotes = read.get(rawTrack, 'notes', 'array', part, {required: true}) ?? [];
    for (const [noteIndex, rawNote] of rawNotes.entries()) {
      const where = `${part} ${noteIndex + 1}번째 음표`;
      if (!isObject(rawNote)) { report.fail('entry', where, '이 칸은 { } 묶음이어야 해요.'); continue; }
      const note = {
        where, index: noteIndex,
        id: read.get(rawNote, 'id', 'uuid', where, {required: true}),
        beat: read.get(rawNote, 'beat', 'number', where, {required: true}),
        velocity: read.get(rawNote, 'velocity', 'number', where, {required: true}),
        isAccent: read.get(rawNote, 'isAccent', 'bool', where, {required: true})
      };
      for (const key of Object.keys(rawNote).sort(byUnits)) {
        if (KNOWN_KEYS.note.includes(key)) continue;
        const suggestion = suggestedKey(key, KNOWN_KEYS.note);
        report.warn('unknownKey', where, `"${key}" 칸은 앱이 모르는 칸이라 쓰지 않아요.${suggestion ? ` "${suggestion}"의 오타인가요?` : ''}`);
      }
      if (rawNote.ext !== undefined && rawNote.ext !== null && !isObject(rawNote.ext)) report.warn('extNotObject', where, '"ext" 칸은 { } 묶음이 아니라서 쓰지 않아요.');
      const rawExpression = read.get(rawNote, 'expression', 'object', where);
      if (rawExpression) {
        const expression = {ext: isObject(rawExpression.ext) ? rawExpression.ext : undefined};
        for (const key of ['roll', 'hand', 'head', 'staffPosition', 'auxiliary', 'surdoTechnique']) {
          expression[key] = read.get(rawExpression, key, 'string', where, {choices: ENUMS[key]});
        }
        expression.durationBeats = read.get(rawExpression, 'durationBeats', 'number', where);
        expression.isGhost = read.get(rawExpression, 'isGhost', 'bool', where);
        expression.sourceMark = read.get(rawExpression, 'sourceMark', 'string', where);
        for (const key of Object.keys(rawExpression).sort(byUnits)) {
          if (key === 'ext' && rawExpression.ext !== null && !isObject(rawExpression.ext)) {
            report.warn('extNotObject', where, 'expression 안의 "ext" 칸은 { } 묶음이 아니라서 쓰지 않아요.');
            continue;
          }
          if (KNOWN_KEYS.expression.includes(key)) continue;
          const suggestion = suggestedKey(key, KNOWN_KEYS.expression);
          report.warn('unknownKey', where, `expression 안의 "${key}" 칸은 앱이 모르는 칸이라 쓰지 않아요.${suggestion ? ` "${suggestion}"의 오타인가요?` : ''}`);
        }
        note.expression = expression;
      }
      track.notes.push(note);
    }
    score.tracks.push(track);
  }
  // 구조 문제가 있으면 의미 검사는 하지 않는다(앱은 읽기 단계에서 멈춘다).
  if (report.problems.length) return result();

  // 3) 형식 버전과 기능 선언(앱 validateFormatSupport)
  const usesExpression = score.tracks.some(t => t.notes.some(n => n.expression));
  const minimum = score.notation ? 4 : score.timingSections ? 3 : (score.notatedMeter || usesExpression) ? 2 : 1;
  const effective = score.formatVersion ?? minimum;
  score.effectiveFormatVersion = effective;
  if (!(effective >= 1 && effective <= 4)) {
    report.fail('formatVersion', null, `formatVersion은 1~4 중 하나여야 해요(지금 ${effective}).`);
  } else if (effective === 4 && !score.notation) {
    report.fail('formatVersion4', null, 'formatVersion 4는 notation이 있는 악보에만 쓸 수 있어요. 2나 3으로 바꿔 주세요.');
  } else if (effective < minimum) {
    const why = score.notation ? 'notation을 쓰면 formatVersion은 4여야 해요.'
      : score.timingSections ? 'timingSections를 쓰면 formatVersion은 3 이상이어야 해요.'
        : 'notatedMeter나 expression을 쓰면 formatVersion은 2 이상이어야 해요.';
    report.fail('formatVersionLow', null, why);
  }
  if (envelopeVersion !== null && envelopeVersion !== undefined && effective > envelopeVersion) {
    report.fail('envelope', '봉투', `봉투의 scoreSchemaVersion(${envelopeVersion})보다 악보 형식 버전(${effective})이 높아요.`);
  }
  const uses = {
    [FEATURE.agogo]: ['sound "agogo"', score.tracks.some(t => t.sound === 'agogo')],
    [FEATURE.circleX]: ['head "circleX"', score.tracks.some(t => t.notes.some(n => n.expression?.head === 'circleX'))],
    [FEATURE.triangle]: ['head "invertedTriangle"', score.tracks.some(t => t.notes.some(n => n.expression?.head === 'invertedTriangle'))],
    [FEATURE.repeats]: ['printedRepeats', score.printedRepeats !== undefined]
  };
  for (const [feature, [usage, used]] of Object.entries(uses)) {
    if (used && !declared.includes(feature)) report.fail('featureMissing', null, `${usage} 값을 쓰면 requiredFeatures에 "${feature}" 항목도 넣어야 해요.`);
    else if (!used && declared.includes(feature)) report.fail('featureUnused', null, `requiredFeatures에서 "${feature}" 항목을 빼 주세요. 이 기능을 쓰는 파트·음표가 없어요.`);
  }
  if (score.printedRepeats && !(effective === 4 && score.notation)) report.fail('printedRepeats', null, '인쇄 반복은 formatVersion 4 + notation 악보에만 쓸 수 있어요.');
  if (Boolean(score.notation) !== declared.includes(FEATURE.notation)) {
    // 두 앱 모두 이 일치를 보지 않고 받는다(2026-11-27 Android를 iOS에 맞춤). 쓰는 쪽 규칙(SPEC 3.2·7.4 MUST)이라 경고만 한다.
    report.warn('notationFeature', null, score.notation ? 'notation이 있으면 requiredFeatures에 "notation-v1"도 넣으세요(앱은 받지만 스펙의 쓰는 규칙이에요).'
      : 'notation이 없으면 requiredFeatures에서 "notation-v1"을 빼세요(앱은 받지만 스펙의 쓰는 규칙이에요).');
  }
  if (report.problems.length) return result();

  // 4) 내용(앱 validated)
  const line = timeline(score);
  if (score.timingSections && !line.valid) {
    report.fail('timingSections', 'timingSections', '구간은 0마디부터 빈틈없이 이어지고, 구간 barCount 합이 최상위 barCount와 같고, 첫 구간의 박자·bpm이 최상위와 같고, 마디마다 4분음표 2~12개(정수)여야 해요. bpm은 40~200, 구간은 32개 이하.');
  }
  if (score.notatedMeter) {
    const {numerator, denominator} = score.notatedMeter;
    if (!(numerator >= 1 && numerator <= 32) || ![2, 4, 8, 16].includes(denominator)) {
      report.fail('meterRange', null, 'notatedMeter의 numerator는 1~32, denominator는 2·4·8·16 중 하나여야 해요.');
    } else if (numerator * 4 / denominator !== score.beatsPerBar) {
      report.fail('meterMismatch', null, `notatedMeter(${numerator}/${denominator})와 beatsPerBar(${score.beatsPerBar})가 맞지 않아요. numerator×4÷denominator가 beatsPerBar와 같아야 해요.`);
    }
  }
  if (isBlank(score.title) || graphemeCount(score.title) > 120) report.fail('title', null, 'title은 1~120자여야 해요.');
  if (!(score.bpm >= 40 && score.bpm <= 200)) report.fail('bpm', null, `bpm은 40~200이어야 해요(지금 ${shown(score.bpm)}).`);
  if (!(score.beatsPerBar >= 2 && score.beatsPerBar <= 12)) report.fail('beatsPerBar', null, `beatsPerBar는 2~12여야 해요(지금 ${score.beatsPerBar}).`);
  if (!(score.barCount >= 1 && score.barCount <= 32)) report.fail('barCount', null, `barCount는 1~32여야 해요(지금 ${score.barCount}).`);
  const totalBeats = score.timingSections ? line.totalBeats : score.beatsPerBar * score.barCount;
  const duration = score.timingSections ? line.duration : totalBeats * 60 / score.bpm;
  if (duration > 180) report.fail('duration', null, `곡 전체 길이가 ${Math.ceil(duration)}초예요. 180초 이하가 되게 barCount를 줄이거나 bpm을 올려 주세요.`);
  if (!(score.tracks.length >= 1 && score.tracks.length <= 16)) report.fail('trackCount', null, `파트(tracks)는 1~16개여야 해요(지금 ${score.tracks.length}개).`);
  const trackIDs = new Set();
  for (const track of score.tracks) {
    if (trackIDs.has(track.id.toUpperCase())) report.fail('duplicatePartID', track.part, '파트 id가 앞의 다른 파트와 같아요. id는 서로 달라야 해요.');
    trackIDs.add(track.id.toUpperCase());
  }
  if (graphemeCount(score.reviewNote) > 4000) report.fail('reviewNote', null, 'reviewNote는 4000자 이하여야 해요.');

  const noteIDs = new Set();
  let noteCount = 0;
  const location = (track, note) => {
    if (!line.valid || !(note.beat >= 0 && note.beat < totalBeats)) return note.where;
    return `${track.part} ${barIndexOf(line, note.beat) + 1}마디(${note.index + 1}번째 음표, beat ${shown(note.beat)})`;
  };
  for (const track of score.tracks) {
    if ((track.notationNote ? graphemeCount(track.notationNote) : 0) > 500) report.fail('notationNote', track.part, 'notationNote는 500자 이하여야 해요.');
    if (isBlank(track.name) || graphemeCount(track.name) > 80) report.fail('name', track.part, 'name은 1~80자여야 해요.');
    noteCount += track.notes.length;
    const positions = [...new Set(track.notes.map(n => n.beat + 0))].sort((a, b) => a - b);
    const counts = new Map();
    for (const note of track.notes) counts.set(note.beat + 0, (counts.get(note.beat + 0) ?? 0) + 1);
    const reported = new Set();
    const sound = resolveExtension(track.sound, track.ext, 'sound').value;
    for (const note of track.notes) {
      const where = location(track, note);
      if (!(note.beat >= 0 && note.beat < totalBeats)) {
        report.fail('beatRange', where, `음표 위치(beat ${shown(note.beat)})가 곡 길이를 벗어나요. beat는 0 이상 ${shown(totalBeats)} 미만이어야 해요.`);
      }
      if (!(note.velocity >= 0 && note.velocity <= 1)) report.fail('velocity', where, `velocity는 0~1이어야 해요(지금 ${shown(note.velocity)}).`);
      if (noteIDs.has(note.id.toUpperCase())) report.fail('duplicateNoteID', where, '음표 id가 앞의 다른 음표와 같아요. id는 서로 달라야 해요.');
      noteIDs.add(note.id.toUpperCase());
      if ((counts.get(note.beat + 0) ?? 0) > 1 && !reported.has(note.beat + 0)) {
        reported.add(note.beat + 0);
        report.fail('duplicatePosition', where, `같은 위치(beat ${shown(note.beat)})에 음표가 둘 이상 있어요. 한 파트 안에서 beat가 겹치면 안 돼요.`);
      }
      const expression = note.expression;
      if (!expression) continue;
      const technique = resolveTechnique(sound, expression);
      if (technique.simplified) {
        const requested = JSON.stringify(expression.ext.technique.id);
        const replacement = technique.value ? `"${technique.value}" 주법으로`
          : expression.roll === 'buzz' ? '기본 버즈로' : '기본 타격으로';
        report.warn('techniqueSimplified', where, `${sound} 소리에서 요청한 ${requested} 주법 대신 ${replacement} 재생해요.`);
      }
      if (expression.sourceMark !== undefined && graphemeCount(expression.sourceMark) > 120) report.fail('sourceMark', where, 'sourceMark는 120자 이하여야 해요.');
      const length = expression.durationBeats;
      if (length !== undefined && !(length >= 1 / 64 && length <= totalBeats && note.beat + length <= totalBeats + TOLERANCE)) {
        report.fail('durationRange', where, `durationBeats(${shown(length)})는 0.015625 이상이고 곡 끝을 넘지 않아야 해요.`);
      }
      if (expression.roll !== undefined) {
        if (length === undefined) report.fail('rollDuration', where, '롤(roll) 음표에 durationBeats가 없어요.');
        else if ((counts.get(note.beat + 0) ?? 0) === 1) {
          const next = positions.find(p => p > note.beat) ?? totalBeats;
          if (note.beat + length > next + TOLERANCE) {
            report.fail('rollOverlap', where, `롤 길이(durationBeats ${shown(length)})가 다음 음표(beat ${shown(next)})를 넘어가요.`);
          }
        }
      }
    }
  }
  if (noteCount > 8192) report.fail('noteCount', null, `음표가 모두 ${noteCount}개예요. 8192개 이하여야 해요.`);
  if (score.notation && line.valid) checkNotation(score, line, report);
  if (score.printedRepeats) await checkPrintedRepeats(score, report);
  return {...result(), score, timeline: line, totalBeats, duration};
}

// 명시 기보(notation-v1): 앱 ScoreNotation.validated와 같은 규칙.
function checkNotation(score, line, report) {
  const notation = score.notation;
  const fail = message => report.fail('notation', 'notation', message);
  const upper = id => id?.toUpperCase();
  const parts = notation.parts;
  const trackIDs = score.tracks.map(t => upper(t.id));
  const partIDs = parts.map(p => upper(p.trackID));
  if (!(parts.length === score.tracks.length && new Set(partIDs).size === partIDs.length
    && partIDs.every(id => trackIDs.includes(id)) && trackIDs.every(id => partIDs.includes(id)))) {
    return fail('기보 파트(parts)는 tracks와 하나씩 같은 trackID로 이어져야 해요.');
  }
  const ids = new Set(), groupIDs = new Set();
  let elementCount = 0;
  for (const part of parts) {
    const track = score.tracks.find(t => upper(t.id) === upper(part.trackID));
    if (part.measures.length !== line.bars.length) return fail(`${track.part}: 기보 마디 수(${part.measures.length})가 악보 마디 수(${line.bars.length})와 달라요.`);
    const attacks = new Map(), previous = new Map(), tiedFrom = new Set();
    for (const [bar, measure] of part.measures.entries()) {
      const at = `${track.part} ${bar + 1}마디`;
      const timelineMeter = line.bars[bar].meter;
      const first = parts[0].measures[bar];
      if (ids.has(upper(measure.id)) || measure.barIndex !== bar || measure.meter.numerator !== timelineMeter.numerator
        || measure.meter.denominator !== timelineMeter.denominator || !(measure.bpm >= 40 && measure.bpm <= 200) || measure.bpm !== first.bpm
        || (score.timingSections ? measure.bpm !== line.bars[bar].bpm : measure.bpm !== part.measures[0].bpm) || measure.elements.length === 0) {
        return fail(`${at}: 마디 id·barIndex·박자표·bpm이 악보 시간표와 맞아야 해요(박자·템포·마디 순서를 확인하세요).`);
      }
      ids.add(upper(measure.id));
      const barStart = quarterRational(line.bars[bar].startBeat);
      const barLength = rat(measure.meter.numerator * 4, measure.meter.denominator);
      let next = rat(0);
      for (const element of measure.elements) {
        elementCount++;
        const onset = rat(element.onset.numerator, element.onset.denominator);
        const length = rat(element.duration.numerator, element.duration.denominator);
        const written = writtenDuration(element, length);
        if (elementCount > 32768 || ids.has(upper(element.id)) || !valid(onset) || !valid(length) || !req(onset, next)
          || !rless(rat(0), length) || !valid(written) || !req(written, length)) {
          return fail(`${at}: 음가·쉼표·유리수 길이 또는 ID를 확인하세요(onset은 앞 요소의 끝과 같고, duration은 음가·점·잇단음표로 계산한 길이와 같아야 해요).`);
        }
        ids.add(upper(element.id));
        next = radd(next, length);
        if (!valid(next) || rless(barLength, next)) return fail(`${at}: 마디 길이를 초과했어요.`);
        const absolute = radd(barStart, onset);
        if (element.kind === 'rest') {
          if (element.noteID || element.tieFrom || element.beamGroup) return fail(`${at}: 쉼표는 noteID·tieFrom·beamGroup을 가질 수 없어요.`);
        } else if (element.tieFrom) {
          const from = previous.get(upper(element.tieFrom));
          if (element.noteID || !from || from.kind !== 'note' || !req(from.end, absolute) || tiedFrom.has(upper(element.tieFrom))) {
            return fail(`${at}: 붙임줄로 이어진 음(tieFrom)은 바로 앞 음표에서 이어지고 noteID가 없어야 해요(다시 치지 않아요).`);
          }
          tiedFrom.add(upper(element.tieFrom));
        } else {
          if (!element.noteID || attacks.has(upper(element.noteID))) return fail(`${at}: 치는 음표에는 tracks의 음표 id와 같은 noteID가 하나씩 필요해요.`);
          attacks.set(upper(element.noteID), rdouble(absolute));
        }
        if (element.isMeasureRest === true && !(element.kind === 'rest' && req(onset, rat(0)) && req(length, barLength)
          && element.value === 'whole' && element.dots === 0 && !element.tuplet)) {
          return fail(`${at}: 한 마디 쉼표(isMeasureRest)는 온쉼표 기호(whole, 점·잇단음표 없음)로 마디 전체를 채워야 해요.`);
        }
        if (element.beamGroup && BEAMS[element.value] === 0) return fail(`${at}: 빔(beamGroup)은 8분음표 이하에만 쓸 수 있어요.`);
        previous.set(upper(element.id), {kind: element.kind, end: radd(absolute, length)});
      }
      if (!req(next, barLength)) return fail(`${at}: 쉼표를 포함해 음가 합이 마디 길이(${rdouble(barLength)}박)와 같아야 해요.`);
      const groups = (key) => {
        const map = new Map();
        for (const element of measure.elements) {
          const id = key(element);
          if (id) map.set(id, [...(map.get(id) ?? []), element]);
        }
        return map;
      };
      const adjacent = members => members.every((m, i) => i === 0 || req(radd(rat(members[i - 1].onset.numerator, members[i - 1].onset.denominator),
        rat(members[i - 1].duration.numerator, members[i - 1].duration.denominator)), rat(m.onset.numerator, m.onset.denominator)));
      for (const [group, members] of groups(e => upper(e.beamGroup))) {
        if (groupIDs.has(group) || members.length < 2 || !adjacent(members)) return fail(`${at}: 빔 묶음은 한 마디 안의 이어진 음표 2개 이상이어야 해요.`);
        groupIDs.add(group);
      }
      for (const [group, members] of groups(e => upper(e.tuplet?.groupID))) {
        const tuplet = members[0].tuplet;
        if (groupIDs.has(group) || members.length !== tuplet.actual || !adjacent(members)
          || !members.every(m => m.tuplet.actual === tuplet.actual && m.tuplet.normal === tuplet.normal && m.value === members[0].value && m.dots === members[0].dots)) {
          return fail(`${at}: 잇단음표 묶음은 actual개의 같은 음가가 이어져야 해요(비율과 묶음을 확인하세요).`);
        }
        groupIDs.add(group);
      }
    }
    const mismatched = track.notes.find(note => {
      const attack = attacks.get(upper(note.id));
      return attack === undefined || Math.abs(attack - note.beat) > TOLERANCE;
    });
    if (attacks.size !== track.notes.length || mismatched) {
      const detail = mismatched ? ` 예: 음표 ${mismatched.index + 1}번째(beat ${shown(mismatched.beat)})${attacks.has(upper(mismatched.id))
        ? `의 기보 위치는 ${shown(attacks.get(upper(mismatched.id)))}예요(차이는 0.000001 이하여야 해요 — 셋잇단은 소수 6자리 이상).` : '에 맞는 기보 noteID가 없어요.'}` : '';
      return fail(`${track.part}: 기보의 타격(noteID·위치)과 tracks의 음표가 달라요.${detail}`);
    }
  }
  for (const id of groupIDs) if (ids.has(id)) return fail('기보 ID(마디·요소·묶음)가 서로 겹쳐요.');
}

// 인쇄 반복: 마크·연습 계획 규칙과 인쇄 정본(source)을 앱처럼 본다. 펼친 재생·방문 연결의 일치는 보지 않는다(경고).
async function checkPrintedRepeats(score, report) {
  const form = score.printedRepeats;
  const fail = message => report.fail('printedRepeats', 'printedRepeats', message);
  if (form.marks.length !== form.plan.length) return fail('반복 마크(marks)와 연습 계획(plan)의 수가 같아야 해요.');
  for (const [index, mark] of form.marks.entries()) {
    const item = form.plan[index];
    if (mark.startBar !== item.startBar || mark.endBarExclusive !== item.endBarExclusive || (mark.rawText ? graphemeCount(mark.rawText) : 0) > 120
      || (mark.kind === 'text' && isBlank(mark.rawText ?? '')) || (mark.indicatedNumber !== undefined && !(mark.indicatedNumber >= 2 && mark.indicatedNumber <= 1000))) {
      return fail(`${index + 1}번째 반복: 원본 반복 범위·문구·숫자를 확인하세요.`);
    }
    if (mark.countMeaning === 'explicitTotalPasses') {
      if (!(mark.indicatedNumber >= 2 && mark.indicatedNumber <= 16) || (item.countBasis === 'explicitTotalPasses' && item.totalPasses !== mark.indicatedNumber)) {
        return fail(`${index + 1}번째 반복: 명시된 원본 총횟수와 연습 계획이 달라요.`);
      }
    } else if (item.countBasis !== 'practiceArrangement') {
      return fail(`${index + 1}번째 반복: 원본 횟수가 미정·미확인이면 countBasis는 practiceArrangement여야 해요.`);
    }
    if (mark.countMeaning === 'unspecified' && mark.indicatedNumber !== undefined) return fail(`${index + 1}번째 반복: 숫자가 있는 미해석 마크는 unconfirmed로 기록하세요.`);
  }
  const source = form.source;
  const features = source.requiredFeatures ?? [];
  if (!features.includes(FEATURE.notation) || new Set(features).size !== features.length || source.notation?.source !== 'authored') {
    return fail('인쇄 정본(source)은 notation-v1을 선언한 authored 기보 악보여야 해요.');
  }
  let previousEnd = 0;
  for (const item of form.plan) {
    if (!(item.startBar >= previousEnd && item.endBarExclusive > item.startBar && item.endBarExclusive <= source.barCount
      && item.totalPasses >= 2 && item.totalPasses <= 16 && !isBlank(item.countEvidence) && graphemeCount(item.countEvidence) <= 1000)) {
      return fail('반복 구간은 순서대로 겹침 없이, 총 연주 횟수는 2~16으로 명시하세요.');
    }
    previousEnd = item.endBarExclusive;
  }
  const printed = {id: '00000000-0000-0000-0000-000000000000', title: '인쇄 반복 정본', bpm: source.bpm, beatsPerBar: source.beatsPerBar,
    barCount: source.barCount, tracks: source.tracks, reviewNote: '', isReviewed: false, createdAt: 0, formatVersion: 4,
    requiredFeatures: source.requiredFeatures, notation: source.notation};
  if (source.notatedMeter) printed.notatedMeter = source.notatedMeter;
  if (source.timingSections) printed.timingSections = source.timingSections;
  const inner = await checkScoreText(JSON.stringify(printed));
  for (const problem of inner.problems) report.fail('printedRepeats', `printedRepeats.source ${problem.where ?? ''}`.trim(), problem.message);
  report.warn('printedRepeatsUnfold', 'printedRepeats', '인쇄 반복의 펼친 재생(tracks·notation)과 방문 연결(bars·elements)이 인쇄 정본과 같은지는 이 검사기가 보지 않아요. 앱이나 앱 저장소의 Swift 검증기로 확인하세요.');
}

// ---------------------------------------------------------------- 목록(catalog.json)
const LOWER_HEX_64 = /^[0-9a-f]{64}$/;
function httpsURL(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '' && !url.username && !url.password;
  } catch { return false; }
}

/** 목록 JSON 글자를 앱의 목록 읽기처럼 판정한다. 받기 전에 고를 판(variants)도 계산한다. */
export function checkCatalogText(text, {knownFeatures = KNOWN_FEATURES} = {}) {
  const report = new Report();
  const result = extra => ({accepted: report.problems.length === 0, problems: report.problems, warnings: report.warnings, ...extra});
  let catalog;
  try { catalog = parseJSON(text); } catch (error) {
    if (error instanceof JSONSyntaxError) { report.fail('syntax', null, error.message); return result(); }
    throw error;
  }
  if (!isObject(catalog)) { report.fail('notObject', null, '목록 맨 바깥은 { } 묶음이어야 해요.'); return result(); }
  const read = new Reader(report);
  const version = read.get(catalog, 'catalogVersion', 'integer', null, {required: true});
  const entries = read.get(catalog, 'entries', 'array', null, {required: true});
  if (report.problems.length) return result();
  const parsed = [];
  for (const [index, entry] of entries.entries()) {
    const where = `entries ${index + 1}번째 항목${typeof entry?.title === 'string' ? ` "${entry.title}"` : ''}`;
    if (!isObject(entry)) { report.fail('entry', where, '이 칸은 { } 묶음이어야 해요.'); continue; }
    const item = {
      where,
      id: read.get(entry, 'id', 'uuid', where, {required: true}),
      collection: read.get(entry, 'collection', 'object', where, {required: true}),
      title: read.get(entry, 'title', 'string', where, {required: true}),
      scoreSchemaVersion: read.get(entry, 'scoreSchemaVersion', 'integer', where, {required: true}),
      url: read.get(entry, 'url', 'string', where, {required: true}),
      sha256: read.get(entry, 'sha256', 'string', where, {required: true}),
      kind: read.get(entry, 'kind', 'string', where),
      sourceEntryIDs: read.get(entry, 'sourceEntryIDs', 'array', where),
      variants: Array.isArray(entry.variants) ? entry.variants : []
    };
    read.get(entry, 'needsReview', 'bool', where);
    if (item.collection) {
      item.repertoire = read.get(item.collection, 'repertoire', 'string', where, {required: true});
      item.version = read.get(item.collection, 'version', 'string', where, {required: true});
    }
    for (const [i, id] of (item.sourceEntryIDs ?? []).entries()) {
      if (typeof id !== 'string' || !UUID_PATTERN.test(id)) report.fail('uuid', where, `sourceEntryIDs ${i + 1}번째 값이 ID 모양이 아니에요.`);
    }
    parsed.push(item);
  }
  if (report.problems.length) return result();
  if (![1, 2].includes(version)) {
    report.fail('catalogVersion', null, `catalogVersion ${version}은 이 앱이 모르는 목록 형식이에요(1~2). 앱 업데이트가 필요하다고 보여요.`);
    return result();
  }
  if (parsed.length > 2000) report.fail('catalogEntries', null, `항목은 2000개 이하여야 해요(지금 ${parsed.length}개).`);
  const ids = new Set();
  for (const item of parsed) {
    if (ids.has(item.id.toUpperCase())) report.fail('catalogDuplicateID', item.where, '항목 id가 앞의 다른 항목과 같아요.');
    ids.add(item.id.toUpperCase());
    if (version === 1 && item.kind === 'source') report.fail('catalogSourceInV1', item.where, 'catalogVersion 1에는 원본(kind "source") 항목을 둘 수 없어요. catalogVersion 2를 쓰세요.');
    if (graphemeCount(item.repertoire) > 120 || graphemeCount(item.version) > 120) report.fail('catalogText', item.where, 'collection의 repertoire·version은 120자 이하여야 해요.');
    if (!LOWER_HEX_64.test(item.sha256)) report.fail('catalogSHA256', item.where, 'sha256은 소문자 16진수 64자여야 해요.');
    if (item.sourceEntryIDs && (item.sourceEntryIDs.length > 32 || new Set(item.sourceEntryIDs.map(id => id.toUpperCase())).size !== item.sourceEntryIDs.length)) {
      report.fail('catalogSourceIDs', item.where, 'sourceEntryIDs는 겹치지 않는 32개 이하여야 해요.');
    }
    if (isBlank(item.title) || graphemeCount(item.title) > 120 || isBlank(item.repertoire) || isBlank(item.version)) {
      report.fail('catalogText', item.where, 'title(1~120자), collection의 repertoire·version은 비어 있으면 안 돼요.');
    }
    if (!(item.scoreSchemaVersion > 0)) report.fail('catalogSchemaVersion', item.where, 'scoreSchemaVersion은 1 이상이어야 해요.');
    if (![undefined, 'score', 'source'].includes(item.kind)) report.fail('enum', item.where, '‘kind’ 칸은 "score" 또는 "source"여야 해요.');
    if (!httpsURL(item.url)) report.fail('catalogURL', item.where, `url은 https:// 주소여야 하고 아이디·비밀번호를 넣을 수 없어요(지금 ${item.url}).`);
  }
  if (report.problems.length) return result();
  // 받기 전에 고르기(앱 Entry.selected): 쓸 수 있는 판 중 requires가 가장 많은 것, 같으면 앞의 것. 모양이 틀린 판은 그 판만 무시.
  const choices = parsed.map(item => {
    let chosen = {url: item.url, sha256: item.sha256, scoreSchemaVersion: item.scoreSchemaVersion};
    if (item.kind !== 'source') {
      let best = null;
      for (const [i, variant] of item.variants.slice(0, 8).entries()) {
        const requires = Array.isArray(variant?.requires) && variant.requires.every(v => typeof v === 'string') ? variant.requires.map(v => v.trim()) : null;
        const shapeOK = requires && requires.length >= 1 && requires.length <= 16 && new Set(requires).size === requires.length
          && requires.every(id => id !== '' && [...id].length <= 80) && typeof variant.url === 'string' && httpsURL(variant.url)
          && typeof variant.sha256 === 'string' && LOWER_HEX_64.test(variant.sha256) && Number.isInteger(variant.scoreSchemaVersion) && variant.scoreSchemaVersion > 0;
        if (!shapeOK) { report.warn('variantIgnored', item.where, `variants ${i + 1}번째 판은 모양이 틀려 앱이 무시해요.`); continue; }
        const usable = requires.every(id => knownFeatures.includes(id)) && variant.scoreSchemaVersion >= 1 && variant.scoreSchemaVersion <= 4;
        if (usable && requires.length > (best?.requires.length ?? 0)) best = {...variant, requires};
      }
      if (best) chosen = {url: best.url, sha256: best.sha256, scoreSchemaVersion: best.scoreSchemaVersion};
    }
    const compatible = item.kind === 'source' ? chosen.scoreSchemaVersion === 1 : chosen.scoreSchemaVersion >= 1 && chosen.scoreSchemaVersion <= 4;
    if (!compatible) report.warn('entryNeedsUpdate', item.where, '이 항목은 앱이 아직 받을 수 없어 「앱 업데이트 필요」로 보여요.');
    return {id: item.id.toUpperCase(), kind: item.kind ?? 'score', compatible, selected: chosen};
  });
  return result({catalogVersion: version, entries: choices});
}

// ---------------------------------------------------------------- 파일 판정·출력
/** 파일 하나를 판정한다. 목록(catalogVersion 칸이 있음)과 악보를 내용으로 구분한다. */
export async function checkFile(path) {
  const text = (await readFile(path)).toString('utf8');
  let kind = 'score';
  try { const value = parseJSON(text); if (isObject(value) && value.catalogVersion !== undefined && value.tracks === undefined) kind = 'catalog'; } catch {}
  return {kind, ...(kind === 'catalog' ? checkCatalogText(text) : await checkScoreText(text))};
}

export function describe(path, result, {warnings = true} = {}) {
  const lines = [];
  const line = item => `${item.where ? `${item.where}: ` : ''}${item.message} [${item.code}]`;
  if (result.accepted) {
    let summary = '';
    if (result.kind === 'catalog') summary = `목록 ${result.catalogVersion}, 항목 ${result.entries.length}개`;
    else if (result.score) {
      const notes = result.score.tracks.reduce((sum, t) => sum + t.notes.length, 0);
      summary = `형식 ${result.score.effectiveFormatVersion}, ${result.score.barCount}마디, ${result.totalBeats}박, ${Math.round(result.duration * 1000) / 1000}초, 파트 ${result.score.tracks.length}개, 음표 ${notes}개`;
    }
    lines.push(`[통과] ${path} — ${summary}`);
  } else {
    lines.push(`[거절] ${path} — 앱이 받지 않아요. 이유 ${result.problems.length}개:`);
    for (const problem of result.problems) lines.push(`  - ${line(problem)}`);
  }
  if (warnings) for (const warning of result.warnings) lines.push(`  ! ${line(warning)}`);
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const files = args.filter(arg => !arg.startsWith('--'));
  if (!files.length) {
    console.error('사용법: node tools/validate.mjs [--json] <악보.json|catalog.json> …');
    process.exit(2);
  }
  let rejected = 0;
  const all = [];
  for (const file of files) {
    let result;
    try { result = await checkFile(file); } catch (error) {
      result = {kind: 'unknown', accepted: false, problems: [{code: 'read', where: null, message: `파일을 읽을 수 없어요(${error.message})`}], warnings: []};
    }
    if (!result.accepted) rejected++;
    if (json) all.push({file, kind: result.kind, accepted: result.accepted, problems: result.problems, warnings: result.warnings});
    else console.log(describe(file, result));
  }
  if (json) console.log(JSON.stringify(all, null, 2));
  else console.log(`\n${files.length}개 중 통과 ${files.length - rejected}개, 거절 ${rejected}개`);
  process.exit(rejected ? 1 : 0);
}
