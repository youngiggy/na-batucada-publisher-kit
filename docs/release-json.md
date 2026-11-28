# 설명 파일(release.json)

`tools/build.mjs`가 읽는 설명 파일입니다. `node tools/init.mjs <폴더>`가 초안을 만들어 주고, 아래를 고칩니다. 예는 `example/release.json`입니다. 경로(`file`)는 **이 파일이 있는 폴더 기준**입니다.

```json
{
  "visibility": "locked",
  "rightsAcknowledged": true,
  "publisher": {
    "name": "우리 팀 이름",
    "homepage": "https://팀-소개-페이지.example/",
    "mark": "logo.png"
  },
  "collections": [
    {
      "repertoire": "삼바 기본",
      "version": "2026 가을판",
      "attribution": {"copyright": "우리 팀", "license": "private-use"},
      "scores": [
        {
          "id": "<악보마다 다른 UUID>",
          "title": "목록에 보일 제목",
          "file": "내보낸-악보.json",
          "sourceEntryIDs": ["<원본 사진의 id>"],
          "attribution": {"composer": "작곡한 사람", "license": "permission-granted", "note": "2026-11 작곡가 서면 허락"}
        }
      ],
      "sources": [
        {"id": "<사진마다 다른 UUID>", "title": "원본 악보 1쪽", "file": "원본1.jpg"}
      ]
    }
  ]
}
```

| 칸 | 뜻 | 한계 |
| --- | --- | --- |
| `visibility` | (필수, 맨 위) `"public"` 링크만 알면 누구나 받는 공개 저장소, `"locked"` 번호로 잠근 저장소. 아래 "권리 확인" | 두 값만 |
| `rightsAcknowledged` | (필수, 맨 위) 저작권 안내를 읽고 올릴 모든 악보·원본을 나눠 줄 권리를 확인했으면 `true` | `true`가 아니면 `build`가 멈춤 |
| `collections[].attribution`·`scores[].attribution`·`sources[].attribution` | (선택) 누가 권리를 가졌는지. 묶음 칸은 기본값, 악보·원본 칸이 우선. 아래 "권리 표기" | 칸·값 규칙은 아래 |
| `publisher.name` | 목록 머리에 보이는 팀 이름. 생략하면 앱이 주소의 호스트 이름을 보여 줍니다 | 1~60자, 줄바꿈 등 제어 문자 없음 |
| `publisher.homepage` | (선택) 팀 소개 주소 | `https://`만 |
| `publisher.mark` | (선택) 팀 로고 그림 파일 | PNG 또는 JPEG, 512 KiB 이하. 목록과 같은 출처에서 받습니다 |
| `collections[].repertoire` | 곡 묶음 이름. 팀원 화면의 위 폴더 | 1~120자 |
| `collections[].version` | 판본 이름. 아래 폴더. 숫자·날짜로 순서나 호환성을 따지지 않는 자유 글자 | 1~120자 |
| `scores[].id` | 이 악보 항목의 **이름표(UUID)**. 한번 정하면 바꾸지 마세요 | 목록 안에서 겹치면 안 됨(대소문자 무시) |
| `scores[].title` | 목록에 보일 제목 | 1~120자 |
| `scores[].file` | 앱에서 「파일로 내보내기」한 `.json` | 20 MiB 이하 |
| `scores[].compatFile` | (선택) 같은 곡의 **하위 호환판** `.json`. 있으면 옛 앱은 이 파일을, 새 기능을 아는 앱은 `file`을 받습니다. 아래 "하위 호환판" | 20 MiB 이하. `file`과 제목이 같고, `requiredFeatures`가 `file`의 것보다 적은 일부여야 함 |
| `scores[].updatedAt` | (선택) 이 악보를 마지막으로 고친 때. 앱이 1주일 동안 「최근 업데이트」 점을 보여 줍니다. 아래 "최근 업데이트 표시" | `2026-11-27` 또는 `2026-11-27T09:30:00Z`·`2026-11-27T18:30:00+09:00` 모양만. 악보에만(원본에는 쓸 수 없음) |
| `scores[].reviewed` | (선택) 원본과 대조를 마쳤으면 `true`. 올리는 악보 파일의 `isReviewed`를 `true`로 바꿔 「전사 초안 · 원본 대조 필요」 표시를 없앱니다. 아래 "확인 표시" | `true`·`false`만(따옴표 없이). 악보에만(원본에는 쓸 수 없음) |
| `scores[].sourceEntryIDs` | (선택) 이 악보의 원본 사진·PDF의 `id`들. **인쇄 순서** | 32개 이하, 같은 `release.json`의 `sources`에 있어야 함 |
| `scoreBytes` | (선택, 맨 위) `"verbatim"`이면 악보 파일을 다시 쓰지 않고 **받은 바이트 그대로** 올립니다. 아래 "받은 바이트 그대로 올리기" | `"verbatim"`만. 빼면 지금처럼 다시 씁니다 |
| `sources[].id`·`title`·`file` | 원본 사진·PDF. 확장자는 jpg, jpeg, png, pdf, heic, heif, tif, tiff, webp | 20 MiB 이하 |

