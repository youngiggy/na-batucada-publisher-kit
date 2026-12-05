# Na Batucada 팀 악보 저장소 도구 묶음 (publisher kit)

> 게시자(publisher)는 팀원에게 악보 목록을 내는 팀입니다. 이 도구로 만든 목록(`catalog.json`)의 `publisher` 칸에 그 팀 이름·로고가 들어갑니다.

팀(커뮤니티)이 **자기 악보 저장소를 열 때 쓰는 도구**입니다. 저장소를 열면 팀원이 Na Batucada 앱의 「악보 다운로드」에서 **링크(와 접근 번호)만 넣고** 팀 악보를 받을 수 있습니다.

> English summary at the end of this file.

이 묶음은 앱의 개발 저장소와 상관없이 **이 폴더만으로** 동작합니다. 앱은 어느 팀의 주소도 미리 알지 못하고, 이 묶음에도 특정 팀의 악보·주소·번호가 들어 있지 않습니다.

## 저작권 안내 — 먼저 읽으세요

악보와 악보 사진에는 대부분 권리자(작곡·편곡한 사람, 출판사 등)가 있습니다. 이 도구는 **만들 때마다 저작권 안내를 먼저 보이고**, 아래를 확인했다는 표시가 `release.json`에 없으면 목록을 만들지 않습니다.

1. 올릴 **모든 악보와 원본 사진·PDF를 나눠 줄 권리**가 있어야 합니다. 직접 만들었거나 권리자의 허락을 받은 것만 올립니다.
2. **남이 만든 곡·악보·사진은 공개 저장소에 절대 올리지 마세요.** 링크를 아는 누구나, 검색에 걸리면 누구나 받습니다.
3. 공개한 파일은 **지워도 완전히 되돌릴 수 없습니다**(받은 사람의 기기·복사본·기록).
4. 파일 지문(SHA-256)은 파일이 바뀌지 않았다는 것만 보여 줍니다. **만든 사람이나 허락을 증명하지 않습니다.**
5. 누가 권리를 가졌는지 적어 두세요: 악보 파일의 `ext.attribution`, 또는 `release.json`의 묶음·악보·원본별 `"attribution"`. 이 표기도 허락의 증거는 아닙니다.

확인했으면 `release.json` 맨 위에 이렇게 적습니다.

```json
{"visibility": "locked", "rightsAcknowledged": true, "collections": [ … ]}
```

