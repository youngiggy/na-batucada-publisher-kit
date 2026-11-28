// 번호로 잠근 악보 저장소용 최소 서버 (Cloudflare Workers + Static Assets).
//
// 하는 일
//   GET  /health        생존 확인(열쇠 불필요, 내용 없음)
//   POST /api/access    접근 번호 {"code":"1234"} → 맞으면 {"accessToken":"<열쇠>"} (열쇠 불필요, 속도 제한)
//   GET  /catalog.json, /scores/<지문>.json, /sources/<지문>.<확장자>, /publisher/mark.(png|jpg)
//                       열쇠(Authorization: Bearer)가 있어야 돌려줌. 파일은 output/ 폴더(build.mjs 결과)에서 읽는다.
// 하지 않는 일: 새 악보 알림, 기기 등록, 관리자 API(앱이 더는 쓰지 않는다).
//
// 비밀값(wrangler secret): CATALOG_ACCESS_TOKEN(열쇠, 32자 이상), CATALOG_ACCESS_CODE_SHA256(번호의 SHA-256 16진수).
// 속도 제한 바인딩: READ_RATE_LIMIT, ACCESS_RATE_LIMIT(없으면 번호 확인은 닫힌 채 503).
// 열쇠·번호·받은 번호는 로그에 남기지 않는다.
const encoder = new TextEncoder();
const MAX_BODY = 2048;
// 짧은 공용 번호를 열쇠로 바꿔 준다. 속도 제한만큼만 안전하다.
const ACCESS_CODE = /^[0-9]{4,12}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  }});
}

export async function digest(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
    .map(x => x.toString(16).padStart(2, '0')).join('');
}

// 둘 다 같은 길이의 SHA-256 16진수라서, 반복 횟수가 비밀값 길이에 따라 달라지지 않는다.
function sameDigest(expected, supplied) {
  if (expected.length !== supplied.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index++) difference |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
  return difference === 0;
}

async function authorized(request, secret) {
  if (typeof secret !== 'string' || secret.length < 32) return false;
  const header = request.headers.get('Authorization') ?? '';
  if (header.length > 512 || !header.startsWith('Bearer ')) return false;
  const [expected, supplied] = await Promise.all([digest(secret), digest(header.slice(7))]);
  return sameDigest(expected, supplied);
}

async function readBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw Object.assign(new Error('json_required'), {status: 415});
  }
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) {
    throw Object.assign(new Error('body_too_large'), {status: 413});
  }
  const reader = request.body?.getReader();
  if (!reader) return {};
  let bytes = 0, body = '';
  const decoder = new TextDecoder();
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    bytes += next.value.byteLength;
    if (bytes > MAX_BODY) {
      await reader.cancel();
      throw Object.assign(new Error('body_too_large'), {status: 413});
    }
    body += decoder.decode(next.value, {stream: true});
  }
  body += decoder.decode();
  try {
    const result = JSON.parse(body || '{}');
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch { throw Object.assign(new Error('invalid_json'), {status: 400}); }
}

// POST /api/access {"code":"<번호>"} -> {"accessToken": CATALOG_ACCESS_TOKEN}. 열쇠 없이 부르는 길이다(새로 설치한 앱의 첫 연결).
// 속도 제한을 먼저 쓴다(실패해도 한 번으로 센다). 닫힌 채로 실패한다: 제한기가 없으면 열지 않는다.
async function exchangeAccessCode(request, env) {
  if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);
  const expected = typeof env.CATALOG_ACCESS_CODE_SHA256 === 'string' ? env.CATALOG_ACCESS_CODE_SHA256.trim().toLowerCase() : '';
  if (!SHA256_HEX.test(expected) || !env.CATALOG_ACCESS_TOKEN || env.CATALOG_ACCESS_TOKEN.length < 32) {
    return json({error: 'access_code_not_configured'}, 503);
  }
  if (!env.ACCESS_RATE_LIMIT) return json({error: 'access_code_not_configured'}, 503);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!(await env.ACCESS_RATE_LIMIT.limit({key: await digest(ip)})).success) return json({error: 'rate_limited'}, 429);
  const body = await readBody(request);
  if (typeof body.code !== 'string' || !ACCESS_CODE.test(body.code)) return json({error: 'invalid_code'}, 400);
  if (!sameDigest(expected, await digest(body.code))) return json({error: 'invalid_code'}, 401);
  return json({accessToken: env.CATALOG_ACCESS_TOKEN});
}

export function createWorker() {
  return {async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === '/health') return json({service: 'na-batucada-catalog-kit', status: 'ok'});
      if (url.pathname === '/api/access') return await exchangeAccessCode(request, env);
      if (!env.CATALOG_ACCESS_TOKEN || env.CATALOG_ACCESS_TOKEN.length < 32) return json({error: 'access_not_configured'}, 503);
      if (!await authorized(request, env.CATALOG_ACCESS_TOKEN)) return json({error: 'unauthorized'}, 401);
      if (env.READ_RATE_LIMIT) {
        const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
        if (!(await env.READ_RATE_LIMIT.limit({key: await digest(ip)})).success) return json({error: 'rate_limited'}, 429);
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return json({error: 'method_not_allowed'}, 405);
      if (url.pathname !== '/catalog.json' && !/^\/scores\/[0-9a-f]{64}\.json$/.test(url.pathname) &&
          !/^\/sources\/[0-9a-f]{64}\.(jpg|jpeg|png|pdf|heic|heif|tif|tiff|webp)$/.test(url.pathname) &&
          !/^\/publisher\/mark\.(png|jpg)$/.test(url.pathname)) {
        return json({error: 'not_found'}, 404);
      }
      const result = await env.ASSETS.fetch(new Request(url, {method: request.method}));
      const headers = new Headers(result.headers);
      // 열쇠로 받은 응답이 공용 캐시에 남지 않게 한다.
      headers.set('Cache-Control', 'private, no-store');
      headers.set('Vary', 'Authorization');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Referrer-Policy', 'no-referrer');
      return new Response(result.body, {status: result.status, headers});
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 503;
      return json({error: status === 503 ? 'service_unavailable' : error.message}, status);
    }
  }};
}

export default createWorker();
