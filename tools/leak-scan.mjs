import {realpathSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {join, resolve, relative, extname} from 'node:path';
import {pathToFileURL} from 'node:url';

// 이 묶음 폴더 전체를 글자로 훑어, 공개하면 안 되는 모양이 섞였는지 찾는다(공개 전 점검용 그물).
// 사람의 확인을 대신하지 않는다: 이미지 안의 글자·이름 철자가 다른 커뮤니티 이름은 못 잡는다.
// 특정 이름은 이 파일에 적지 않는다(공개되므로). LEAK_WORDS 환경변수로 따로 준다.
// 이 파일 자신과 검사 대상이 아닌 폴더(node_modules)는 건너뛴다.
export const PATTERNS = [
  ['계정 id 모양(32자리 16진수)', /(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/i],
  ['실제 workers.dev 주소(<자리표시>가 아닌 것)', /[A-Za-z0-9-]+\.workers\.dev/],
  ['pages.dev 실제 주소', /[A-Za-z0-9-]+\.pages\.dev/],
  ['비공개 폴더', /catalog\/private|[\\/]private[\\/]/],
  ['앱 저장소 내부 문서 경로', /docs\/(decisions|score-|manual\/|implementation\/|release\/|research\/)|TASKS\.md|AGENTS\.md/],
  ['개인 경로', /\/Users\/|\/home\/[a-z]/],
  ['이메일 주소', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['푸시 알림 설정', /APNS|apns-|PRIVATE KEY/],
  ['비밀값 같은 긴 문자열(64자 16진수)', /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/i]
];

const TEXT_EXTENSIONS = new Set(['.md', '.mjs', '.js', '.json', '.jsonc', '.txt', '.yml', '.yaml', '.html', '.gitignore', '']);

async function* walk(directory) {
  for (const item of await readdir(directory, {withFileTypes: true})) {
    if (item.name === 'node_modules' || item.name === '.git' || item.name === 'output') continue;
    const path = join(directory, item.name);
    if (item.isDirectory()) yield* walk(path);
    else yield path;
  }
}

// 지문(64자 16진수)은 목록·검사 도구 시험에서 정상으로 나온다. 예제 악보 파일의 id는 UUID라 걸리지 않는다.
export async function scan(directory, {ignore = ['.gitignore', 'PUBLISH-CHECKLIST.md'], extra = []} = {}) {
  directory = resolve(directory);
  const findings = [], skipped = [];
  for await (const path of walk(directory)) {
    const name = relative(directory, path);
    if (name === 'tools/leak-scan.mjs' || ignore.includes(name)) continue;
    if (!TEXT_EXTENSIONS.has(extname(path).toLowerCase())) { skipped.push(name); continue; }
    const text = await readFile(path, 'utf8');
    for (const [label, pattern] of [...PATTERNS, ...extra]) {
      // 한 글자만 반복한 값(aaaa…·0000…)은 시험·예시용 자리표시라 건너뛴다(스펙 적합성 묶음의 가짜 지문).
      const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
      const match = [...text.matchAll(global)].find(found => !/^(.)\1*$/iu.test(found[0]));
      if (match) findings.push({file: name, label, sample: match[0].slice(0, 40)});
    }
  }
  return {findings, skipped};
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  // 사람 이름·커뮤니티 이름처럼 이 파일에 적을 수 없는 낱말은 환경변수로 준다: LEAK_WORDS='이름1|이름2' node tools/leak-scan.mjs .
  const words = process.env.LEAK_WORDS;
  const result = await scan(process.argv[2] ?? '.', {extra: words ? [['지정한 낱말', new RegExp(words, 'iu')]] : []});
  for (const item of result.findings) console.log(`발견: ${item.file} — ${item.label} (${item.sample})`);
  console.log(`글자 파일 검사 끝: 발견 ${result.findings.length}건. 글자가 아닌 파일(${result.skipped.length}개: ${result.skipped.join(', ') || '없음'})은 사람이 눈으로 확인하세요.`);
  process.exit(result.findings.length ? 1 : 0);
}
