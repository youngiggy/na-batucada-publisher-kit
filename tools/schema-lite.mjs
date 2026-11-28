// 아주 작은 JSON Schema 검사기. 설치할 것이 없도록 이 묶음의 두 스키마(schema/*.json)가 쓰는 낱말만 지원한다.
// 모르는 낱말을 만나면 "통과"로 넘기지 않고 오류를 낸다(스키마가 바뀌었는데 검사가 조용히 느슨해지는 것을 막는다).
// 범용 검사기가 아니다. 음가 합·마디 길이 같은 음악적 의미는 검사하지 못한다(README "검사의 한계").

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IGNORED = new Set(['$schema', 'title', 'description', 'examples', '$defs']);
const SUPPORTED = new Set([...IGNORED, 'type', 'properties', 'required', 'items', 'minItems', 'maxItems',
  'minLength', 'maxLength', 'minimum', 'maximum', 'enum', 'const', 'format', 'pattern', 'uniqueItems',
  'contains', 'additionalProperties', 'allOf', 'if', 'then', 'not', '$ref']);

const kind = value => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
const typeMatches = (type, value) => type === 'integer' ? Number.isInteger(value)
  : type === 'number' ? typeof value === 'number' && Number.isFinite(value) : kind(value) === type;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'});
export const graphemeCount = text => { let count = 0; for (const _ of segmenter.segment(text)) count++; return count; };

export function validate(schema, value, {maxErrors = 20} = {}) {
  const errors = [];
  const resolve = ref => {
    if (!ref.startsWith('#/')) throw new Error(`지원하지 않는 $ref: ${ref}`);
    return ref.slice(2).split('/').reduce((node, key) => node?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], schema);
  };
  // 오류 목록에 쌓지 않고 통과 여부만 본다(if / contains / allOf 안쪽).
  const passes = (node, data) => check(node, data, '', null);

  function check(node, data, path, sink) {
    let ok = true;
    const fail = message => {
      ok = false;
      if (sink && sink.length < maxErrors) sink.push(`${path || '(최상위)'}: ${message}`);
    };
    for (const key of Object.keys(node)) {
      if (!SUPPORTED.has(key)) throw new Error(`지원하지 않는 스키마 낱말: ${key} (schema-lite.mjs를 갱신하세요)`);
    }
    if (node.$ref !== undefined) {
      if (!check(resolve(node.$ref), data, path, sink)) ok = false;
    }
    if (node.type !== undefined) {
      const types = Array.isArray(node.type) ? node.type : [node.type];
      if (!types.some(type => typeMatches(type, data))) { fail(`형식이 ${types.join('/')} 이어야 합니다`); return false; }
    }
    if (node.enum !== undefined && !node.enum.some(item => same(item, data))) fail(`허용된 값이 아닙니다 (${node.enum.join(', ')})`);
    if (node.const !== undefined && !same(node.const, data)) fail(`값이 ${JSON.stringify(node.const)} 이어야 합니다`);
    if (typeof data === 'string') {
      // 앱과 같이 글자(확장 문자소 묶음) 단위로 센다 — Swift String.count, Android SwiftCompat.characterCount(BreakIterator).
      // UTF-16(.length)이나 코드 포인트로 세면 가족 이모지 120자 제목처럼 앱이 받는 파일을 거절한다(2026-11-27).
      // JSON Schema 표준(코드 포인트)보다 느슨하지만, 이 검사기의 기준은 앱 판정이다.
      const length = graphemeCount(data);
      if (node.minLength !== undefined && length < node.minLength) fail(`글자 수가 ${node.minLength}자 이상이어야 합니다`);
      if (node.maxLength !== undefined && length > node.maxLength) fail(`글자 수가 ${node.maxLength}자 이하여야 합니다`);
      if (node.pattern !== undefined && !new RegExp(node.pattern, 'u').test(data)) fail(`형식(${node.pattern})에 맞지 않습니다`);
      if (node.format === 'uuid' && !UUID.test(data)) fail('UUID 형식이 아닙니다');
      if (node.format === 'uri') { try { new URL(data); } catch { fail('주소 형식이 아닙니다'); } }
      if (node.format !== undefined && !['uuid', 'uri'].includes(node.format)) throw new Error(`지원하지 않는 format: ${node.format}`);
    }
    if (typeof data === 'number') {
      if (node.minimum !== undefined && data < node.minimum) fail(`${node.minimum} 이상이어야 합니다`);
      if (node.maximum !== undefined && data > node.maximum) fail(`${node.maximum} 이하여야 합니다`);
    }
    if (Array.isArray(data)) {
      if (node.minItems !== undefined && data.length < node.minItems) fail(`항목이 ${node.minItems}개 이상이어야 합니다`);
      if (node.maxItems !== undefined && data.length > node.maxItems) fail(`항목이 ${node.maxItems}개 이하여야 합니다`);
      if (node.uniqueItems && new Set(data.map(item => JSON.stringify(item))).size !== data.length) fail('같은 항목이 겹쳐 있습니다');
      if (node.items !== undefined) data.forEach((item, index) => { if (!check(node.items, item, `${path}[${index}]`, sink)) ok = false; });
      if (node.contains !== undefined && !data.some(item => passes(node.contains, item))) fail('조건에 맞는 항목이 하나도 없습니다');
    }
    if (kind(data) === 'object') {
      for (const name of node.required ?? []) if (!Object.hasOwn(data, name)) fail(`"${name}" 칸이 없습니다`);
      for (const [name, child] of Object.entries(node.properties ?? {})) {
        if (Object.hasOwn(data, name) && !check(child, data[name], `${path}.${name}`, sink)) ok = false;
      }
      if (node.additionalProperties !== undefined) {
        for (const name of Object.keys(data)) {
          if (Object.hasOwn(node.properties ?? {}, name)) continue;
          if (node.additionalProperties === false) fail(`알 수 없는 칸 "${name}"`);
          else if (typeof node.additionalProperties === 'object' && !check(node.additionalProperties, data[name], `${path}.${name}`, sink)) ok = false;
        }
      }
    }
    for (const part of node.allOf ?? []) if (!check(part, data, path, sink)) ok = false;
    if (node.if !== undefined && passes(node.if, data) && node.then !== undefined && !check(node.then, data, path, sink)) ok = false;
    if (node.not !== undefined && passes(node.not, data)) fail('이 형식 버전에서 쓸 수 없는 칸이나 모양이 있습니다');
    return ok;
  }

  check(schema, value, '', errors);
  return errors;
}
