import {realpathSync} from 'node:fs';
import {readdir, readFile, writeFile, access} from 'node:fs/promises';
import {resolve, join, extname, basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

// 폴더에 모아 둔 악보(.json)와 원본 사진을 읽어 설명 파일(release.json) 초안을 만든다.
//   node tools/init.mjs my-team
// 만들어진 release.json의 "repertoire"(곡 묶음)·"version"(판본)·팀 이름을 고치고, 어느 사진이 어느 악보의 원본인지
// "sourceEntryIDs"를 채우세요. 이미 release.json이 있으면 덮어쓰지 않고 멈춥니다.
// `곡.json`과 `곡-compat.json`이 함께 있으면 `곡.json` 항목에 "compatFile"로 묶습니다(docs/release-json.md "하위 호환판").
// 확인 전 악보(isReviewed가 true가 아님)에는 "reviewed": false 를 둡니다. 원본과 대조를 마치면 true로 바꾸세요(docs/release-json.md "확인 표시").
// 저작권(2026-11-28): 초안은 "visibility": "locked", "rightsAcknowledged": false와 빈 "attribution" 자리를 둡니다.
// 저작권 안내를 읽고 권리를 확인한 사람이 직접 true로 바꿔야 build가 목록을 만듭니다(JSON에는 주석을 둘 수 없어 설명은 실행 화면에 냅니다).
const SOURCE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'pdf', 'heic', 'heif', 'tif', 'tiff', 'webp'];

export async function init(folder) {
  const target = join(folder, 'release.json');
  try { await access(target); throw new Error(`${target} 이(가) 이미 있습니다. 덮어쓰지 않습니다`); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const names = (await readdir(folder)).filter(name => !name.startsWith('.')).sort();
  const scores = [], sources = [];
  for (const name of names) {
    const extension = extname(name).slice(1).toLowerCase();
    if (name === 'release.json') continue;
    if (/-compat\.json$/i.test(name) && names.includes(name.replace(/-compat\.json$/i, '.json'))) continue;
    if (extension === 'json') {
      let document;
      try { document = JSON.parse(await readFile(join(folder, name), 'utf8')); } catch { continue; }
      const score = document?.score ?? document;
      if (!Array.isArray(score?.tracks)) continue;
      scores.push({id: randomUUID(), title: String(score.title ?? basename(name, '.json')).slice(0, 120), file: name,
        attribution: {composer: '', arranger: '', source: '', license: ''}});
      // 새 기능판 `곡.json` 옆에 하위 호환판 `곡-compat.json`이 있으면 한 항목으로 묶는다(옛 앱은 하위 호환판을 받는다).
      const compatFile = name.replace(/\.json$/i, '-compat.json');
      let reviewed = score.isReviewed === true;
      if (names.includes(compatFile)) {
        scores.at(-1).compatFile = compatFile;
        try { const compat = JSON.parse(await readFile(join(folder, compatFile), 'utf8')); reviewed &&= (compat?.score ?? compat)?.isReviewed === true; }
        catch { reviewed = false; }
      }
      // 확인 전 악보(isReviewed가 true가 아님)에는 "reviewed": false 자리를 둔다. 원본과 대조를 마치면 true로 바꾼다(2026-11-29, #187).
      if (!reviewed) scores.at(-1).reviewed = false;
    } else if (SOURCE_EXTENSIONS.includes(extension)) {
      sources.push({id: randomUUID(), title: basename(name, extname(name)).slice(0, 120), file: name, attribution: {source: '', license: ''}});
    }
  }
  if (!scores.length && !sources.length) throw new Error('폴더에서 악보(.json)나 원본 사진을 찾지 못했습니다');
  const release = {
    visibility: 'locked',
    rightsAcknowledged: false,
    publisher: {name: '우리 팀 이름(60자 이하)'},
    collections: [{repertoire: '곡 묶음 이름', version: '판본 이름',
      attribution: {composer: '', arranger: '', source: '', copyright: '', license: '', url: '', note: ''},
      scores, ...(sources.length ? {sources} : {})}]
  };
  await writeFile(target, JSON.stringify(release, null, 2) + '\n', {flag: 'wx'});
  return {target, scores: scores.length, sources: sources.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  const folder = process.argv[2];
  if (!folder) { console.error('사용법: node tools/init.mjs <악보와 사진을 모아 둔 폴더>'); process.exit(2); }
  try {
    const result = await init(resolve(folder));
    console.log(`${result.target} 초안을 만들었습니다(악보 ${result.scores}개, 원본 ${result.sources}개).`);
    console.log('열어서 팀 이름·곡 묶음·판본을 고치고, 원본 사진이 있는 악보에는 "sourceEntryIDs": ["<원본 id>"]를 적으세요.');
    console.log('각 id는 그 악보·사진의 이름표입니다. 한번 올린 뒤에는 바꾸지 마세요(바꾸면 새 악보로 보입니다).');
    console.log('"reviewed": false 가 붙은 악보는 팀원 폰에 「전사 초안 · 원본 대조 필요」가 붙습니다. 원본과 대조를 마치면 true로 바꾸세요.');
    console.log('');
    console.log('저작권: 초안은 "visibility": "locked"(번호로 잠근 저장소), "rightsAcknowledged": false 입니다. 이대로는 build가 멈춥니다.');
    console.log('  1. node tools/build.mjs 를 한 번 돌리면 나오는 저작권 안내(README "저작권 안내")를 읽습니다.');
    console.log('  2. 올릴 모든 악보·사진을 나눠 줄 권리가 있으면 "rightsAcknowledged": true 로 바꿉니다.');
    console.log('  3. 누가 권리를 가졌는지 "attribution"의 빈칸을 채웁니다(묶음 칸은 기본값, 악보·사진 칸이 우선). 모르는 칸은 비워 둡니다.');
    console.log('     license 값: CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0, CC-BY-NC-4.0, permission-granted(권리자 허락, note에 근거), private-use, all-rights-reserved.');
    console.log('  4. 링크만으로 누구나 받는 공개 저장소("visibility": "public")는 모든 악보·사진의 license가 앞의 다섯 가지 공개용일 때만 만들어집니다.');
  } catch (error) {
    console.error(`오류: ${error.message}`);
    process.exit(1);
  }
}
