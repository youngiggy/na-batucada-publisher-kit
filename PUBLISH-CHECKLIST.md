# 공개 전 점검 기록 (PUBLISH-CHECKLIST)

이 묶음(`catalog/kit/`)을 새 공개 저장소로 내놓기 직전의 점검 기록입니다. 공개(저장소 만들기·푸시)는 아직 하지 않았습니다. 이 파일을 공개 저장소에 함께 둘지는 공개하는 사람이 정합니다.

## 확인한 것 (2026-11-21)

- **자기 완결**: `catalog/kit/`만 다른 폴더로 복사해 `node --test tools/*.test.mjs locked-worker/src/*.test.mjs`(29개 통과), 예제 목록 만들기(`build`)·검사(`verify`)를 돌렸다. 앱 저장소의 다른 경로를 가리키는 `import`·경로가 없다(`../../`, `../src`, `../examples`, `../sample` 검색 결과 없음).
- **글자 파일 훑기**(이 점검 파일 자신은 패턴 이름을 적어야 해서 훑기에서 제외): `node tools/leak-scan.mjs .` — 발견 0건. 본 패턴: 32자리 16진수(계정 id 모양), 64자리 16진수, `workers.dev`·`pages.dev` 실제 주소, `private` 폴더, 앱 저장소 내부 문서 경로(`TASKS.md` 등), 개인 경로(`/Users/`), 이메일 모양, 알림 설정(`APNS`, `PRIVATE KEY`). 같은 시험이 `npm test`에도 들어 있다.
- **사람 이름·커뮤니티 이름·기존 서비스 이름**: 앱 저장소 문서에 나오는 개발자 이름, 알려진 커뮤니티 이름 3가지, 기존 Worker 서비스 이름 두 개 등을 `LEAK_WORDS` 환경변수로 줘서 같은 도구로 훑었다 — 발견 0건. (이름 자체는 공개될 이 파일에 적지 않는다.)
- **수동 `grep`**: `workers.dev`는 README·docs·`wrangler.jsonc` 주석에 `<서비스이름>.<계정이름>.workers.dev` 자리표시 형태로만 있다. `private`는 `Cache-Control: private, no-store` 문구, `package.json`의 `"private": true`, `.gitignore`의 `/private/`(비밀 폴더를 커밋하지 말라는 항목)뿐이다. `account`는 `account_id` 자리표시(`<YOUR_ACCOUNT_ID>`)와 설명뿐이다.
- **`wrangler.jsonc`**: 계정·서비스 이름은 자리표시(`<YOUR_ACCOUNT_ID>`, `<YOUR_SERVICE_NAME>`), KV·`vars`·알림 설정 없음, 속도 제한의 `namespace_id`는 `"3001"`/`"3002"`(비밀 아님, 계정 안에서 겹치면 바꾸라고 적음). 시험이 자리표시·`run_worker_first: true`·`preview_urls: false`를 확인한다.
- **비밀값**: 접근 번호·열쇠·번호 지문의 값은 어디에도 없다(이름과 설정 방법만). 시험에 쓰는 가짜 열쇠 문자열은 `test-…` 형태의 시험용이다.
- **원본과 계약 일치**: 앱 저장소의 `catalog/tools/kit-parity.test.mjs`가 (1) 같은 입력에서 원본 `build`와 kit `build`의 출력 폴더가 바이트까지 같은지, (2) 같은 요청에 원본 서버와 kit 서버의 상태·본문·캐시 머리글이 같은지 확인한다(통과). 일부러 다른 점: `/health`의 서비스 이름, 알림·기기·관리자 경로 없음.
- **예제**: 악보 3개(기본 예제 2, Rua em Festa)와 원본 PNG. 악보의 `reviewNote`에 CC0 표기가 있고, 그림에도 "Na Batucada · CC0"가 인쇄되어 있다. PNG에는 텍스트·EXIF 메타데이터 조각이 없고(IHDR·IDAT·IEND만), 그림 전체를 눈으로 보아 특정 커뮤니티 이름·로고가 없음을 확인했다. 앱 내장본과 다른 곳은 `reviewNote` 괄호 하나(`example/RIGHTS.md`).
- **빠진 것**: 알림(APNs)·기기 등록·관리자 API·KV, Swift 검증기, `deploy`·`notify`·실서버 검증 도구, `catalog/private/`(읽지 않았다), 샘플 커뮤니티 설정과 앱 아이콘 로고.

