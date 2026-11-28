import {realpathSync} from 'node:fs';
import {randomBytes, createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

// 번호 잠금 저장소의 비밀값 두 개를 만드는 도우미. 값은 화면 대신 다음 명령으로 곧바로 넘기세요(기록에 남지 않게).
//   node tools/secrets.mjs key       | npx wrangler secret put CATALOG_ACCESS_TOKEN
//   node tools/secrets.mjs code-hash | npx wrangler secret put CATALOG_ACCESS_CODE_SHA256
// key: 서버가 번호를 맞게 말한 사람에게 내주는 "열쇠"(무작위 64자 16진수). 사람이 외울 필요가 없다.
// code-hash: 접근 번호(숫자 4~12자리)의 SHA-256. 번호 자체는 어디에도 저장하지 않는다.
export const ACCESS_CODE = /^[0-9]{4,12}$/;

export const makeKey = () => randomBytes(32).toString('hex');
export function hashCode(code) {
  if (!ACCESS_CODE.test(code)) throw new Error('접근 번호는 숫자 4~12자리여야 합니다(앱 입력 칸과 서버가 같은 규칙을 씁니다)');
  return createHash('sha256').update(code).digest('hex');
}

// 터미널에서는 입력이 화면에 보이지 않게 번호를 받는다. 파이프(stdin)로 들어오면 그대로 읽는다.
async function readCode() {
  if (!process.stdin.isTTY) {
    let text = '';
    for await (const chunk of process.stdin) text += chunk;
    return text.replace(/[\r\n]+$/, '');
  }
  process.stderr.write('접근 번호(숫자 4~12자리, 입력은 보이지 않습니다): ');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise(done => {
    let value = '';
    process.stdin.on('data', char => {
      if (char === '\u0003') { process.stderr.write('\n'); process.exit(130); }
      if (char === '\r' || char === '\n') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stderr.write('\n');
        done(value);
      } else if (char === '\u007f') value = value.slice(0, -1);
      else value += char;
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  const command = process.argv[2];
  try {
    if (command === 'key') process.stdout.write(makeKey());
    else if (command === 'code-hash') process.stdout.write(hashCode(await readCode()));
    else {
      console.error('사용법: node tools/secrets.mjs key | code-hash   (README "번호로 잠근 저장소" 참고)');
      process.exit(2);
    }
  } catch (error) {
    console.error(`오류: ${error.message}`);
    process.exit(1);
  }
}
