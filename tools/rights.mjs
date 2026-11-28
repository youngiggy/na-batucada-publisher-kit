// 저작권 안내와 권리 관문(2026-11-28). 목록 만들기(build.mjs)가 쓰고, 악보 검사(validate.mjs)는 attribution 읽기만 쓴다.
// Copyright notice and rights gate for the catalog builder (2026-11-28).
//
// - 악보 파일의 ext.attribution: 누가 권리를 가졌는지 적는 칸(무시 가능 등급). 모양이 틀린 칸은 읽는 쪽이 버리고 악보를 거절하지 않는다.
// - release.json의 attribution(묶음별·악보별·원본별): 게시자가 적는 기본값. 권리 요약과 관문 판정에만 쓰고 악보 바이트에 넣지 않는다.
// - 이 표기는 권리자를 밝힐 뿐 허락을 증명하지 않는다.

export const OPEN_LICENSES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'permission-granted'];
export const RESTRICTED_LICENSES = ['private-use', 'all-rights-reserved'];
export const ATTRIBUTION_FIELDS = ['composer', 'arranger', 'source', 'copyright', 'license', 'url', 'note'];

export const RIGHTS_NOTICE = [
  '━━━━ 저작권 안내 (Copyright notice) ━━━━',
  '목록을 만들어 올리기 전에 아래를 확인하세요. 확인했으면 release.json 맨 위에',
  '"visibility": "public" 또는 "locked" 와 "rightsAcknowledged": true 를 적습니다.',
  '1. 올릴 모든 악보와 원본 사진·PDF를 나눠 줄 권리가 있나요? 직접 만든 곡이거나 권리자(작곡·편곡한 사람, 출판사 등)의 허락을 받은 것만 올립니다.',
  '2. 남이 만든 곡·악보·악보 사진은 공개 저장소("visibility": "public")에 절대 올리지 마세요. 링크를 아는 누구나, 검색에 걸리면 누구나 받습니다.',
  '3. 공개한 파일은 지워도 완전히 되돌릴 수 없습니다. 이미 받은 사람의 기기, 복사본, 기록에 남습니다.',
  '4. 파일 지문(SHA-256)은 파일이 바뀌지 않았다는 것만 보여 줍니다. 만든 사람이나 허락을 증명하지 않습니다.',
  '5. 누가 권리를 가졌는지 적으세요: 악보 파일의 ext.attribution, 또는 release.json의 묶음·악보·원본별 "attribution"',
  '   (composer 작곡, arranger 편곡, source 출처, copyright 저작권 표기, license 라이선스, url, note 메모). 이 표기는 권리자를 밝힐 뿐 허락의 증거가 아닙니다.',
  '- "public": 링크만 알면 누구나 받습니다. 모든 악보·원본의 license가 공개용(' + OPEN_LICENSES.join(', ') + ')이어야 만듭니다.',
  '- "locked": 번호로 잠근 저장소. license가 없는 항목은 주의만 보입니다.',
  'English: Before building, confirm you have the right to distribute every score and source image.',
  'Never put other people\'s scores or photos in a public library; public files cannot be fully taken back.',
  'SHA-256 hashes prove integrity, not permission. Record rights holders in the score\'s ext.attribution or in',
  'release.json "attribution" defaults. Then set "visibility": "public" | "locked" and "rightsAcknowledged": true.',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
].join('\n');

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * attribution 묶음을 너그럽게 읽는다(악보 읽는 쪽 규칙). 모양이 틀린 칸만 버리고 이유를 problems에 남긴다.
 * 반환: {attribution: {칸: 앞뒤 공백을 뺀 글자} | undefined, problems: [글자]}
 */