## 공개 전에 사람이 한 번 더 볼 것

1. ~~**라이선스 결정**~~ — 2026-11-27 정함: 코드·스키마·문서 MIT(`LICENSE`), `example/` CC0 1.0(`example/LICENSE`, 공식 전문 포함), 저작권자는 App Store 저작권 표기와 같은 이름(LICENSE 파일). README "라이선스" 절·`example/RIGHTS.md`·`package.json` 반영.
2. **공개 저장소 이름**: 2026-11-27 `na-batucada-publisher-kit`로 정함. README 맨 위 제목을 「(publisher kit)」로 맞췄다. 2026-11-28 `https://github.com/youngiggy/na-batucada-publisher-kit`로 **비공개** 생성(새 기록, 앱 저장소 기록 없음). 공개 전환은 사용자 확인 뒤. 이 묶음 안에는 저장소 주소를 적지 않았다.
3. **이 파일을 공개 저장소에 둘지**. 점검 기록이라 공개해도 해롭지 않게 썼지만, 필요 없으면 옮기지 않는다.
4. **`package.json`**: `"private": true`(npm 발행 방지)는 그대로 둔다. `engines`는 Node 20 이상이라고 적었지만 **Node 25.2.1로만 시험했다**(20·22 미확인). 공개 전에 20에서 `npm test`를 한 번 돌린다. (2026-11-27 코드 훑기: Node 20 이후에 생긴 API — `import.meta.dirname`, `fs.glob`, `Set` 집합 메서드, `Object.groupBy`, `Array.fromAsync` 등 — 는 쓰지 않는다. `Intl.Segmenter`는 Node 16부터. 이 맥에는 Node 20이 없어 실행 확인은 아직이다.) → **2026-11-28 확인**: 키트 저장소 GitHub Actions(`.github/workflows/test.yml`)에서 Node 20·22·24 모두 시험·leak-scan·예제 build/verify 통과.**2026-12-05**: 최소 Node를 24로 올리고 시험을 24·26으로 바꿈.
5. **`wrangler` 버전과 잠금 파일**: `wrangler 4.154.0`으로 고정했지만 `package-lock.json`은 만들지 않았다(`npm install`이 필요한 환경이 아니었다). 공개 저장소에서 `npm install`해 잠금 파일을 만들지 정한다.
6. **번호 잠금 배포 순서 실행 확인**: `docs/locked-worker.md`의 `wrangler deploy`·`secret put` 순서와 `ratelimits` 설정은 실제로 실행하지 못했다. 공개 전에 **새 Cloudflare 계정(또는 시험용 이름)** 에서 처음부터 끝까지 한 번 따라 해 보고(마지막 확인은 `check-live … --expect output --health --strict`, 2026-11-27 추가 옵션의 실제 인터넷 응답도 이때 처음 확인한다), 그 시험 서비스는 지운다. 이 일은 사용자 승인으로 한다. → **2026-11-28 실행 확인**: 실제 계정에서 시험 서비스(`nab-kit-selftest`)로 문서 순서를 처음부터 따라 함 — 비밀값 전 503, 뒤 `check-live --expect output --health --expect-service na-batucada-catalog-kit --strict` 통과, 틀린 번호 401. 속도 제한은 대략적(빠른 30번 중 19번째에 첫 429) → 문서·주석 문구를 고침. 시험 서비스는 지웠다(지운 뒤 404).
7. **공개 저장소 올리기 확인**: `docs/public-hosting.md`의 GitHub Pages 예(`.nojekyll`, 캐시로 인한 잠깐의 404 설명)를 실제 Pages에서 한 번 확인하고 `check-live`가 통과하는지 본다. 캐시 시간 설명("보통 몇 분")은 서비스 설정에 따라 다르다. → **2026-11-28 확인**: 예제를 새 공개 저장소 `na-batucada-example-scores`의 Pages에 올림. 계정 Pages에 개인 도메인이 붙어 `github.io` 주소는 301로 넘겨져, 문서대로 **최종 주소(개인 도메인)** 로 목록을 만들었다. 최종 주소로 `check-live --expect` 통과, `github.io` 주소로는 리디렉트라 실패를 정확히 알림. 빌드 후 30초 안에 열렸다.
8. **앱 화면 글자**: README·docs가 부르는 버튼 이름(「악보 다운로드」, 「커뮤니티 등록」, 「새 악보 확인」, 「파일로 내보내기」)이 그때의 앱·매뉴얼과 같은지 맞춘다. — 2026-11-27 확인: README·docs의 「」 화면 이름 10개(「악보 다운로드」「커뮤니티 등록」「등록 · 새로 확인」「새 악보 확인」「파일로 내보내기」「원본 악보」「앱 업데이트」「앱 업데이트 필요」「전사 초안 · 원본 대조 필요」「최근 업데이트」)가 모두 `Localizable.xcstrings`에 그대로 있고, 「우리 팀 악보 받기」는 매뉴얼 `04` 절 제목과 같다. 공개 직전에 한 번 더 본다.
9. **외부 연락처**: 문의·이슈 주소를 README에 적을지 정한다(지금은 없음. 개인 이메일을 넣지 않았다). → **2026-11-28 정함**: README "문의"에 이 저장소의 GitHub 이슈 주소(개인 이메일 없음).
10. **마지막으로 같은 훑기**: 복사한 새 저장소에서 `node tools/leak-scan.mjs .`를 다시 돌리고(이름 목록은 `LEAK_WORDS`로. 2026-11-27부터 `LICENSE`·`example/LICENSE`에는 저작권자 이름이 일부러 들어 있으니, 이름이 이 두 파일에서만 나오면 정상이다), 커밋 기록에 앱 저장소의 내용이 섞이지 않게 **새 기록으로 시작**한다(앱 저장소 기록을 가져가지 않는다).
11. **개인 정보가 든 파일이 `output/`이나 `my-team/`에 없는지**: 이 두 폴더는 `.gitignore` 대상이라 묶음 저장소에는 커밋되지 않는다.
12. **저작권 관문(2026-11-28 추가)**: `build`가 만들 때마다 저작권 안내와 권리 요약을 보이고, `release.json` 맨 위 `visibility`(`public`/`locked`)·`rightsAcknowledged: true`가 없으면 아무것도 쓰지 않고 멈추며, 공개(`public`)에서는 공개용 `license`가 없는 악보·원본이 있으면 멈추는지 공개 전에 예제로 한 번 본다(`node tools/build.mjs example/release.json https://연습용.example/ output`에서 안내·요약이 나오고, `example/release.json`의 `rightsAcknowledged`를 지우면 멈춘다). 예제 `release.json`의 `attribution.copyright`는 일부러 저작권자 이름이 아니라 "Na Batucada 창작 예제"로 두고 `note`가 `example/LICENSE`를 가리킨다(이름은 LICENSE 두 파일에만). 이 관문의 원본 `rights.mjs`는 앱 저장소의 목록 도구와 바이트까지 같아야 한다(앱 저장소 시험이 확인).
13. **스펙·적합성 묶음 사본(2026-11-28 추가)**: 공개 키트가 비공개 앱 저장소의 `docs/formats/SPEC.md`를 가리켜 바깥 개발자·AI가 규칙을 읽을 수 없었다. `spec/SPEC.md`(사본 안내를 붙이고 키트 밖 링크를 공개용 표현으로 바꿈)와 `spec/conformance/`(바이트 그대로)를 앱 저장소 `tools/kit-spec/sync.py`로 만들고, `make capabilities-check`가 정본과 같은지 본다. 키트 시험(`tools/validate.test.mjs`)은 이제 이 사본으로 적합성 묶음을 돌려 공개 저장소 CI에서도 검사기 판정을 확인한다. 적합성 묶음의 가짜 지문(`aaaa…`)은 한 글자 반복이라 누출 검사가 건너뛴다.