- 새 UUID가 필요하면 `node -e "console.log(crypto.randomUUID())"`.
- **원본 사진·PDF를 고치면 새 `id`**를 쓰세요(같은 `id`로 내용이 바뀌면 도구가 막습니다).
- 항목은 전체 2,000개, 목록 파일은 1 MiB까지입니다.
- 악보 파일에 들어 있는 개인 기기 정보(원본 파일 이름, 받은 기록 등)는 도구가 올리는 파일에서 **자동으로 뺍니다**(`scoreBytes: "verbatim"`이면 빼지 않고 거절합니다).
- 같은 폴더(`version`) 안에 악보와 원본을 함께 둘 수 있고, 원본이 다른 폴더에 있어도 `sourceEntryIDs`로 이을 수 있습니다.

## 권리 확인(`visibility`·`rightsAcknowledged`)

`build`는 만들 때마다 먼저 **저작권 안내**를 보입니다. `release.json` 맨 위에 두 칸이 없거나 값이 틀리면 안내만 보이고 **아무것도 쓰지 않고** 멈춥니다(종료 코드 1). `init.mjs` 초안은 일부러 `"visibility": "locked"`, `"rightsAcknowledged": false`로 만들어 둡니다.

- `"rightsAcknowledged": true`는 "안내를 읽었고, 올릴 모든 악보·원본 사진을 나눠 줄 권리가 있다"는 게시자의 확인입니다. 도구가 권리를 대신 확인해 주지는 않습니다.
- `"visibility": "public"`이면 모든 악보·원본의 실제 `license`가 공개용(`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `permission-granted`)이어야 합니다. 없거나(모름) `private-use`·`all-rights-reserved`인 항목이 하나라도 있으면 그 제목들을 「오류:」 줄로 보이고 멈춥니다. 원본 사진·PDF도 같습니다(묶음 기본값이나 원본별 `attribution`에 `license`를 적습니다).
- `"visibility": "locked"`이면 `license`가 없는 항목을 「주의:」 한 줄로만 알리고 만듭니다.
- 이 칸은 목록(`catalog.json`)에 실리지 않습니다. 실제로 어디에 올릴지는 도구가 모르므로, 공개 호스팅에 올린다면 `"public"`으로 적어 검사를 받으세요.

## 권리 표기(`attribution`)

```json
"attribution": {"composer": "작곡", "arranger": "편곡", "source": "출처", "copyright": "© 2026 권리자", "license": "CC-BY-4.0", "url": "https://…", "note": "메모"}
```

- 칸은 모두 선택이고 글자입니다. 앞뒤 공백을 뺀 1~200자(`url`은 `https://`만, 500자 이하). 빈 글자 `""`는 아직 채우지 않은 칸으로 봅니다(`init.mjs`가 이렇게 자리를 만들어 둡니다). 모르는 칸 이름, 틀린 값은 `build`가 멈춥니다.
- `license` 값: 공개용 `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `permission-granted`(권리자에게 허락을 받음 — `note`에 근거를 적으세요), 공개 불가 `private-use`(개인·팀 안에서만), `all-rights-reserved`(모든 권리 보유). 칸이 없으면 "모름"입니다.
- 악보 파일 안에도 같은 모양의 `ext.attribution`을 둘 수 있습니다(앱 저장소 악보 스펙 8.6). **실제 표기는 칸마다** `scores[].attribution` > 악보 파일의 `ext.attribution` > `collections[].attribution` 순서로 정합니다. 원본은 `sources[].attribution` > `collections[].attribution`. `compatFile`을 쓰면 `file`(새 기능판)의 `ext.attribution`을 봅니다.
- `release.json`의 `attribution`은 **권리 요약과 공개 검사에만** 씁니다. 악보 파일에 넣지 않으므로 지문이 바뀌지 않습니다(`scoreBytes: "verbatim"`도 그대로). 팀원 앱에 표기를 보이려면 악보 파일 자체의 `ext.attribution`에 적으세요.
- 악보 파일의 `ext.attribution`에 틀린 칸이 있으면 그 칸만 버리고 「주의:」로 알립니다(앱처럼 악보는 거절하지 않습니다).
- 만들 때마다 「권리 요약」 표(종류·제목·라이선스·작곡 / 편곡·출처)가 나옵니다. 올리기 전에 한 번 읽으세요.
- **이 표기는 권리자를 밝힐 뿐 허락을 증명하지 않습니다.**

## 하위 호환판(`compatFile`) — 새 기능 악보를 옛 앱에도 내놓기

새 악보 기능(`requiredFeatures`)을 쓰는 악보는 그 기능을 모르는 옛 앱이 받은 뒤에 거절합니다. 같은 곡을 옛 앱도 여는 모양으로 한 벌 더 만들어 두면 두 앱 모두 받을 수 있습니다.

```json
{"id": "<UUID>", "title": "곡 이름", "file": "곡.json", "compatFile": "곡-compat.json"}
```

- `file`은 새 기능을 쓴 판, `compatFile`은 그 기능을 빼고 옛 앱이 아는 것만 쓴 판입니다. 두 파일은 **제목이 같고**, `compatFile`의 `requiredFeatures`는 `file`의 것 중 **일부이며 더 적어야** 합니다. 어기면 도구가 멈춥니다.
- 목록에는 항목 하나만 생깁니다. 항목의 주소(`url`)는 하위 호환판이고, 새 기능판은 항목의 `variants`에 들어갑니다(`requires` = `file`의 `requiredFeatures`, 지문·형식 버전). 옛 앱은 `variants`를 모르는 칸으로 무시하고 하위 호환판을 받습니다. 새 앱은 `requires`를 모두 아는 판 중 가장 풍부한 것을 **받기 전에** 고르고, 하나도 모르면 하위 호환판을 받습니다.
- `file`의 맨 위 `ext.features`에 기능 이름(`{"id": "…", "label": {"ko": "…", "en": "…"}}`)이 있으면 `requires`에 있는 것만 `variants[].features`로 옮깁니다. 그 기능을 모르는 앱이 「앱 업데이트」 안내에 이 이름을 보입니다.
- 받은 파일의 지문이 곧 판입니다. 팀원이 하위 호환판을 받아 두었다가 앱을 업데이트하면 새 기능판이 **새 악보로 따로** 보입니다(이미 받은 악보는 지워지지 않습니다).
- `node tools/init.mjs`는 같은 폴더에 `곡.json`과 `곡-compat.json`이 함께 있으면 이렇게 한 항목으로 묶어 줍니다.
- 하위 호환판은 지금 손으로 만듭니다(예: 앱 「파일로 내보내기」로 새 기능을 빼고 저장한 판). 대체 규칙이 있는 새 기능이 생기면 `tools/build.mjs`에 `file`에서 하위 호환판을 만드는 단계를 더할 수 있습니다. 그때도 결과는 위와 같은 목록 모양(항목 = 하위 호환판, `variants` = 원래 판)이어야 앱이 그대로 읽습니다.

## 최근 업데이트 표시(`updatedAt`)

```json
{"id": "<UUID>", "title": "곡 이름", "file": "곡.json", "updatedAt": "2026-11-27"}
```

- 두 앱이 같은 손 파서로 읽는 두 모양만 받습니다: 날짜 `YYYY-MM-DD`(그날 0시 UTC로 봄), 또는 시각 `YYYY-MM-DDTHH:MM:SS` 뒤에 `Z`나 `+09:00`·`-05:00` 같은 시차.
- 초 소수점(`…:00.5Z`), 소문자 `z`, 시차 없는 시각, `+0900`, 없는 날짜(`2026-02-30`), 24시·60초, 18시간을 넘는 시차는 **도구가 거절합니다**(앱은 읽지 못하는 값을 조용히 무시하므로, 올리기 전에 막습니다).
- 목록 항목에는 `needsReview` 바로 다음에 그대로 실립니다. 원본(`sources`) 항목에는 쓸 수 없습니다.
- 도구는 시각을 스스로 채우지 않습니다(같은 입력이면 늘 같은 출력). 악보를 고친 때를 직접 적으세요.

## 확인 표시(`reviewed`)

```json
{"id": "<UUID>", "title": "곡 이름", "file": "곡.json", "reviewed": true}
```

AI로 만든 악보는 파일에 `isReviewed: false`가 있어 팀원 폰에 「전사 초안 · 원본 대조 필요」 표시가 붙습니다. 원본과 대조를 마쳤으면 악보 파일을 고치지 말고 `release.json`의 그 악보에 `"reviewed": true`를 적으세요.

- `true`면 도구가 올리는 악보 파일의 `isReviewed`를 `true`로 바꿔 올립니다(`compatFile`을 쓰면 두 판 모두). 목록 항목의 `needsReview`도 `false`가 됩니다. 파일이 바뀌니 지문도 바뀌고, 팀원 폰에는 **새 악보로 따로** 들어옵니다(악보를 고쳤을 때와 같음).
- `false`이거나 칸이 없으면 악보 파일에 적힌 그대로입니다. `init.mjs` 초안은 확인 전 악보에 `"reviewed": false`를 적어 둡니다.
- `"scoreBytes": "verbatim"`이면 파일을 고칠 수 없으니, `"reviewed": true`인 악보는 **파일 자체가 이미 `isReviewed: true`**여야 합니다. 아니면 도구가 멈춥니다. 악보 파일의 `isReviewed`를 `true`로 고친 파일을 쓰거나, 이번 판에서는 `"scoreBytes": "verbatim"`을 빼세요.
- 이 칸은 목록(`catalog.json`)에 실리지 않습니다. 원본(`sources`) 항목에는 쓸 수 없습니다.
- 만들 때 아직 확인 전인 악보가 있으면 권리 요약 다음에 「확인 전(전사 초안)으로 나갈 악보 N곡: …」으로 제목을 알려 줍니다(오류가 아니라 안내입니다).

## 받은 바이트 그대로 올리기(`"scoreBytes": "verbatim"`)

```json
{"scoreBytes": "verbatim", "collections": [ … ]}
```

**왜 있나요.** 기본으로 도구는 악보 파일을 읽어 기기 전용 칸을 빼고 `isProtected: false`를 넣은 뒤 다시 씁니다. 이때 줄바꿈·들여쓰기·`0.0` 같은 숫자 모양이 바뀌어 **파일 지문(SHA-256)과 주소가 달라집니다.** 이미 다른 도구로 악보를 배포하던 게시자가 이 도구로 옮겨 오면, 팀원 앱은 내용이 같아도 지문이 바뀐 악보를 새 악보로 따로 받습니다. 이 옵션을 켜면 받은 파일을 한 바이트도 고치지 않고 올려 **이미 배포한 파일의 지문이 그대로** 남습니다.

다시 쓰지 않으니, 다시 쓰면 고쳐지던 것이 들어 있으면 **파일 이름과 함께 거절**합니다(하나라도 어기면 아무것도 바꾸지 않습니다).

- 앱 「파일로 내보내기」의 겉봉(`format`/`score`)으로 싼 파일이 아니라 **악보 JSON 자체**여야 합니다.
- 기기 전용 칸(`sourceFileName`, `download`, `collection`, `catalogSourceIDs`, `sourceReferences`, `sourceCatalogAddresses`)이 없어야 합니다.
- `isProtected`가 없거나 `false`여야 합니다.
- 맨 앞에 UTF-8 BOM이 없고, 올바른 UTF-8이고, JSON으로 읽혀야 합니다.
- 평소 검사(구조 `schema/score.schema.json`, 기능 선언·음표머리·인쇄 반복 모양)를 모두 통과해야 합니다.

지문은 올린 바이트 그대로로 계산합니다. `compatFile`을 쓰면 두 파일 모두 그대로 올립니다. 옵션을 빼면 지금과 바이트까지 같은 결과가 나옵니다. 같은 키가 두 번 나오는 JSON은 검사하지 않으니, JSON 도구로 만든 파일을 쓰세요.

## 악보 파일의 형식

`schema/score.schema.json`은 구조(칸의 있고 없음, 범위, 모양)만 검사합니다. 음가의 합·마디 길이·중복 타격 같은 의미는 앱이 받을 때 검사합니다. 스키마는 앱 저장소의 형식 계약에서 가져온 것이며(악보 1~4판, 목록 1~2판), 이 묶음에서는 직접 고치지 않는 것이 안전합니다. 새 악보 기능이 생기면 묶음의 새 버전을 받으세요(도구가 모르는 기능이 들어 있으면 `Unsupported required score feature`로 멈춥니다).