// 앱(iOS ScoreAttribution.isWhiteSpace·Android 같은 이름)과 같은 Unicode White_Space 목록으로 앞뒤 공백을 뺀다(2026-11-28).
// JS trim()은 U+FEFF를 지우고 U+0085를 남겨 앱과 갈렸다.
const WHITE_SPACE = new Set([0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0x85, 0xA0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000]);
const isWhiteSpace = character => WHITE_SPACE.has(character.codePointAt(0));
export function trimWhiteSpace(text) {
  const characters = [...text];
  let start = 0, end = characters.length;
  while (start < end && isWhiteSpace(characters[start])) start++;
  while (end > start && isWhiteSpace(characters[end - 1])) end--;
  return characters.slice(start, end).join('');
}
// 앱의 링크 판정(ScoreCatalog.isHTTPS + 공백·제어 문자 없음)과 같게: https, 호스트 있음, 사용자 정보 없음.
function isAttributionLink(text) {
  if ([...text].some(character => isWhiteSpace(character) || /\p{Cc}/u.test(character))) return false;
  if (!/^https:\/\/[^/?#]/i.test(text)) return false;
  let url;
  try { url = new URL(text); } catch { return false; }
  return url.protocol === 'https:' && url.hostname !== '' && url.username === '' && url.password === '' && !/^https:\/\/[^/?#]*@/i.test(text);
}

export function readAttribution(value) {
  if (value === undefined || value === null) return {attribution: undefined, problems: []};
  if (!isObject(value)) return {attribution: undefined, problems: ['attribution은 { } 묶음이 아니라서 쓰지 않아요']};
  const attribution = {}, problems = [];
  for (const key of Object.keys(value)) {
    if (!ATTRIBUTION_FIELDS.includes(key)) { problems.push(`attribution.${key}: 모르는 칸이라 쓰지 않아요`); continue; }
    const raw = value[key];
    const text = typeof raw === 'string' ? trimWhiteSpace(raw) : '';
    const limit = key === 'url' ? 500 : 200;
    if (typeof raw !== 'string' || text.length === 0 || [...text].length > limit) {
      problems.push(`attribution.${key}: 1~${limit}자 글자가 아니라서 쓰지 않아요`);
      continue;
    }
    if (key === 'license' && !OPEN_LICENSES.includes(text) && !RESTRICTED_LICENSES.includes(text)) {
      problems.push(`attribution.license: 모르는 값 "${text}"이라 쓰지 않아요(라이선스를 모르는 것으로 봐요)`);
      continue;
    }
    if (key === 'url') {
      if (!isAttributionLink(text)) { problems.push('attribution.url: https:// 주소가 아니라서 쓰지 않아요'); continue; }
    }
    attribution[key] = text;
  }
  return {attribution: Object.keys(attribution).length ? attribution : undefined, problems};
}

/**
 * release.json의 attribution은 게시자가 직접 적는 설정이라 엄격하게 본다. 틀리면 멈춘다.
 * 빈 글자("")는 아직 채우지 않은 자리(init.mjs 초안)로 보고 없는 칸처럼 다룬다.
 */
export function releaseAttribution(value, where) {
  if (value === undefined) return undefined;
  const filled = isObject(value) ? Object.fromEntries(Object.entries(value).filter(([, text]) => !(typeof text === 'string' && trimWhiteSpace(text) === ''))) : value;
  const {attribution, problems} = readAttribution(filled === null ? {} : filled);
  if (!isObject(value) || problems.length) {
    throw new Error(`release.json attribution of ${where} is invalid: ${problems.join('; ') || 'must be an object'}`);
  }
  return attribution;
}

/** license 등급: 'open'(공개해도 됨) | 'restricted'(공개 불가) | 'unknown'(적지 않음) */
export function licenseClass(license) {
  if (OPEN_LICENSES.includes(license)) return 'open';
  if (RESTRICTED_LICENSES.includes(license)) return 'restricted';
  return 'unknown';
}

/** 관문 1: release.json 맨 위의 visibility·rightsAcknowledged. 없거나 틀리면 멈춘다(아무것도 쓰기 전, 안내는 build가 먼저 보인다). */
export function acknowledgeRights(descriptor) {
  const visibility = descriptor?.visibility;
  if (!['public', 'locked'].includes(visibility) || descriptor?.rightsAcknowledged !== true) {
    throw new Error('Rights not acknowledged: release.json needs "visibility": "public" | "locked" and "rightsAcknowledged": true after reading the copyright notice');
  }
  return visibility;
}

const cell = value => value ?? '-';

/**
 * 관문 2: 권리 요약 표를 보이고 공개 저장소의 라이선스를 검사한다.
 * items: [{title, kind: 'score' | 'source', attribution, problems}] — attribution은 이미 합친 실제 값.
 */
export function rightsGate(visibility, items, log) {
  log(`권리 요약 (Rights summary) — visibility: ${visibility}`);
  log('  종류 | 제목 | 라이선스 | 작곡 / 편곡 | 출처');
  for (const item of items) {
    const attribution = item.attribution ?? {};
    const people = [attribution.composer, attribution.arranger].map(cell).join(' / ');
    log(`  ${item.kind === 'source' ? '원본' : '악보'} | ${item.title} | ${attribution.license ?? '모름(unknown)'} | ${people} | ${cell(attribution.source)}`);
  }
  for (const item of items) {
    for (const problem of item.problems ?? []) log(`주의: "${item.title}" 악보 파일의 ext.${problem}`);
  }
  const blocked = items.filter(item => licenseClass(item.attribution?.license) !== 'open');
  if (visibility === 'public' && blocked.length) {
    for (const item of blocked) {
      log(`오류: "${item.title}" — license ${item.attribution?.license ?? '없음(unknown)'}. 공개 저장소에는 공개용 라이선스(${OPEN_LICENSES.join(', ')})가 있는 것만 올립니다.`);
    }
    throw new Error(`visibility "public" needs an open license for every score and source; restricted or unknown: ${blocked.map(item => item.title).join(', ')}`);
  }
  if (visibility === 'locked') {
    const missing = blocked.filter(item => !item.attribution?.license);
    if (missing.length) log(`주의: 권리 정보(license)가 없는 항목 ${missing.length}개: ${missing.map(item => item.title).join(', ')}. 누가 권리를 가졌는지 attribution에 적어 두세요.`);
  }
}