- `"visibility"`: `"public"`(링크만 알면 누구나) 또는 `"locked"`(번호로 잠금). `"public"`이면 모든 악보·원본에 공개용 `license`(`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `permission-granted`)가 있어야 만들어집니다. `"locked"`는 `license`가 없으면 주의만 보입니다.
- 만들 때마다 「권리 요약」 표(제목·라이선스·작곡 / 편곡·출처)가 나옵니다. 칸 설명은 [docs/release-json.md](docs/release-json.md)의 "권리 확인"·"권리 표기".

## 무엇이 들어 있나요

| 위치 | 하는 일 |
| --- | --- |
| `tools/build.mjs` | 악보 파일들로 **목록(`catalog.json`)** 과 올릴 폴더(`output/`)를 만듭니다. 파일마다 지문(SHA-256)을 계산해 목록에 넣습니다 |
| `tools/init.mjs` | 폴더에 모아 둔 악보·사진으로 설명 파일(`release.json`) **초안**을 만듭니다(권리 확인 전 상태로) |
| `tools/rights.mjs` | 저작권 안내 글과 권리 검사(`build`가 씁니다) |
| `tools/verify.mjs` | 만든 `output/`을 올리기 전에 검사합니다(형식·지문·크기·주소 모양·원본 연결). `build`가 끝나고 자동으로도 돕니다 |
| `tools/validate.mjs` | 악보 파일·목록을 **앱이 가져올 때와 같은 규칙**으로 검사하고, 틀린 곳을 「파트·마디: 이유 [규칙 코드]」로 알려 줍니다 |
| `tools/check-live.mjs` | **올린 뒤** 인터넷 주소를 앱처럼 확인합니다(리디렉트·지문·번호 잠금, 선택: 배포 폴더와 바이트 비교·`/health`·엄격 모드) |
| `tools/secrets.mjs` | 번호 잠금용 비밀값(열쇠, 번호의 지문)을 만듭니다 |
| `locked-worker/` | **번호로 잠근 저장소**용 작은 서버 프로그램(Cloudflare Workers)과 설정 틀 |
| `schema/` | 악보와 목록의 JSON Schema (`score.schema.json`, `catalog.schema.json`) |
| `example/` | 연습용 CC0 예제 악보·원본 그림과 설명 파일 예. 권리 표기는 `example/RIGHTS.md` |
| `docs/` | 공개 저장소 올리기, 번호 잠금 저장소 만들기, 설명 파일 칸 설명 |
| `PUBLISH-CHECKLIST.md` | 이 묶음을 공개 저장소로 내놓기 전 점검 기록 |

## 두 방식 중 고르기

| | 공개 저장소 (링크만) | 번호로 잠근 저장소 (링크 + 접근 번호) |
| --- | --- | --- |
| 누가 받나 | **링크를 아는 누구나** | 번호를 아는 사람 |
| 올릴 곳 | HTTPS 정적 호스팅 아무 곳(GitHub Pages, Cloudflare Pages, Netlify …) | Cloudflare Workers (`locked-worker/`) |
| 계정 | 호스팅 계정 | Cloudflare 계정(무료로 시작 가능) |
| 어려움 | 낮음 | 중간(비밀값·설정 필요) |
| 어울리는 악보 | 직접 만든 곡, 공개해도 되는 연습곡 | 팀 안에서만 쓸 악보 |

- 번호 확인은 서버가 해야 해서 **파일만 올리는 호스팅으로는 번호 잠금을 만들 수 없습니다.**
- ⚠️ **남의 악보(다른 사람이 만든 곡·악보 사진)를 공개 저장소에 올리지 마세요.** 링크를 아는 누구나, 검색에 걸리면 누구나 받습니다. 한 번 공개된 파일은 지워도 되돌릴 수 없는 경우가 많습니다(복사·기록). 권리가 확실하지 않은 악보는 번호 잠금으로도 올리기 전에 권리부터 확인하세요. 파일 지문(SHA-256)은 파일이 바뀌지 않았다는 것만 보여 주고, 만든 사람이나 허락을 증명하지 않습니다.
- ⚠️ 4자리 번호는 1만 가지뿐이라 오래 쓰면 맞혀질 수 있습니다. 오래 쓸 저장소는 더 긴 번호(앱은 12자리까지)를 쓰세요.

## 준비물

- **Node.js 24 이상**(`node --version`으로 확인). 개발 경험이 없어도 이 묶음의 명령은 복사해서 쓸 수 있습니다.
- 앱의 공유 아이콘 → 「파일로 내보내기」로 만든 **악보 파일(`.json`)** 들. 앱에서 확인·수정을 마친 악보를 쓰세요.
- (원하면) 원본 악보 **사진·PDF**. 팀원 폰에서 「원본 악보」로 보입니다.
- 번호 잠금일 때만: Cloudflare 계정, `npm install`(이 폴더에서 한 번).
- 이 묶음은 `npm install` 없이도 목록 만들기·검사까지 됩니다(설치할 패키지가 없습니다). `npm install`은 번호 잠금의 `wrangler`(Cloudflare 도구)를 쓸 때만 필요합니다.

## 빠른 시작 — 연습용 예제로 한 번 해 보기

```sh
# 이 폴더(kit)에서
node tools/build.mjs example/release.json https://연습용.example/ output
node tools/verify.mjs output
```

`output/` 안에 `catalog.json`, `scores/`, `sources/`가 생깁니다. (연습용 주소라서 실제로 올려도 앱이 받아지지 않습니다. 모양을 보는 용도입니다.)

먼저 저작권 안내가, 끝에 「권리 요약」 표가 나옵니다. 예제는 직접 만든 CC0 창작물이라 `example/release.json`에 `"visibility": "public"`, `"rightsAcknowledged": true`와 `CC0-1.0` 표기가 적혀 있습니다. 내 팀 악보로 할 때는 이 값을 베끼지 말고 직접 확인해서 적으세요.

## 내 팀 저장소 만들기 — 순서

1. **폴더 만들기**: 예를 들어 `my-team/` 폴더에 앱에서 내보낸 악보 `.json`들과 원본 사진을 넣습니다.
2. **설명 파일 초안**: `node tools/init.mjs my-team` → `my-team/release.json`이 생깁니다.
3. **설명 파일 고치기**: 팀 이름, 곡 묶음(`repertoire`), 판본(`version`), 어느 사진이 어느 악보의 원본인지(`sourceEntryIDs`)를 고칩니다. 칸 설명은 [docs/release-json.md](docs/release-json.md).
   - **권리 확인**: 위 "저작권 안내"를 읽고, 올릴 곳에 맞게 `"visibility"`(`"locked"` 또는 `"public"`)를 정하고, 권리가 확실하면 `"rightsAcknowledged": true`로 바꿉니다. `"attribution"`의 빈칸(작곡·편곡·출처·`license` 등)을 아는 만큼 채웁니다. 초안 그대로(`false`)면 다음 단계에서 멈춥니다.
4. **올릴 최종 주소를 정합니다.** 목록 안의 파일 주소는 이 주소로 적히므로, **실제로 올라갈 최종 주소와 같아야 합니다.** 주소는 `https://`로 시작하고 `/`로 끝나게 적습니다(예: `https://팀이름.github.io/scores/`).
5. **목록 만들기**: `node tools/build.mjs my-team/release.json https://최종주소/ output`
   - 오류가 나면 뜻풀이가 함께 나옵니다. 아래 "자주 막히는 곳" 참고.
   - 끝에 나오는 「권리 요약」 표에서 라이선스가 「모름」인 악보가 없는지 봅니다.
6. **올리기**
   - 공개 저장소: [docs/public-hosting.md](docs/public-hosting.md)
   - 번호로 잠근 저장소: [docs/locked-worker.md](docs/locked-worker.md)
7. **올린 뒤 확인**: `node tools/check-live.mjs https://최종주소/catalog.json` (잠근 저장소는 번호도: 아래)
8. **팀원에게 알리기**: 링크 `https://최종주소/catalog.json`을 알립니다. 번호는 링크와 **따로**, 팀원만 보는 곳에 알립니다. 팀원이 하는 일은 앱 사용 설명서의 「우리 팀 악보 받기」에 있습니다.
9. **내 폰으로 확인**: 「악보 다운로드」에서 「커뮤니티 등록」으로 링크(와 번호)를 넣어 목록이 보이고 악보가 받아지는지 봅니다.

잠근 저장소의 확인은 번호를 환경변수로 주면 명령 기록에 번호가 남지 않습니다.

```sh
CATALOG_ACCESS_CODE=내번호 node tools/check-live.mjs https://최종주소/catalog.json
```

### 올린 뒤 확인을 더 꼼꼼히 — `check-live` 선택 옵션

옵션 없이도 리디렉트·지문·번호 잠금을 봅니다. 아래 옵션은 필요할 때 더합니다(순서 상관없음).

| 옵션 | 하는 일 | 언제 |
| --- | --- | --- |
| `--expect output` | 실서버 `catalog.json`이 **방금 올린 폴더**(`output/`)의 `catalog.json`과 **바이트까지 같은지** 봅니다. 다르면 크기·처음 다른 위치와 함께 실서버에 없는 항목, 실서버에만 있는 항목, 칸이 다른 항목을 알려 주고 실패합니다 | 올린 것이 실제로 반영됐는지(예전 목록이 남지 않았는지) 확인할 때 |
| `--health` | 목록과 같은 출처의 **맨 앞** `/health`(예: `https://서버/health`)가 200인지 봅니다. 열쇠는 보내지 않습니다 | **번호 잠금 서버만.** 정적 호스팅(GitHub Pages 등)에는 `/health`가 없으니 쓰지 마세요 |
| `--expect-service 이름` | `/health` 응답의 서비스 이름까지 비교합니다(`--health`를 함께 켬). 이 묶음의 서버는 `na-batucada-catalog-kit`입니다 | 다른 서버에 잘못 올리지 않았는지 볼 때 |
| `--strict` | 잠긴 저장소가 **열쇠 없이 열리면**(목록, 첫 악보 파일, 첫 원본 파일 중 하나라도) `주의:` 한 줄이 아니라 **실패**(종료 코드 1)로 끝냅니다 | 자동 점검·배포 직후 확인 |

잠긴 저장소에서는 옵션과 상관없이 목록뿐 아니라 **첫 악보 파일과 첫 원본 파일도** 열쇠 없이 401인지 봅니다(목록과 다른 출처에 둔 파일은 앱도 열쇠를 보내지 않으므로 보지 않습니다). 번호와 열쇠는 어떤 경우에도 화면에 나오지 않습니다.

```sh
# 번호 잠금 서버에 올린 직후 한 번에
CATALOG_ACCESS_CODE=내번호 node tools/check-live.mjs https://최종주소/catalog.json --expect output --health --strict

# 공개 저장소(정적 호스팅)
node tools/check-live.mjs https://최종주소/catalog.json --expect output
```

## 일상 작업 — 악보 추가·교체

- **악보를 더할 때**: 앱에서 내보낸 파일을 `my-team/`에 넣고 `release.json`의 `scores`에 한 줄 더한 뒤(새 `id`는 `node -e "console.log(crypto.randomUUID())"`) 5·6번을 다시 합니다. **더하기 전에 그 곡을 나눠 줄 권리가 있는지 확인하고**, 필요하면 그 악보에 `"attribution"`을 적습니다. `"rightsAcknowledged": true`는 새로 더한 악보에도 해당하는 확인입니다.
- **악보를 고쳤을 때**: 같은 `id`로 파일만 바꿔 다시 만듭니다. 내용이 바뀌면 지문이 달라지고, 팀원은 「새 악보 확인」에서 **새 악보로 따로** 받습니다(이미 받은 악보와 연습 설정은 지워지지 않습니다).
- **원본 사진·PDF를 고쳤을 때**: **새 `id`(UUID)가 필요합니다.** 같은 `id`로 바이트가 달라지면 도구가 막습니다(앱이 이미 받은 원본과 구분하려는 규칙입니다). 이 검사는 `output/` 폴더에 이전 결과가 남아 있을 때 동작하니, 이전 `output/`을 지우지 말고 같은 폴더로 다시 만드세요.
- **올릴 때는 `output/` 전체를 함께** 올립니다. 목록(`catalog.json`)과 파일을 따로 바꿔 올리면 지문이 맞지 않습니다.
- **새 기능 악보를 옛 앱에도 내놓을 때**: 같은 곡을 옛 앱이 여는 판(`곡-compat.json`)으로 한 벌 더 두고 `release.json`의 그 악보에 `"compatFile": "곡-compat.json"`을 적습니다. 옛 앱은 이 하위 호환판을, 새 앱은 새 기능판을 받습니다. 규칙은 [docs/release-json.md](docs/release-json.md)의 "하위 호환판".
- 새 악보 알림은 가지 않습니다. 팀원에게는 단톡방에 한 줄 알려 주세요.
- 확인을 마친 악보만 `isReviewed: true`입니다. 아니면 팀원 폰에 「전사 초안 · 원본 대조 필요」 표시가 붙습니다(`build`가 권리 요약 다음에 그런 악보 이름을 알려 줍니다). 원본과 대조를 마쳤으면 `release.json`의 그 악보에 `"reviewed": true`를 적고 다시 만드세요. 규칙은 [docs/release-json.md](docs/release-json.md)의 "확인 표시".

## 이 묶음이 하는 검사와 하지 않는 검사

하는 검사(Node만으로): 악보와 목록의 구조(`schema/`), 파일 지문(SHA-256, 새 기능판 `variants` 포함), 크기 한계(목록 1 MiB, 파일 20 MiB, 로고 512 KiB, 항목 2,000개), 주소 모양(https, 아이디·물음표·# 없음), 원본 연결, 내 기기 정보가 악보에 섞이지 않았는지.

**음악적 의미 검사** — `tools/validate.mjs`: 앱이 악보 파일을 가져올 때와 같은 규칙으로 봅니다. 형식 버전과 기능 선언, 박자표·구간, 곡 길이, 음표 위치·중복·세기, 롤 길이, 기보(음가 합·붙임줄·잇단음표·빔, 기보와 음표 위치가 맞는지)까지 검사합니다.

```sh
node tools/validate.mjs my-team/*.json            # 악보 파일들
node tools/validate.mjs output/catalog.json       # 만든 목록
node tools/validate.mjs --json my-team/곡.json    # 기계가 읽는 결과
```

- `[통과]`면 앱이 받는 파일, `[거절]`이면 받지 않는 파일입니다(종료 코드 1). 거절 이유는 「Caixa 파트 2마디(3번째 음표, beat 5): … [beatRange]」처럼 나오므로 그대로 고치거나 AI에게 붙여 주면 됩니다.
- `!`로 시작하는 줄은 경고입니다(앱이 받지만 확인할 것). 예: 앱이 모르는 칸 이름(오타면 강세·약타가 빠집니다), 두 앱 중 한쪽이 거절할 수 있는 선언.
- 보지 않는 것: 인쇄 반복(`printedRepeats`)의 펼친 재생·방문 연결이 인쇄 정본과 같은지, 앱이 기기 안에서 쓰는 칸(`collection`·`download` 등)의 세부. 이 둘은 경고로만 알립니다. 올린 뒤 내 폰에서 한두 곡을 받아 보는 확인은 여전히 하세요.
- 규칙 전체와 규칙 코드는 이 묶음의 악보 파일 스펙 [spec/SPEC.md](spec/SPEC.md)에 있습니다.

## 악보 파일 스펙과 샘플 (직접 만드는 개발자·AI용)

앱 밖에서 악보 파일을 만들거나 읽는 프로그램을 짜거나, AI에게 악보를 만들게 할 때 쓰는 자료입니다.

- [spec/SPEC.md](spec/SPEC.md)(영어 번역 [spec/SPEC.en.md](spec/SPEC.en.md), 규범은 한국어판): 형식 버전 1~4와 목록 버전 1~2의 규범(MUST/SHOULD), 칸 사전, 박·초 계산, 거절 규칙과 규칙 코드, 호환(`ext`·`variants`). AI 에이전트에게 줄 때는 11장을 보세요.
- [spec/conformance/](spec/conformance/README.md): 형식 버전마다 **앱이 받는 파일**과 **거절하는 파일**, 그리고 앱 코드가 계산한 해석 결과(`expected.json`: 마디·음표의 박과 초, 대체 재생 결과). 내 구현이 이 결과와 같으면 앱과 같게 읽는 것입니다. 이 묶음의 검사기도 시험(`node --test`)에서 이 샘플로 판정을 확인합니다.
- 두 사본은 앱 저장소의 정본과 같게 유지합니다. 고칠 곳은 이슈로 알려 주세요.

주법별 소리는 형식 2 이상에서 음표의 `expression.ext.technique`에 `{"id": "rimshot"}`처럼 적습니다. 헤피키·카이샤는 `rimshot`, 마르카상·푼두는 `muted`, 팀바우는 `slap`을 씁니다. 맨 위 `ext.features`에 `technique-sounds-v1` 항목을 추가하세요. 쓸 수 없는 주법을 요청하면 검사기가 대체값을 경고로 알려 줍니다. 지원 앱이 배포된 뒤 목록에 올리세요. [스펙 8.3.1](spec/SPEC.md#831-주법별-소리-expressionexttechnique-technique-sounds-v1)

최근 바뀐 악보에 점을 보여 주는 `updatedAt`은 `release.json`의 악보에 직접 적습니다(선택, 없어도 앱은 잘 동작합니다). 이미 배포한 악보 파일의 지문을 그대로 두고 옮겨 올 때는 `"scoreBytes": "verbatim"`을 씁니다. 둘 다 [docs/release-json.md](docs/release-json.md).

## 자주 막히는 곳

| 증상 | 원인과 해결 |
| --- | --- |
| `오류: … baseURL must be a plain HTTPS URL` | 주소가 `https://`가 아니거나 `아이디:비밀번호@`, `?…`, `#…`이 붙었습니다 |
| `… does not match score.schema.json …` | 악보 파일이 앱 형식이 아닙니다. 앱의 「파일로 내보내기」로 다시 내보낸 파일인지 확인하세요 |
| `… new UUID …` | 원본 사진을 고쳤는데 `id`가 그대로입니다. 새 UUID를 쓰세요 |
| `… unique stable UUID, title, and local file` | `release.json`의 모든 악보·원본에 서로 다른 `id`, 제목, `file`이 있어야 합니다 |
| `… scoreBytes "verbatim": … ` | 받은 파일을 그대로 올리는 옵션인데 그 파일을 고쳐야 올릴 수 있습니다(겉봉, 기기 전용 칸, `isProtected: true`, BOM, UTF-8·JSON 아님). 메시지에 파일 이름이 나옵니다. 앱에서 다시 내보내거나 옵션을 빼세요 |
| `… reviewed …` | `reviewed`는 악보에만, `true`·`false`만(따옴표 없이) 씁니다. `scoreBytes "verbatim"`이면 `"reviewed": true`인 악보 파일이 이미 `isReviewed: true`여야 합니다 |
| `… updatedAt …` | `2026-11-27` 또는 `2026-11-27T09:30:00Z`·`2026-11-27T18:30:00+09:00` 모양만 됩니다(초 소수점 없음, 악보에만) |
| `ENOENT` | `file`에 적은 경로에 파일이 없습니다(경로는 `release.json`이 있는 폴더 기준) |
| `… Rights not acknowledged …` | `release.json` 맨 위에 `"visibility"`(`"public"`/`"locked"`)와 `"rightsAcknowledged": true`가 없습니다. 바로 위에 나온 저작권 안내를 읽고 적으세요 |
| `… needs an open license …` | 공개 저장소인데 공개용 `license`가 없거나 `private-use`·`all-rights-reserved`인 악보·원본이 있습니다. 「오류:」 줄의 항목에 `license`를 적거나, 권리가 없으면 빼거나, 번호로 잠근 저장소로 올리세요 |
| `… attribution of … is invalid` | `attribution`의 칸 이름·값이 틀렸습니다(정해진 7칸, 1~200자, `url`은 https, `license`는 정해진 값) |
| 앱에서 「등록 · 새로 확인」이 안 됨 | `check-live`를 돌려 보세요. 다른 주소로 넘겨주는지(리디렉트), 링크가 `catalog.json`으로 끝나는지, 지문이 맞는지 알려 줍니다 |
| 앱에 목록이 안 보이거나 `check-live`가 리디렉트라고 함 | **앱은 다른 주소로 넘겨주는 주소를 따라가지 않습니다.** 개인 도메인을 붙였다면 `github.io` 같은 원래 주소가 아니라 **최종 도메인 주소**로 목록을 다시 만들어 올리세요. `http://`로 오면 `https://`로 바뀌는 것도 리디렉트입니다 |
| 올린 직후 일부 악보가 안 받아짐 | 호스팅이 예전 `catalog.json`을 잠깐(보통 몇 분) 보여 줄 수 있습니다. 예전 `scores/`·`sources/` 파일을 지우지 말고 새 파일을 더 올리는 방식으로 올리면 이 시간에도 안전합니다 |
| 「앱 업데이트 필요」가 붙은 악보 | 팀원 앱이 그 악보의 기능을 아직 모릅니다. 팀원이 앱을 새 버전으로 바꾸면 됩니다. 옛 앱도 받게 하려면 하위 호환판(`compatFile`)을 함께 올리세요 |
| 잠근 저장소: 번호가 맞는데 거절 | 서버의 번호 지문(`CATALOG_ACCESS_CODE_SHA256`)이 다른 번호로 만들어졌을 수 있습니다. [docs/locked-worker.md](docs/locked-worker.md)의 "번호를 바꾸려면" |
| 잠근 저장소: 503 `access_code_not_configured` | 비밀값 두 개와 속도 제한(`ACCESS_RATE_LIMIT`) 중 빠진 것이 있습니다 |
| 잠근 저장소: 429 | 번호 확인을 짧은 시간에 너무 많이 했습니다(설정은 IP당 1분 5번이지만 Cloudflare가 대략적으로 세어 정확한 횟수는 아닙니다). 잠시 뒤 다시 하세요 |

## 지켜야 할 규칙

- 주소는 `https://`여야 하고, 물음표(`?…`)·`#…`·아이디:비밀번호가 붙은 주소는 등록되지 않습니다.
- 올린 주소와 목록을 만들 때 쓴 주소가 같아야 합니다(목록의 파일 주소는 절대 주소).
- 올린 파일을 나중에 고치면 지문이 달라집니다. 파일만 바꿔 올리지 말고 목록을 다시 만들어 함께 올립니다.
- **열쇠·접근 번호·Cloudflare 계정 정보를 목록, 설정 파일, 공개 저장소에 넣지 않습니다.**
- 이 묶음의 `output/`, `.dev.vars`, `my-team/`는 `.gitignore`에 들어 있습니다(그대로 두세요).

## 알아 둘 것 — 앱이 보는 방식 (코드로 확인한 내용)

- 앱은 **다른 주소로 넘겨주는 응답을 따라가지 않습니다.** 목록·파일 모두 같습니다.
- 목록의 파일 주소는 목록과 **다른 곳(예: 다른 호스트)이어도 앱이 받습니다.** 다만 번호로 잠근 저장소의 열쇠는 **목록과 같은 출처에만** 보내므로, 다른 곳에 둔 파일은 열쇠 없이 받아져야 합니다. 이 묶음의 도구는 목록과 파일을 항상 **같은 주소 아래**에 만듭니다.
- 팀 로고는 목록과 **같은 출처**에서만 받습니다(512 KiB 이하, PNG/JPEG).
- 목록은 1 MiB·항목 2,000개, 파일은 개당 20 MiB가 한계입니다.

## 문의

막히는 곳이나 고칠 점은 이 저장소의 GitHub 이슈(https://github.com/youngiggy/na-batucada-publisher-kit/issues)에 남겨 주세요. 접근 번호·열쇠·팀 악보 주소 같은 비밀은 이슈에 적지 마세요.

## 라이선스

- 코드·스키마·문서(이 폴더 전체, `example/` 제외): **MIT** — [LICENSE](LICENSE). 저작권 표시와 허락 문구를 남기면 자유롭게 쓰고 고치고 다시 배포할 수 있습니다.
- 예제 악보·원본 그림(`example/`): **CC0 1.0**(공공 영역 헌정) — [example/LICENSE](example/LICENSE). 아무 조건 없이 쓰고 고칠 수 있습니다. 권리 표기는 [example/RIGHTS.md](example/RIGHTS.md).
- 이 라이선스는 「Na Batucada」 앱 이름·아이콘의 사용을 허락하지 않습니다. 팀 저장소나 고쳐 만든 도구에 앱 이름을 자기 것처럼 쓰지 마세요.

---

## English summary

**What it is.** A small, self-contained toolkit for a team that wants to host its own score library for the Na Batucada rhythm-practice app. Team members register a link (plus an access number for locked libraries) in the app's score-download screen. The app has no built-in servers.

**Two modes.** (1) *Public*: upload the generated folder to any HTTPS static host (GitHub Pages, Cloudflare Pages, Netlify). Anyone with the link can download. (2) *Locked*: deploy `locked-worker/` to Cloudflare Workers; members enter the link plus a 4–12 digit number, the server exchanges it (`POST /api/access`, rate-limited — configured at 5 tries/minute/IP, but Cloudflare counts approximately) for a shared bearer key. Static hosting alone cannot do the locked mode.

**Copyright notice and rights gate.** Every build first prints a copyright notice. `release.json` must say `"visibility": "public" | "locked"` and `"rightsAcknowledged": true` at the top level, or the build stops without writing anything. Only publish scores and source images you have the right to distribute; never put other people's scores or photos in a public library; public files cannot be fully taken back; SHA-256 hashes prove integrity, not permission. Rights holders can be recorded in a score's `ext.attribution` or in `release.json` `attribution` defaults per collection, score and source (fields `composer`, `arranger`, `source`, `copyright`, `license`, `url`, `note`; per-item beats the score file beats the collection, field by field). The defaults feed the printed rights summary and the gate only — they are never written into score bytes. A public build stops if any score or source lacks an open license (`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `permission-granted`); a locked build only warns about missing licenses. `init.mjs` drafts `"visibility": "locked"`, `"rightsAcknowledged": false` with empty attribution placeholders. Attribution names rights holders; it does not prove permission.

**Needs.** Node.js 24+. A Cloudflare account only for the locked mode. No packages are needed to build or verify.

**Steps.** Put score JSON files exported from the app (and optional original photos/PDFs) in a folder → `node tools/init.mjs <folder>` → edit `release.json` (confirm rights, set `visibility` and `rightsAcknowledged`, fill `attribution`) → `node tools/build.mjs <folder>/release.json https://FINAL-ADDRESS/ output` → upload `output/` → `node tools/check-live.mjs https://FINAL-ADDRESS/catalog.json`.

**Checking after upload.** `check-live` behaves like the app (no redirects, every file's size and SHA-256, the access-number lock). Optional flags: `--expect <deploy folder>` compares the live `catalog.json` byte-for-byte with the folder's `catalog.json` and lists missing, extra and changed entries; `--health` requires `GET <origin>/health` to return 200 (locked server only — static hosts have no `/health`, so leave it off there); `--expect-service <name>` also checks the service name (`na-batucada-catalog-kit` for this kit's server) and implies `--health`; `--strict` turns "a locked library opens without the key" into a failure instead of a `주의:` warning. For a locked library the anonymous 401 check covers the catalog, the first score file and the first source file (files on another origin are skipped, because the app never sends the key there). Pass the number via `CATALOG_ACCESS_CODE`; the number and key are never printed.

**Compatibility versions.** A score entry may name `"compatFile"` next to `"file"`: the catalog entry then points to the compatibility file (older apps download it) and lists `file` under `variants` with the feature ids it requires; newer apps pick the richest version they fully understand before downloading. See `docs/release-json.md`.

**Optional fields.** A score may carry `"updatedAt"` (`YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` followed by `Z` or `±HH:MM`, no fractional seconds — the only forms both apps read) for the app's "recently updated" dot; other forms are rejected. A score may also carry `"reviewed": true` once it has been checked against the original: the build then publishes the score file(s) with `isReviewed: true`, so the apps drop the "draft transcription" badge (`false` or omitted keeps the file as is; with `"scoreBytes": "verbatim"` the file itself must already say `isReviewed: true`). Builds list the scores that will still ship as drafts. A top-level `"scoreBytes": "verbatim"` publishes each score file's bytes unchanged instead of re-serializing them, so a publisher migrating to this kit keeps the hashes (and URLs) of files it already deployed. It refuses any file that would need rewriting: share envelopes, device-only keys, `isProtected` other than false, a UTF-8 BOM, invalid UTF-8/JSON, or a file failing the usual checks. See `docs/release-json.md`.

**Checking scores.** `node tools/validate.mjs <files>` judges score files and catalogs with the same rules as the app's JSON import (format versions, feature declarations, meters and timing sections, note positions and duplicates, rolls, authored notation sums and ties) and prints reasons as `part · bar: reason [rule code]`. It does not verify the unfolded playback of printed repeats against the printed source; it warns instead.

**Technique sounds.** In format 2 or later, write a request such as `{"id": "rimshot"}` in a note's `expression.ext.technique`. Use `rimshot` for repique or caixa, `muted` for marcação or fundo, and `slap` for timbau. Include `technique-sounds-v1` in top-level `ext.features`. The checker warns when playback uses a substitute. List the score after the supporting apps are released. [SPEC 8.3.1](spec/SPEC.en.md#831-technique-sounds-expressionexttechnique-technique-sounds-v1)

**Format spec and samples.** The normative score/catalog specification is `spec/SPEC.md` (Korean); an English translation is `spec/SPEC.en.md` (the Korean text wins where they differ, and the translation carries a notice when it falls behind). Section 11 explains how to hand it to an AI agent. `spec/conformance/` holds, per format version, files the app accepts, files it rejects (each breaking one rule, with the rule code), and `expected.json` with the app-computed interpretation (bar and note positions in quarters and seconds, fallback results). An implementation that matches these results reads files the same way as the app. Both are kept identical to the app repository's copies; report problems as issues.

**Important.** The app does not follow redirects, so build with the final address. Do not publish other people's scores in a public library. File hashes only prove that bytes did not change.

**Contact.** Open an issue at https://github.com/youngiggy/na-batucada-publisher-kit/issues (never post access codes, keys or private library URLs).

**License.** Code, schemas and docs: MIT (`LICENSE`). Example scores and images in `example/`: CC0 1.0 (`example/LICENSE`). Neither license grants use of the "Na Batucada" app name or icon.
