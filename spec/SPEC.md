# Na Batucada 악보 파일 스펙 (formatVersion 1–4, catalogVersion 1–2)

> 이 파일은 Na Batucada 앱 저장소 `docs/formats/SPEC.md`의 사본입니다(키트와 함께 공개). 고칠 곳이 있으면 이 사본을 고치지 말고 키트 저장소 이슈로 알려 주세요. 적합성 묶음은 같은 폴더의 [conformance/](conformance/README.md), 스키마는 [../schema/](../schema/score.schema.json)에 있습니다.
>
> This is a copy of the Na Batucada score file specification published with the kit. Report problems as issues on the kit repository instead of editing this copy.

> English: [SPEC.en.md](SPEC.en.md) (번역. 규범은 이 한국어판이다. 이 문서를 고치면 `make capabilities-check`가 영어판이 옛 판이라고 경고한다)

Na Batucada(iPhone·Android 리듬 연습 앱)가 읽는 **악보 JSON 파일**과 팀 저장소의 **다운로드 목록(`catalog.json`)** 의 규범 스펙이다. 이 저장소를 본 적 없는 개발자나 AI 에이전트가 이 문서만 보고 파일을 읽는 프로그램(reader)이나 만드는 프로그램(writer)을 구현할 수 있게 쓴다.

| 문서 | 역할 |
|---|---|
| 이 문서 | **규범**. 무엇이 올바른 파일이고 읽는 쪽이 무엇을 계산하는지 |
| [score.schema.json](../schema/score.schema.json)·[catalog.schema.json](../schema/catalog.schema.json) | 구조(칸·형식·범위)만. 스키마를 통과해도 7.2의 의미 규칙으로 거절될 수 있다 |
| [적합성 묶음](conformance/README.md) | 형식 버전별로 받아야 할 파일·거절해야 할 파일과 앱이 계산한 해석 결과. 구현이 맞는지 판단하는 기준 |
| 형식 계약(앱 저장소 안 문서, 공개하지 않음) | 앱 구현 이력·내부 경계(어느 빌드부터 무엇을 했는지). 규범은 이 문서가 우선한다 |

## 1. 읽는 법

이 문서의 규칙 낱말은 RFC 2119를 따른다. 한국어로는 이렇게 읽는다.

- **MUST / MUST NOT**: 반드시 지킨다 / 절대 하지 않는다. 어기면 앱이 파일을 거절하거나 틀리게 재생한다.
- **SHOULD / SHOULD NOT**: 특별한 이유가 없으면 지킨다 / 하지 않는다. 어겨도 받아지지만 문제가 생기기 쉽다(이유를 함께 적었다).
- **MAY**: 해도 되고 안 해도 된다.

"앱"은 출시된 Na Batucada iPhone 앱과 Android 앱을 함께 말한다. "판정"은 앱의 **악보 JSON 가져오기**(파일로 받기)의 받음/거절이다. 목록에서 받는 악보도 같은 규칙이고, 차이는 7.3에 적었다.

앱 버전 표기: iPhone은 App Store 버전(**1.0.0** = 2026-11-21 출시, **1.0.2** = 2026-11-23 출시. 1.0.1은 출시되지 않았다). Android는 아직 Play에 출시한 판이 없고, 이 문서의 모든 기능을 지금 소스가 지원하므로 Android 열은 모두 **첫 Play 출시판**이다. "1.0.2 다음 판"은 이 문서를 쓸 때 소스에만 있고 아직 출시되지 않은 동작이다.

## 2. 단위와 기본 값

- **박(quarter)**: 시간 위치와 길이는 모두 **4분음표 하나 = 1** 단위다. 6/8·12/8도 4분음표로 센다(8분음표 = 0.5, 점4분음표 = 1.5).
- **음표 위치 `beat`**: 곡 **맨 처음부터** 센 박 수(마디 시작부터가 아니다). N번째 마디(1부터)의 마디 안 위치 p는 앞 마디들 길이의 합 + p다. 박자가 바뀌는 곡은 앞 마디들의 **실제 길이**를 더한다(2/4 마디는 2, 4/4 마디는 4).
- **BPM `bpm`**: **4분음표 기준** 분당 박 수(40~200). 6/8·12/8도 4분음표 기준이다. 12/8에서 `bpm` 180은 점4분음표 120이고, 한 마디(4분음표 6개)는 2초다. 앱의 클릭·준비 박자는 원래 박자표(`notatedMeter`)를 읽어 6/8·12/8에서 점4분음표를 큰박으로 센다. 파일 값은 바뀌지 않는다.
- **마디 길이**: 4분음표 **정수 2~12개**다(`beatsPerBar`). 7/8(3.5)·9/8(4.5)처럼 정수가 아닌 마디는 표현할 수 없다(MUST NOT).
- **초**: 4.3절과 5장. 곡 길이는 180초 이하(MUST).
- **`createdAt`**: 2001-01-01T00:00:00Z부터 센 **초**(Apple Foundation 기본값, Unix 시간이 아니다). 0을 써도 된다(MAY). 앱은 가져올 때 지금 시각으로 바꾼다.
- **ID**: UUID 문자열 `8-4-4-4-12`자리 16진수(대소문자 무관). 앱은 대문자로 쓴다. 비교는 대소문자를 무시한다.
- **글자 수**: 화면에 보이는 글자(확장 문자소 묶음, grapheme cluster) 단위로 센다. 가족 이모지 하나는 1자다. UTF-16 길이로 세지 않는다.
- **"비어 있음"**: 앞뒤 공백을 지우면 남는 글자가 없음. 공백은 U+0009–000D, U+0020, U+0085, U+00A0, U+1680, U+2000–200B, U+2028, U+2029, U+202F, U+205F, U+3000이다(U+200B 폭 없는 공백 포함, U+001C–001F 제외).
- **JSON 문법**: UTF-8 JSON. 맨 앞 BOM과 끝 쉼표(`[1, 2,]`)는 앱이 받는다(MAY). 주석(`//`), `NaN`, 작은따옴표는 거절한다. Writer는 표준 JSON을 쓴다(SHOULD — 끝 쉼표를 받지 않는 도구가 많다).

## 3. 버전 체계

서로 독립인 네 가지가 있다.

| 이름 | 어디에 | 뜻 | 지원 값 |
|---|---|---|---|
| `formatVersion` | 악보 맨 위 | 음악 해석 방식(구조 전체) | 1–4 |
| `requiredFeatures` | 악보 맨 위 | 읽으려면 반드시 알아야 하는 기능 id 목록 | 3.2 표 |
| `ext` | 악보 4곳 | 몰라도 되는(대체 가능한) 새 정보 | 8장 |
| `catalogVersion` / `scoreSchemaVersion` | 목록 | 목록 구조 / 항목 파일의 `formatVersion` | 1–2 / 1–4 |

### 3.1 `formatVersion`

| 값 | 더해지는 것 | 처음 읽는 앱 |
|---|---|---|
| 1 | 타격 위치·세기·강세(`tracks[].notes[]`) | iOS 1.0.0 · Android 첫 Play 출시판 |
| 2 | 음표 주법 `expression`, 원래 박자표 `notatedMeter` | 같음 |
| 3 | 구간별 박자·템포 `timingSections` | 같음 |
| 4 | 명시 기보 `notation`(반드시 있어야 함), 인쇄 반복 `printedRepeats` | 같음 |

- 파일이 쓰는 칸으로 정해지는 **최소 버전**: `notation`이 있으면 4, 아니면 `timingSections`가 있으면 3, 아니면 `notatedMeter`나 `expression`이 하나라도 있으면 2, 아니면 1.
- `formatVersion`이 없으면 최소 버전으로 읽는다(옛 파일 호환). Writer는 `formatVersion`을 쓴다(SHOULD).
- `formatVersion`은 1~4이고 최소 버전 이상이어야 한다(MUST). 4이면 `notation`이 있어야 한다(MUST). 3 이하에 `notation`을, 2 이하에 `timingSections`를, 1에 `notatedMeter`·`expression`을 쓰면 거절된다.
- 새 기능은 `formatVersion`을 올리지 않고 기능 id(3.2)나 `ext`(8장)로 더한다. `formatVersion`은 구조 전체가 바뀔 때만 올린다.

### 3.2 `requiredFeatures` — 필수 기능

모르는 id가 하나라도 있으면 reader는 **악보 전체를 거절**하고 "앱 업데이트가 필요하다"고 안내한다(MUST). 지금 정의된 7개는 모두 iOS 1.0.0·Android 첫 Play 출시판부터 읽는다.

| id | 뜻 | 선언 규칙 |
|---|---|---|
| `notation-v1` | 명시 기보 | `notation`이 있으면 선언, 없으면 선언하지 않는다(writer MUST). 앱은 검사하지 않는다(7.4) |
| `timing-sections-v1` | 구간별 박자·템포 | `timingSections`를 쓰면 선언한다(SHOULD). 앱은 검사하지 않는다 |
| `note-expression-v1` | 음표 주법 | `expression`을 쓰면 선언해도 된다(MAY). 앱은 검사하지 않고, 출시된 모든 앱이 알아서 선언해도 안 해도 결과가 같다. 새로 쓰는 파일은 선언하지 않아도 된다 |
| `circle-x-notehead-v1` | 원형 X 음표머리 | `expression.head`에 `circleX`가 하나라도 있으면 선언, 없으면 선언하지 않는다(MUST, 양방향) |
| `inverted-triangle-notehead-v1` | 채운 아래쪽 삼각형 머리 | `invertedTriangle`에 대해 위와 같다(MUST, 양방향) |
| `agogo-sound-v1` | 아고고 소리 | `sound: "agogo"` 파트가 하나라도 있으면(음표가 없어도) 선언, 없으면 선언하지 않는다(MUST, 양방향) |
| `printed-bar-repeats-v1` | 인쇄 반복 | `printedRepeats`가 있으면 선언, 없으면 선언하지 않는다(MUST, 양방향) |

- 목록은 16개 이하, 같은 id를 두 번 쓰지 않는다(MUST — 파일 가져오기는 두 번 쓴 파일을 거절한다).
- id 모양은 `이름-v숫자`(`^[a-z][a-z0-9-]*-v[0-9]+$`). 뜻이 바뀌면 같은 id를 재사용하지 않고 숫자를 올린다(MUST).
- Reader는 모르는 id를 보면 **새 enum 값을 읽기 전에** 거절한다(SHOULD). 그래야 "모르는 기능" 안내가 "파일 손상" 오류보다 먼저 나온다.

### 3.3 기능 등급과 `ext`

새 정보는 "옛 앱이 이것을 모르고 무시하면 틀린 소리나 틀린 박자가 나는가?"로 등급을 정한다.

| 등급 | 뜻 | 싣는 곳 | 옛 앱 |
|---|---|---|---|
| A 무시 가능 | 표시·메모만 바뀜 | `ext` | 무시하고 정상 재생 |
| B 대체 가능 | 비슷한 값으로 대신 내도 연습이 됨(새 소리·새 음표머리·주법별 소리) | 옛 칸 값 또는 기본 타격으로 대체 + `ext`에 새 값 | 대체값으로 재생 |
| C 필수 | 모르면 박자·위치가 틀림 | `requiredFeatures` | 거절 + 업데이트 안내 |

3.2의 7개 기능은 C로 처리한다. `technique-sounds-v1`(8.3.1)은 B다. A 등급으로 정한 칸은 권리 표기 `ext.attribution`(8.6) 하나다. `ext` 규칙은 8장.

### 3.4 목록 버전

`catalogVersion` 1은 악보 항목만, 2는 원본 사진·PDF 항목(`kind: "source"`)도 담는다. 항목의 `scoreSchemaVersion`은 그 파일의 `formatVersion`이다. 새 기능판은 `variants`로 싣는다(9장). `catalogVersion`은 올리지 않는다(올리면 출시된 앱이 목록 전체를 거절한다).

## 4. 악보 파일 칸 사전

표의 "없을 때"는 칸이 없거나 `null`일 때의 뜻이다. 필수 칸이 없거나 `null`이면 거절된다. "버전"은 그 칸을 쓸 수 있는 최소 `formatVersion`, "앱"은 처음 읽는 앱이다(1장 표기, Android는 모두 첫 Play 출시판).

### 4.1 맨 위

| 칸 | 형식 | 규칙 | 없을 때 | 버전 | 앱 |
|---|---|---|---|---|---|
| `formatVersion` | 정수 | 1–4, 최소 버전 이상(3.1) | 최소 버전으로 읽는다 | 1 | iOS 1.0.0 |
| `id` | UUID | 필수. 앱은 가져올 때 새 ID를 준다 | 거절 | 1 | iOS 1.0.0 |
| `title` | 글자 | 필수, 비어 있지 않은 1~120자 | 거절 | 1 | iOS 1.0.0 |
| `bpm` | 수 | 필수, 40~200, 4분음표 기준. `timingSections`가 있으면 첫 구간 bpm과 같다. 인쇄된 템포 표기(예: 점4분음표 = 80)를 그대로 담는 칸은 없다 — 4분음표 기준으로 바꿔 쓰고(12/8의 점4분 80 → 120), 원래 표기를 남기려면 `reviewNote`에 적는다(MAY) | 거절 | 1 | iOS 1.0.0 |
| `beatsPerBar` | 정수 | 필수, 2~12. 4/4→4, 3/4→3, 2/4→2, 6/8→3, 12/8→6. 구간이 있으면 첫 구간 마디 길이 | 거절 | 1 | iOS 1.0.0 |
| `barCount` | 정수 | 필수, 1~32. 반복을 펼친 뒤 실제로 연주하는 마디 수 | 거절 | 1 | iOS 1.0.0 |
| `tracks` | 목록 | 필수, 파트 1~16개, 파트 `id`가 겹치지 않음 | 거절 | 1 | iOS 1.0.0 |
| `reviewNote` | 글자 | 필수, 4000자 이하(빈 글자 가능). 사람용 메모 | 거절 | 1 | iOS 1.0.0 |
| `isReviewed` | 참/거짓 | 필수. 사람이 원본과 대조했으면 true. false면 앱이 「전사 초안」 표시 | 거절 | 1 | iOS 1.0.0 |
| `createdAt` | 수 | 필수, 2장의 초(2001 기준) | 거절 | 1 | iOS 1.0.0 |
| `isProtected` | 참/거짓 | 앱이 목록 악보에 거는 편집 잠금. 파일 가져오기는 무시한다. 작성자는 쓰지 않는다(SHOULD NOT) | false | 1 | iOS 1.0.0 |
| `requiredFeatures` | 글자 목록 | 3.2 | 필수 기능 없음 | 1 | iOS 1.0.0 |
| `notatedMeter` | 묶음 | 4.5 | 박자표 없음(`beatsPerBar`/4로 셈, 클릭은 4분음표) | 2 | iOS 1.0.0 |
| `timingSections` | 목록 | 4.5 | 곡 전체가 한 박자·한 템포 | 3 | iOS 1.0.0 |
| `notation` | 묶음 | 4.7 | 기보 없음(앱은 격자로 보이거나 자동 배치 기보를 「자동」 표시와 함께 보인다) | 4 | iOS 1.0.0 |
| `printedRepeats` | 묶음 | 4.8 | 인쇄 반복 없음 | 4 | iOS 1.0.0 |
| `ext` | 묶음 | 8장. 맨 위 `ext.attribution`은 권리 표기(8.6) | 확장 없음 | 1 | 1.0.2 다음 판(옛 앱은 무시) |

앱이 기기 안에서 관리하는 칸(`sourceFileName`·`catalogSourceIDs`·`sourceReferences`·`sourceRanges`·`collection`·`download`·`composition`·`sourceCatalogAddresses`·`publisherName`·`sharing`)은 4.6.

### 4.2 파트 `tracks[]`

| 칸 | 형식 | 규칙 | 없을 때 | 버전 | 앱 |
|---|---|---|---|---|---|
| `id` | UUID | 필수, 파트끼리 겹치지 않음 | 거절 | 1 | iOS 1.0.0 |
| `name` | 글자 | 필수, 비어 있지 않은 1~80자. 악보에 적힌 악기 이름(소리가 대체값이어도 원래 이름) | 거절 | 1 | iOS 1.0.0 |
| `sound` | 글자 | 필수, `repique`·`caixa`·`timbau`·`marcacao`·`fundo`·`agogo` 중 하나. 소리가 없는 악기는 가장 비슷한 값(탐보림 → `caixa`, 수르두 1 → `fundo`, 수르두 2 → `marcacao`). `agogo`는 `agogo-sound-v1` 선언 필요 | 거절 | 1 | iOS 1.0.0 |
| `notes` | 목록 | 필수, 0개 이상(쉬기만 하는 파트는 `[]`). 순서는 자유. 악보 전체 음표 8,192개 이하 | 거절 | 1 | iOS 1.0.0 |
| `notationNote` | 글자 | 500자 이하. 파트 기보에 대한 자유 메모 | 없음 | 1 | iOS 1.0.0 |
| `surdoVoice` | 글자 | `first`(1번 북)·`second`(2번 북)·`bookPositions`(교재의 위·아래 음표). 북 파트의 소리를 바꾼다. 적힌 값만 쓰고 이름에서 추측하지 않는다 | 구분 없음 | 1 | iOS 1.0.0 |
| `ext` | 묶음 | 8장(`ext.sound`) | 없음 | 1 | 1.0.2 다음 판 |

### 4.3 음표 `tracks[].notes[]`

| 칸 | 형식 | 규칙 | 없을 때 | 버전 | 앱 |
|---|---|---|---|---|---|
| `id` | UUID | 필수, **악보 전체에서** 겹치지 않음 | 거절 | 1 | iOS 1.0.0 |
| `beat` | 수 | 필수, 0 이상, 곡 전체 박 수 미만(2장). 한 파트 안에서 같은 값 두 번 금지(7.3). 정밀도 6장 | 거절 | 1 | iOS 1.0.0 |
| `velocity` | 수 | 필수, 0~1. 관례: 보통 0.75, 강세 1, 약타 0.35. 0이면 소리가 나지 않지만 판정할 음표로 남는다 — 쉼표 대신 쓰지 않는다(SHOULD NOT) | 거절 | 1 | iOS 1.0.0 |
| `isAccent` | 참/거짓 | 필수. 강세 기호(>, ^)가 있으면 true. 앱은 강세 음색으로 바꾸고 세기를 그대로(1배), 강세가 아니면 0.75배로 낸다 | 거절 | 1 | iOS 1.0.0 |
| `expression` | 묶음 | 4.4. 하나라도 있으면 최소 버전 2 | 주법 없음 | 2 | iOS 1.0.0 |
| `ext` | 묶음 | 8장 | 없음 | 1 | 1.0.2 다음 판 |

쉼표는 쓰지 않는다(음표가 없는 자리가 쉼표다). 붙임줄로 이어진 뒤 음은 새로 치지 않으므로 `notes`에 넣지 않는다(MUST NOT).

### 4.4 주법 `notes[].expression`

원본에 적힌 것만 쓴다(MUST NOT 추측). 칸이 없으면 "적혀 있지 않음"이다.

| 칸 | 형식 | 규칙 |
|---|---|---|
| `roll` | 글자 | `buzz`(버즈 롤, z 또는 줄기의 사선). `durationBeats` 필수. 같은 위치에 다른 음표가 없어야 하고, 시작 + 길이가 그 파트의 다음 음표 위치(마지막이면 곡 끝)를 넘지 않는다(허용 오차 0.000001). 딱 맞닿는 것(예: beat 3 + 길이 1 = 다음 음표 beat 4)은 허용 |
| `durationBeats` | 수 | 1/64(0.015625) 이상, 곡 길이 이하, 시작 + 길이 ≤ 곡 끝 + 0.000001 |
| `hand` | 글자 | `right`·`left`(R/L 표시) |
| `head` | 글자 | `normal`·`cross`(X)·`doubleHead`(겹친 머리, 그 파트 판정 보류)·`circleX`(선언 필요)·`invertedTriangle`(선언 필요). 모양에서 주법·음색을 추론하지 않는다 |
| `staffPosition` | 글자 | `upper`·`lower`. 두 줄 악기의 위·아래 줄. 아고고에서는 벨을 고른다(`upper`·없음 = 높은 벨, `lower` = 낮은 벨) |
| `auxiliary` | 글자 | `beforeUnresolved`·`afterUnresolved`(뜻을 정하지 못한 작은 보조음, 그 파트 판정 보류) |
| `isGhost` | 참/거짓 | 괄호 친 약한 음 |
| `sourceMark` | 글자 | 120자 이하. 뜻을 모르는 인쇄 기호의 설명(뜻을 지어내지 않는다) |
| `surdoTechnique` | 글자 | `harmonics`(배음 강조)·`muffle`(근음 강조), 북 주법 |
| `ext` | 묶음 | 8.3의 `expression.ext.head`, 8.3.1의 `expression.ext.technique` |

모든 칸은 iOS 1.0.0부터(`ext`만 1.0.2 다음 판). 모르는 enum 값(예: 새 `head`)은 출시된 앱이 **파일을 읽지 못해** 거절한다. 새 값은 8장 방식으로만 더한다.

### 4.5 박자표 `notatedMeter`와 구간 `timingSections`

- `notatedMeter` = `{"numerator": 1~32, "denominator": 2|4|8|16}`. `numerator × 4 ÷ denominator`가 `beatsPerBar`와 같아야 한다(MUST). 원래 인쇄된 박자표다. 3/4를 6/8로 추측해 바꾸지 않는다.
- `timingSections[]` = `{"startBar", "barCount", "notatedMeter", "bpm"}`. 박자나 템포가 중간에 바뀔 때만 쓴다(1~32개).
  - 첫 구간은 `startBar` 0이고, 구간마다 앞 구간 끝에서 바로 이어진다(빈틈·겹침 없음, `startBar`는 0부터 센 마디 번호).
  - 구간 `barCount`(1 이상)의 합 = 맨 위 `barCount`.
  - 구간 마디 길이(`numerator × 4 ÷ denominator`)는 정수 2~12, `bpm`은 40~200.
  - 첫 구간의 마디 길이 = `beatsPerBar`, 첫 구간 `bpm` = 맨 위 `bpm`, 맨 위 `notatedMeter`가 있으면 첫 구간 박자표와 같다.

### 4.6 앱이 관리하는 칸

`sourceFileName`·`catalogSourceIDs`·`sourceReferences`·`sourceRanges`·`download`·`sourceCatalogAddresses`는 기기 안 원본 파일·목록 연결이고, `collection`(폴더)·`composition`(이어 붙인 연습 구성)·`publisherName`·`sharing`(보낸 사람)은 앱이 만든다. 외부 writer는 이 칸을 쓰지 않는다(MUST NOT). 앱은 파일로 내보낼 때 기기 안 칸을 지우고, 가져올 때 `sourceRanges`를 버린다. 이 칸들의 세부 규칙은 이 스펙의 범위 밖이다(형식이 틀리면 앱이 거절할 수 있다).

### 4.7 명시 기보 `notation` (formatVersion 4, `notation-v1`)

기보는 **화면 표시용**이다. 소리와 판정은 언제나 `tracks[].notes`가 기준이고, 기보는 그 시각을 읽기만 한다. 구조의 전체 목록은 스키마의 `$defs.notation`.

- `notation = {"version": 1, "source": "authored"|"onsetAdapter", "parts": [...]}`. 외부 writer는 `authored`를 쓴다(`onsetAdapter`는 앱이 옛 악보에 붙이는 자동 배치).
- `parts[]` = `{"trackID", "measures"}`. 파트 수 = `tracks` 수, `trackID`가 `tracks[].id`와 하나씩 짝(MUST).
- `measures[]` = `{"id", "barIndex", "meter", "bpm", "elements"}`. `meter`는 `notatedMeter`와 같은 모양 `{"numerator", "denominator"}`이다. 마디 수 = `barCount`, `barIndex`는 0부터 차례로, `meter`는 그 마디의 박자표(4.5로 계산한 값과 같음), `bpm`은 그 마디의 bpm(구간이 없으면 모든 마디·파트가 같은 값, 구간이 있으면 그 구간 bpm). 요소가 1개 이상.
- `elements[]` = `{"id", "kind": "note"|"rest", "onset", "duration", "value", "dots", ...}`.
  - `onset`·`duration`은 **유리수** `{"numerator", "denominator"}`(마디 시작부터 센 박). `numerator` 0~1,000,000, `denominator` 1~65,536.
  - `onset`은 바로 앞 요소의 끝과 같다(첫 요소는 0). 요소 길이 합 = 마디 길이(쉼표 포함, MUST).
  - `duration` = 음가(`value`: `whole` 4·`half` 2·`quarter` 1·`eighth` 1/2·`sixteenth` 1/4·`thirtySecond` 1/8·`sixtyFourth` 1/16) × 점(`dots` 0~2: 1, 3/2, 7/4) × 잇단음표 비율(`tuplet`이 있으면 `normal ÷ actual`). 기약분수로 비교한다.
  - `tuplet = {"groupID", "actual" 2~9, "normal" 1~8}`(actual ≠ normal). 같은 `groupID` 요소는 정확히 `actual`개, 같은 음가·점, 이어져 있다.
  - `beamGroup`(UUID): 같은 값의 요소는 한 마디 안에서 이어진 2개 이상이고 모두 8분음표 이하.
  - 치는 음표(`kind: note`, `tieFrom` 없음)는 `noteID`가 `tracks[].notes[].id` 하나와 짝이다. 기보 위치(마디 시작 + `onset`)와 그 음표의 `beat` 차이는 0.000001 이하(6장).
  - 붙임줄로 이어진 음(`tieFrom` = 앞 음표 요소의 `id`)은 `noteID`가 없고, 앞 음표의 끝에서 바로 시작한다. 한 음에서 붙임줄은 하나다.
  - 쉼표도 `id`·`kind`·`onset`·`duration`·`value`·`dots`를 모두 쓴다(MUST, 쉼표는 `dots: 0`). 쉼표는 `noteID`·`tieFrom`·`beamGroup`이 없다. `isMeasureRest: true`는 마디 전체를 채우는 온쉼표 기호(`onset` 0, `value: whole`, `dots` 0, 잇단음표 없음, `duration` = 마디 길이)다.
  - 마디·요소·묶음의 ID는 악보 전체에서 서로 겹치지 않는다.
- 다성(한 파트에 두 성부)·중첩 잇단음표는 지원하지 않는다.
- 완성 예: 4분음표·8분 셋잇단·쉼표가 든 한 마디는 [conformance/v4/accept/triplet-six-decimals.json](conformance/v4/accept/triplet-six-decimals.json), 기본 모양은 [basic.json](conformance/v4/accept/basic.json).

### 4.8 인쇄 반복 `printedRepeats` (formatVersion 4, `printed-bar-repeats-v1`)

인쇄된 반복 기호와 연습 계획을 펼친 재생과 함께 보존한다. 맨 위 `tracks`·`notation`·`barCount`는 **펼친 재생 순서**이고, `printedRepeats.source`가 인쇄 정본, `marks`가 원문 기호, `plan`이 연습 총횟수, `bars`·`elements`가 펼친 마디·요소와 인쇄 마디·요소의 방문 연결이다. 칸 전체는 스키마 `$defs.printedRepeats`. 안쪽에는 모르는 칸이나 `null`을 둘 수 없다(MUST NOT). 방문 연결은 인쇄 정본과 계획으로 다시 계산한 값과 같아야 하므로 손으로 쓰지 말고 앱 저장소의 반복 컴파일러로 만든다(SHOULD). 원문의 "X3"이나 횟수 없는 도돌이표의 뜻을 추측하지 않는다 — 뜻을 확인하지 못했으면 `countMeaning: "unconfirmed"`·`countBasis: "practiceArrangement"`로 연습 계획임을 밝힌다.

### 4.9 공유 봉투

앱이 「파일로 내보내기」로 만드는 파일은 악보를 봉투에 싼다: `{"format": "na-batucada.score"|"na-batucada.grid-score", "scoreSchemaVersion": 1~4, "score": {악보}}`. 기보 악보는 `na-batucada.score` 4, 구간·북 구분이 있는 격자 악보는 `na-batucada.grid-score` 3·4로 싸서 그 칸을 모르는 앱이 조용히 버리지 않고 거절하게 한다. Reader는 봉투가 있으면 `score`를 읽고, 악보의 `formatVersion`이 봉투의 `scoreSchemaVersion`보다 크면 거절한다(MUST). 외부 writer는 봉투 없이 악보만 써도 된다(MAY).

## 5. 해석 — reader가 계산하는 것

[적합성 묶음](conformance/README.md)의 `expected.json`이 아래 값을 파일마다 적어 둔다(앱 코드가 계산).

1. **마디표**: 구간이 없으면 `barCount`개 마디가 모두 `beatsPerBar` 박, `bpm`. 있으면 구간을 차례로 펼친다. 마디 시작 박 = 앞 마디 길이의 합. 곡 전체 박 수(`totalQuarters`) = 모든 마디 길이의 합.
2. **초**: 구간이 없으면 `beat × 60 ÷ bpm`. 구간이 있으면 그 음표가 속한 마디의 `시작 초 + (beat − 마디 시작 박) × 60 ÷ 그 마디 bpm`. 마디 시작 초는 앞 마디들의 `길이 × 60 ÷ bpm` 합. 곡 길이(`durationSeconds`)도 같다. 예: 4/4·100으로 2마디(4.8초) → 2/4·80으로 1마디(1.5초) → 12/8·180으로 1마디(2초) = 8.3초.
3. **소리를 놓는 위치**: 앱은 위 초를 24,000 Hz 표본 위치로 **한 번** 반올림(0.5는 0에서 먼 쪽)해 소리를 놓는다(`frame24k`). 박을 여러 번 더해 가며 반올림하지 않는다.
4. **음표 순서**: 파일 순서와 상관없이 `beat` 순으로 친다.
5. **세기·강세**: 4.3의 `velocity`·`isAccent`.
6. **실제 소리·머리·주법**. 8.3의 대체 규칙으로 소리·머리(`effectiveSound`·`effectiveHead`)를 정하고, 그 소리에 맞는 주법을 8.3.1에 따라 정한다. 단순화가 하나라도 있으면 악보 전체가 「단순화됨」(`simplified`)이고 앱은 재생 전에 한 줄로 알린다.
7. **기보**: 표시만. 소리·판정·위치 계산에 쓰지 않는다.
8. **판정 보류**: `head: doubleHead`나 `auxiliary`가 있는 음이 하나라도 있는 파트는 앱이 그 파트의 타격 판정을 하지 않는다(소리는 낸다).

## 6. 수의 정밀도

- **같은 위치 판정은 정확히 같은 수다.** 한 파트에서 `4.333`과 `4.333333`은 다른 위치(두 번 침)이고, `4.333333`이 두 번이면 같은 위치(거절)다. 그래서 같은 위치는 같은 소수 표기로 쓴다(MUST).
- **허용 오차 0.000001(4분음표 단위)** 은 세 곳에만 있다: 기보 위치와 `beat`의 대응(4.7), 롤 끝 ≤ 다음 음표, `durationBeats` 끝 ≤ 곡 끝. 그 밖(위치 범위, 마디 경계, 중복)은 정확히 비교한다. 앱 편집기가 화면 터치를 음표에 맞출 때 쓰는 0.001은 화면 동작이고 파일 판정과 상관없다.
- **나누어떨어지지 않는 위치(셋잇단 등)는 소수 6자리 이상, 가장 가까운 값으로 반올림해 쓴다(SHOULD; 기보가 있으면 MUST).** 관례: 4분음표 셋잇단 시작 + 0, 0.333333, 0.666667. 2박 셋잇단 시작 + 0, 0.666667, 1.333333. 6자리 반올림 오차(최대 0.0000005)는 0.000001 안이지만, 5자리(`5.33333`, 오차 0.0000033)는 기보 onset `16/3`과 맞지 않아 거절된다(적합성 사례 `v4/reject/triplet-five-decimals`). 전체 자릿수(`5.333333333333333`)를 써도 된다(MAY).
- 기보 없는 격자 악보는 소수 자릿수 때문에 거절되지 않는다. 다만 0.001박은 bpm 100에서 0.6밀리초라 들리는 차이는 없다.
- 위치·길이를 계산하는 writer는 유리수(분수)로 계산하고 마지막에 한 번만 소수로 바꾼다(SHOULD). 기보의 `onset`·`duration`은 유리수 그대로 쓴다.

## 7. 검증 규칙

### 7.1 구조(스키마로 검사할 수 있는 것)

칸 이름·형식·필수 여부·값 범위·enum은 [score.schema.json](../schema/score.schema.json)이 정한다. 스키마의 조건문(`allOf`)은 형식 버전별로 못 쓰는 칸과 원형 X·역삼각형·아고고·인쇄 반복의 선언↔사용 일치를 담는다. 스키마는 앱보다 엄격하지 않게 만든다 — 예외: `ext`가 `{ }` 묶음이 아니면 스키마는 거절하지만 앱은 그 `ext`를 없는 것으로 보고 받는다(8.1).

### 7.2 의미 규칙(코드)

거절 이유 코드는 앱 「가져오기」 화면 진단, 앱 저장소의 Swift 검증기 출력, 키트의 Node 검사기(12장)가 같은 이름을 쓴다. 적합성 묶음의 거절 사례 `rule`도 이 코드다.

| 코드 | 규칙 |
|---|---|
| `syntax` | JSON 문법(2장) |
| `notObject` | 파일 맨 바깥이 `{ }` 악보 하나 |
| `envelope` | 봉투의 `format`·`scoreSchemaVersion`(4.9) |
| `missing`·`type`·`uuid`·`enum`·`entry` | 필수 칸 없음 / 형식(숫자 칸에 `"2"` 글자 등) / ID 모양 / 허용되지 않은 값 / 목록 칸이 `{ }`가 아님 |
| `formatVersion`·`formatVersion4`·`formatVersionLow` | 1~4 / 4인데 `notation` 없음 / 쓰는 칸보다 낮은 버전(3.1) |
| `featureUnknown`·`featureTooMany`·`featureDuplicate` | 모르는 기능 / 16개 초과 / 같은 기능 두 번(파일 가져오기만, 7.3) |
| `featureMissing`·`featureUnused` | 쓰는데 선언 없음 / 선언했는데 쓰지 않음(3.2 양방향 4개) |
| `title`·`bpm`·`beatsPerBar`·`barCount`·`reviewNote`·`name`·`notationNote`·`sourceMark` | 4장 범위 |
| `meterRange`·`meterMismatch` | 박자표 값 범위 / `numerator × 4 ÷ denominator ≠ beatsPerBar` |
| `timingSections` | 4.5의 구간 규칙 |
| `duration` | 곡 길이 180초 초과 |
| `trackCount`·`duplicatePartID` | 파트 1~16개 / 파트 id 겹침 |
| `beatRange`·`velocity`·`duplicateNoteID`·`noteCount` | 위치 범위 / 세기 0~1 / 음표 id 겹침 / 음표 8,192개 초과 |
| `duplicatePosition` | 한 파트 안 같은 `beat`(7.3) |
| `durationRange`·`rollDuration`·`rollOverlap` | 4.4의 `durationBeats`·롤 규칙 |
| `notation` | 4.7의 기보 규칙(파트 짝, 마디 순서·박자표·bpm, 음가 합, 유리수 범위, 붙임줄, 잇단음표, 빔, 위치 대응, ID 겹침) |
| `printedRepeats` | 4.8(인쇄 반복은 v4 + 기보, 마크와 계획의 짝, 횟수 규칙, 인쇄 정본, 방문 연결) |

### 7.3 받는 경로마다 다른 규칙

기기 보관함에 이미 있는 악보는 조용히 사라지지 않도록 아래 두 규칙으로 거절하지 않는다. 새로 받을 때는 이렇게 본다. 배포하는 악보는 나중에 파일로 다시 퍼지므로 writer는 두 규칙을 모두 지킨다(MUST).

| 코드 | 파일 가져오기 | 목록에서 받기 |
|---|---|---|
| `duplicatePosition`: 한 파트 안에서 같은 `beat` 두 번 | 거절 | 거절 |
| `featureDuplicate`: 같은 기능 id를 두 번 선언 | 거절 | 보지 않음 |

출시된 iOS 앱의 파일 가져오기는 같은 위치 중복을 1.0.0부터, 같은 기능 두 번 선언을 1.0.2부터 거절했다.

### 7.4 두 앱에서 모두 열리게 하려면

- `notation-v1`은 `notation`이 있을 때만, 그리고 있으면 반드시 선언한다(writer MUST). Reader는 이 일치를 검사하지 않고 받으며(MUST NOT 거절), 받은 선언은 고치지 않고 그대로 둔다 — 출시된 iOS 앱이 처음부터 이렇게 받았고, Android도 같게 맞췄다(2026-11-27, 적합성 묶음 `v2/accept/notation-feature-without-notation`·`v4/accept/notation-undeclared`). 두 앱이 내보내는 파일은 언제나 이 규칙을 지킨다. 검사기는 어긋나면 경고(`notationFeature`)만 한다.
- 격자 악보(기보 없음)의 `requiredFeatures`에는 `timing-sections-v1`·`note-expression-v1`·`circle-x-notehead-v1`·`agogo-sound-v1`·`inverted-triangle-notehead-v1`만 쓴다(SHOULD).

## 8. 앞으로의 호환과 확장

### 8.1 모르는 칸과 `ext`

- 출시된 앱은 **모르는 칸을 조용히 무시한다.** 그래서 칸 이름 오타(`isAccented`, expression `ghost`)는 오류 없이 그 정보가 사라진다. Writer는 이 문서의 칸 이름만 쓴다(MUST). 1.0.2 다음 판부터 앱은 무시한 칸을 「가져오기 확인」에 비슷한 이름과 함께 알린다(가져오기는 막지 않는다).
- 새 정보는 **`ext` 안에만** 둔다(MUST). `ext`는 맨 위·`tracks[]`·`notes[]`·`expression` 네 곳에만 둘 수 있는 `{ }` 묶음이다. 그 밖의 새 칸은 오타로 취급된다.
- `ext`는 `formatVersion`과 상관없이(1~4, 칸 없음) 쓸 수 있고 최소 버전을 올리지 않는다. 단, `expression` 안의 `ext`는 `expression` 자체가 최소 버전 2를 요구한다(3.1).
- `ext`가 `{ }`가 아니면(글자·숫자·목록) reader는 거절하지 않고 없는 것으로 본다(SHOULD — 출시된 앱이 받는 파일을 새 앱이 거절하면 호환 회귀다).
- Reader는 `ext`를 해석하지 못해도 **받은 그대로 저장·복제·내보내기에서 보존한다**(SHOULD). 옛 앱(iOS 1.0.2 이하)을 거친 파일에서는 `ext`가 빠지고 대체값만 남는다.

### 8.2 `ext.features` — 파일이 쓰는 기능 이름

맨 위 `ext.features = [{"id": "<기능 id>", "label": {"ko": "…", "en": "…"}}]`. 이 파일이 쓰는 기능(필수 기능 포함)을 사람이 읽을 이름과 함께 밝힌다. `label`의 `ko`·`en`은 둘 다 선택(1~80자)이고, 화면에 그대로 보이는 이름이라 따옴표·「」 같은 인용 부호 없이 쓴다(예: `"쿠이카 소리"`). 모양이 틀린 항목은 무시한다. 앱(1.0.2 다음 판)은 모르는 id를 설정 「앱 업데이트」에 이 이름으로 보인다. 대체 가능 등급 기능을 쓰는 파일은 여기에 이름을 싣는다(SHOULD).

### 8.3 대체 재생: `tracks[].ext.sound`, `expression.ext.head`

```json
{"sound": "caixa", "ext": {"sound": {"id": "cuica-v1", "fallback": ["timbau", "caixa"]}}}
```

- 옛 칸(`sound`, `expression.head`)에는 옛 앱이 아는 값을 둔다(MUST, `head`는 없어도 된다). 옛 앱은 `ext`를 무시하고 옛 칸으로 재생한다.
- 실제로 쓰는 값: `id`를 알면 `id`, 아니면 `fallback`에서 앞에서부터 아는 첫 값, 그것도 없으면 옛 칸 값. 값은 대소문자를 구분한다. 옛 칸 값은 어차피 마지막에 쓰이므로 `fallback` 끝에 다시 넣지 않아도 되고, 넣어도 결과가 같다.
- 앱이 아는 값: 소리는 4.2의 6개(+ 앞으로 추가될 확장 소리), 머리는 4.4의 5개(+ 확장 머리). 지금 확장 소리·머리는 없다.
- 모양이 틀린 요청(묶음이 아님, `id`가 비었거나 글자가 아님, `fallback`이 글자 목록이 아님)은 없는 것으로 본다. 거절하지 않고 단순화로도 치지 않는다.
- 「단순화됨」 = 글자 `id`가 있는 요청인데 실제로 쓰는 값이 그 `id`가 아니다.
- 기능 선언(3.2)은 **저장된 옛 칸에만** 걸린다. `ext.sound`로 아고고를 요청한 `caixa` 파트는 `agogo-sound-v1`을 선언하지 않는다. Reader는 대체로 정한 값으로 재생용 사본을 만들고, 저장된 파일은 바꾸지 않는다(MUST NOT).
- 사용자가 편집기에서 그 값을 직접 고르면 앱은 그 요청을 `ext`에서 지운다.

#### 8.3.1 주법별 소리 (`expression.ext.technique`, `technique-sounds-v1`)

`tracks[].notes[].expression.ext.technique`는 `ext.sound`·`ext.head`와 같은 모양이다. `id`는 비어 있지 않은 글자이고 `fallback`은 선택인 글자 목록이다. `expression`을 쓰므로 최소 `formatVersion`은 2다.

```json
{"expression": {"ext": {"technique": {"id": "rimshot", "fallback": ["slap"]}}}}
```

| id | 적용할 수 있는 파트 소리(`ext.sound` 해석 뒤) | 뜻 |
|---|---|---|
| `rimshot` | `repique`, `caixa` | 채가 가죽과 테두리를 동시에 친다 |
| `muted` | `marcacao`, `fundo` | 손으로 가죽을 누른 채 새로 친다(abafado). `surdoTechnique: "muffle"`은 근음을 강조하는 별도 주법이다 |
| `slap` | `timbau` | 손바닥 슬랩(tapa) |

값은 대소문자를 구분한다. 이 판에서 `agogo`에 적용할 주법별 소리는 없다. 높고 낮은 벨은 `staffPosition`으로 고른다.

Reader는 파트에서 실제로 쓸 소리를 먼저 정한다. `id`를 알고 그 소리에 적용할 수 있으면 `id`를 쓴다. 아니면 `fallback`의 앞에서부터 같은 조건에 맞는 첫 값을 쓴다. 쓸 값이 없으면 기본 타격으로 재생한다. 요청이 묶음이 아니거나, `id`가 비었거나 글자가 아니거나, `fallback`이 있는데 글자 목록이 아니면 요청 전체를 없는 것으로 본다. 이 경우 악보를 받고 단순화로 세지 않는다.

- 모양이 맞는 요청에서 실제로 쓴 주법이 요청한 `id`와 다르면 「단순화됨」이다. 기존 보관함 표시와 악보를 연 뒤 한 줄 안내에 합산한다.
- 같은 음표에 `roll: "buzz"`가 있으면 기본 버즈를 재생하고, 모양이 맞는 주법 요청은 단순화로 센다.
- 실제로 쓸 주법이 `muted`이면 그 음표의 `surdoTechnique`을 무시한다. 이것만으로는 단순화로 세지 않는다. `isGhost`·`velocity`·`isAccent` 세기는 기존과 같은 방식으로 주법 소리에 적용한다.
- 이렇게 정한 값은 재생용 사본에만 적용한다. 저장된 파일을 바꾸지 않는다(MUST NOT).

앱은 팔레트(녹음 비교·합성 타악기·저음 피아노)의 기본 음색을 정해진 방식으로 가공하고 피크를 제한한다. `rimshot`에는 같은 입력에서 항상 같은 짧은 고역 클릭을 더하고 기본 타격과 같은 표본에서 시작한다. `muted`에는 빠른 감쇠를 적용한다. `slap`은 감쇠와 고역 성분으로 기본 팀바우보다 짧고 밝게 만든다. 새 주법 녹음이나 내려받기가 필요 없다. 두 앱은 같은 식과 Float 연산 순서를 쓴다.

- Writer는 `technique-sounds-v1`을 `requiredFeatures`에 넣지 않는다(MUST NOT). 맨 위 `ext.features`에 아래 항목을 싣는다(SHOULD).
- 편집기는 파트에 적용할 수 있는 주법만 고르게 한다(MUST). 주법을 고르면 `{"id": "rimshot"}`처럼 `fallback` 없이 쓰고, 맨 위 기능 항목이 없으면 추가한다. 기본 타격으로 되돌리면 `expression.ext.technique`만 지우고 빈 `ext`는 없앤다. 다른 확장 정보는 보존한다. 주법이 적힌 음표가 하나도 남지 않으면 맨 위 기능 항목도 지운다.

```json
{"ext": {"features": [{"id": "technique-sounds-v1", "label": {"ko": "주법별 소리", "en": "Technique sounds"}}]}}
```

지원 앱은 iOS 1.0.2 다음 판과 이 기능을 지원하는 Android 판이다. iOS 1.0.0·1.0.2와 이 기능을 모르는 Android 출시판도 파일을 연다. `ext`를 무시하고 기본 타격으로 재생하며, 이미 적힌 롤·북 주법 등은 옛 규칙을 따른다. 지원 앱이 배포된 뒤 목록에 올린다(8.5-4).

### 8.4 모르는 버전·기능을 만난 reader

- 모르는 `formatVersion`, 모르는 `requiredFeatures` id, 모르는 봉투 `format`이면 **거절하고 "앱 업데이트가 필요하다"고 안내한다**(MUST). 조용히 일부만 재생하지 않는다.
- 거절한 파일의 **원래 바이트를 바꾸지 않고 보존한다**(SHOULD — 앱은 실패한 JSON도 원본 보관함에 그대로 둔다). 정규화해 덮어쓰지 않는다. 이미 가진 정상 악보·목록 캐시를 덮어쓰지 않는다(MUST NOT).
- 모르는 enum 값은 출시된 앱(1.0.2 이하)에서 읽기 실패로 거절된다. 그래서 새 값은 `requiredFeatures`(필수) 또는 `ext`(대체 가능)로만 더한다.

### 8.5 스펙을 바꿀 때(writer·스펙 작성자)

1. 기존 칸의 뜻을 바꾸지 않는다. enum 값·기능 id를 다른 뜻으로 재사용하지 않는다(뜻이 바뀌면 `-v2`).
2. 새 정보는 A → B → C 순서로 가장 약한 등급부터 검토한다.
3. 대체 가능 등급 기능은 대체값·하위 호환판 없이 내놓지 않는다.
4. 새 기능 악보는 그 기능을 읽는 앱이 배포된 뒤 목록에 올린다. 주법별 소리도 이 게시 시점을 따른다.
5. `formatVersion`은 구조 전체가 바뀔 때만 올린다.

### 8.6 `ext.attribution` — 권리 표기 (2026-11-28)

맨 위 `ext.attribution`은 이 악보의 권리를 누가 가졌는지 적는 묶음이다. 무시 가능 등급(A)이라 `requiredFeatures`를 쓰지 않고, 출시된 앱은 `ext`째로 무시한다(`make compat-matrix` 탐침 `probe/ext-attribution`).

```json
{"ext": {"attribution": {"composer": "작곡한 사람", "arranger": "편곡한 사람", "source": "출처(책·원본 악보)",
  "copyright": "© 2026 권리자", "license": "CC-BY-4.0", "url": "https://…", "note": "허락 근거 등 메모"}}}
```

- 칸은 모두 선택이고 글자다. 앞뒤 공백을 뺀 1~200자(`url`은 500자 이하, `https://`만).
- `license`는 아래 값만 쓴다. 없으면 "모름"이다.
  - 공개해도 되는 값: `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `permission-granted`(권리자에게 허락을 받음 — `note`에 근거를 적는다, SHOULD).
  - 공개하면 안 되는 값: `private-use`(개인·팀 안에서만), `all-rights-reserved`(모든 권리 보유).
- Writer는 원본에 인쇄된 이름·표기를 그대로 옮기고 지어내지 않는다(MUST NOT). 확인하지 못한 칸은 비워 둔다.
- Reader는 모양이 틀린 칸(글자가 아님, 빈 글자, 너무 김, `https`가 아닌 주소, 모르는 `license` 값, 모르는 칸)만 버린다. 그 때문에 악보를 거절하지 않는다(MUST NOT). `attribution`이 `{ }`가 아니면 없는 것으로 본다. 다른 `ext`처럼 받은 그대로 보존한다(8.1).
- **이 표기는 권리자를 밝힐 뿐 허락을 증명하지 않는다.** `license`가 공개용이라고 적혀 있어도 그 말이 참인지는 파일이 보장하지 않는다(파일 지문 SHA-256도 바이트가 바뀌지 않았다는 것만 보인다).
- 목록 도구(키트 `tools/build.mjs`)는 이 칸과 `release.json`의 `attribution` 기본값으로 권리 요약을 보이고, 공개 저장소에는 공개용 `license`가 있는 악보·원본만 올린다. 도구는 이 칸을 악보 바이트에 넣거나 고치지 않는다(지문이 바뀌지 않게). Node 검사기는 모양이 틀린 칸을 경고(`attributionIgnored`)로만 알린다.

## 9. 목록 `catalog.json`

구조는 [catalog.schema.json](../schema/catalog.schema.json). 목록은 1 MiB 이하, 항목 2,000개 이하.

| 칸 | 형식 | 규칙 | 앱 |
|---|---|---|---|
| `catalogVersion` | 정수 | 1 또는 2. 다른 값이면 목록 전체가 「앱 업데이트 필요」 | iOS 1.0.0 |
| `entries[]` | 목록 | 아래 | iOS 1.0.0 |
| `publisher` | 묶음 | 선택. `name`(필수, 공백을 뺀 1~60자, 제어 문자 없음), `homepage`(HTTPS), `markURL`+`markSHA256`(함께, 목록과 같은 출처, 512 KiB 이하 PNG/JPEG). 틀리면 그 값(또는 게시자 정보 전체)만 버리고 목록은 받는다 | iOS 1.0.0 |

항목 `entries[]`:

| 칸 | 형식 | 규칙 |
|---|---|---|
| `id` | UUID | 필수, 목록 안에서 겹치지 않음. 같은 곡의 새 판은 같은 id를 쓴다 |
| `collection` | 묶음 | 필수 `{"repertoire", "version"}`, 둘 다 비어 있지 않은 1~120자(곡 묶음·판본 이름, 표시용) |
| `title` | 글자 | 필수, 비어 있지 않은 1~120자 |
| `scoreSchemaVersion` | 정수 | 필수, 1 이상. 악보는 그 파일의 `formatVersion`, 원본은 1. 앱이 모르는 번호면 받기 전에 「앱 업데이트 필요」. 받은 파일의 `formatVersion`이 이보다 크거나, `timingSections`가 있는데 3 미만이면 거절 |
| `url` | 글자 | 필수, `https://`, 아이디·비밀번호 없음. 목록과 다른 호스트여도 된다 |
| `sha256` | 글자 | 필수, 소문자 16진수 64자. 받은 바이트와 같아야 한다. 다르면 다른 판으로 따로 받는다 |
| `kind` | 글자 | `score`(기본) 또는 `source`(원본 사진·PDF, `catalogVersion` 2만) |
| `needsReview` | 참/거짓 | 전사 초안 표시 |
| `sourceEntryIDs` | UUID 목록 | 이 악보의 원본 항목 id, 32개 이하, 겹치지 않음 |
| `updatedAt` | 글자 | 선택, `YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:MM:SS` + `Z`/`±HH:MM`. 못 읽으면 무시 |
| `variants` | 목록 | 선택, 아래(1.0.2 다음 판부터 읽음, 옛 앱은 무시) |

받기 규칙(reader MUST): 목록 주소는 query·fragment·사용자 정보가 없는 HTTPS다. **리디렉트를 따르지 않는다.** 받은 바이트의 SHA-256을 `sha256`과 대조한 뒤에만 보관한다. 접근 키(bearer)는 그 키를 받은 목록과 **같은 출처**의 요청에만 싣는다. 파일은 20 MiB 이하. 목록과 파일 선언이 충돌하면(위 `scoreSchemaVersion` 규칙) 재생하지 않는다. 해시는 무결성만 보증하고 만든 사람이나 허락을 증명하지 않는다.

### 9.1 `variants` — 받기 전에 판 고르기

```json
{"id": "…", "url": "https://HOST/scores/<compat>.json", "sha256": "<compat>", "scoreSchemaVersion": 4,
 "variants": [{"requires": ["notation-v1", "new-feature-v1"], "url": "https://HOST/scores/<full>.json",
               "sha256": "<full>", "scoreSchemaVersion": 4,
               "features": [{"id": "new-feature-v1", "label": {"ko": "…", "en": "…"}}]}]}
```

- 항목 자체(`url`·`sha256`·`scoreSchemaVersion`)는 **옛 앱도 여는 하위 호환판**이어야 한다(MUST). 새 기능판은 `variants`에 싣는다.
- 판 모양: `requires` 1~16개(공백을 뺀 1~80자, 겹치지 않음), `url`은 항목과 같은 규칙, `sha256`, `scoreSchemaVersion` 1 이상, 선택 `features`(8.2와 같은 이름표). 모양이 틀린 판은 **그 판만** 무시한다. 배열이 아니면 없는 것으로, 앞 8칸만 본다. 원본 항목은 판을 쓰지 않는다.
- 고르기: 쓸 수 있는 판(`requires`를 모두 알고 `scoreSchemaVersion`을 지원) 중 `requires`가 가장 많은 것, 같으면 앞의 것. 없으면 항목 자체. 항목 자체나 판 하나라도 쓸 수 있으면 받을 수 있는 항목이다.
- 고른 파일의 `sha256`이 판(revision)이고 항목 id는 그대로다.

## 10. 구현자 체크리스트

Reader:

- [ ] BOM·끝 쉼표를 받고 주석은 거절한다. 봉투가 있으면 `score`를 읽는다.
- [ ] `requiredFeatures`를 다른 칸보다 먼저 보고 모르는 id면 업데이트 안내와 함께 거절한다. 원래 바이트를 보존한다.
- [ ] 필수 칸·형식·범위(4장)와 7.2의 의미 규칙을 모두 본다. 파일 가져오기면 7.3도 본다.
- [ ] 모르는 칸은 무시하고(알려 주면 더 좋다), `ext`는 보존한다. `ext`가 `{ }`가 아니어도 거절하지 않는다.
- [ ] 마디표·초를 5장대로 계산한다(구간마다 그 bpm, 표본 위치는 한 번만 반올림).
- [ ] 소리·머리는 8.3, 주법은 8.3.1의 대체 규칙으로 정하고 「단순화됨」을 알린다. 저장 파일은 바꾸지 않는다.
- [ ] 기보는 표시만 하고 소리·판정은 `tracks[].notes`로 한다.
- [ ] 같은 위치는 정확히 비교하고, 허용 오차 0.000001은 6장의 세 곳에만 쓴다.
- [ ] 목록: HTTPS·리디렉트 거절·해시 대조·같은 출처 키·`variants` 고르기.
- [ ] [적합성 묶음](conformance/README.md)의 모든 accept를 받고 reject를 거절하며 `expected.json`의 해석 결과와 같다.

Writer:

- [ ] `formatVersion`을 쓰고, 쓰는 칸에 맞는 최소 버전 이상으로 둔다.
- [ ] 이 문서의 칸 이름만 쓴다. 새 정보는 `ext`에만.
- [ ] 기능 선언과 사용을 양방향으로 맞춘다(3.2, 7.4). 같은 기능을 두 번 쓰지 않는다.
- [ ] 주법별 소리는 그 파트에서 실제로 쓸 소리에 맞춰 쓰고 맨 위 `ext.features`에 이름을 싣는다(8.3.1).
- [ ] 모든 ID는 UUID이고, 음표 id는 악보 전체에서 서로 다르다.
- [ ] 한 파트 안에 같은 `beat`가 없다. 셋잇단은 소수 6자리 이상(기보가 있으면 반드시).
- [ ] 롤에는 `durationBeats`가 있고 다음 음표를 넘지 않는다.
- [ ] 곡 길이 180초·32마디·파트 16개·음표 8,192개 안이다.
- [ ] 앱이 관리하는 칸(4.6)을 쓰지 않는다.
- [ ] 키트의 Node 검사기(12장)로 확인하고 통과한 파일만 내놓는다.

## 11. AI 에이전트에게 줄 때

- **붙여 넣을 것**: 이 문서 전체(또는 최소 2·3·4·6·7장), 만들려는 형식 버전의 accept 예 1~2개(`conformance/v2/accept/ai-example.json`처럼 작은 것), 거절 예 1~2개와 그 `rule`. 기보(v4)를 만들게 하면 4.7과 `conformance/v4/accept/basic.json`을 함께 준다. 주법별 소리를 쓰게 하면 8.3.1과 [주법별 소리 사례](conformance/v2/accept/technique-sounds.json)도 준다. 이 사례에는 대체와 무시를 확인하는 시험용 값이 있다. 실제 악보에는 원문에 근거한 주법만 쓴다.
- **지시할 것**: "이 스펙의 칸 이름만 쓴다", "음표를 생략하지 않는다", "모르는 것은 지어내지 않고 reviewNote에 적는다", "셋잇단은 소수 6자리", "기능 선언과 사용을 맞춘다", "답하기 전에 10장 Writer 체크리스트를 하나씩 확인한다".
- **스스로 검사하게 할 것**: 에이전트가 명령을 실행할 수 있으면 `node tools/validate.mjs <파일>`(키트 폴더)을 돌려 `[통과]`가 나올 때까지 고치게 한다. 실행할 수 없으면 결과 JSON을 사람이 검사기에 넣고, 나온 이유 줄(`… [beatRange]`)을 그대로 에이전트에게 돌려준다. 이유 줄은 파트·마디·규칙 코드를 담고 있어 그대로 고칠 수 있다.
- **해석까지 맞는지 볼 때**: 같은 형식 버전의 accept 사례를 주고 "각 음표의 초를 5장대로 계산하라"고 한 뒤 `expected.json`의 `seconds`와 비교한다.
- 사진에서 악보를 옮기는 일반 사용자용 지시문(v2·v3만)은 사용 설명서의 「AI에 붙여 넣는 지시문」 쪽이다. 이 스펙의 부분집합이고 같은 규칙을 쉬운 말로 쓴다.

## 12. 적합성 묶음과 검사 도구

- **적합성 묶음** [conformance/](conformance/README.md): `v1/`~`v4/`·`catalog/`마다 `accept/`·`reject/` 파일과 `expected.json`(거절 `rule`, 앱이 계산한 해석 결과). 구현이 이 묶음과 같으면 그 형식 버전을 앱과 같게 읽는 것이다. iOS·Android 앱 코드가 모두 이 묶음으로 검사된다.
- **Node 의미 검사기**(팀 저장소 도구 묶음 `catalog kit`의 `tools/validate.mjs`, 설치할 것 없음, Node 24+): 악보·목록 파일을 앱의 파일 가져오기와 같게 판정하고 거절 이유를 `파트·마디: 규칙 [코드]` 줄로 보인다. `--json`으로 기계가 읽는 결과를 낸다. 인쇄 반복의 펼침·방문 연결과 앱이 관리하는 칸(4.6)의 세부는 보지 않고 경고만 한다.
- **Swift 검증기**(앱 저장소): 앱과 같은 소스로 빌드한 판정기(악보 파일은 파일 가져오기 판정). 앱 저장소의 `make catalog-json-validator`로 만들고, 실패한 파일마다 `<파일>: <이유> [코드]` 한 줄을 낸다. 인쇄 반복의 펼침·방문 연결도 앱 코드로 검사한다.

## 13. 변경 이력

| 날짜 | 바뀐 것 |
|---|---|
| 2026-11-29 | 8.3.1 주법별 소리(`technique-sounds-v1`, 대체 가능 등급) 추가. 적합성 묶음 v2와 출시 판 호환 표에 사례 추가 |
| 2026-11-28 | 8.6 `ext.attribution`(권리 표기, 무시 가능 등급) 추가: 칸·`license` 값·모양이 틀린 칸은 버리고 거절하지 않음·허락의 증거가 아님. 적합성 묶음 v2에 두 사례, 호환 표에 탐침 추가 |
| 2026-11-27 | 7.4: `notation-v1` 선언과 `notation`의 일치는 writer 규칙이고 reader(두 앱)는 검사하지 않고 받는다(Android 격자 가져오기를 출시된 iOS에 맞춤). 적합성 묶음에 두 사례 추가 |
| 2026-11-27 | AI 이해도 시험(아래 14장)에서 모델들이 확신하지 못한 곳을 분명히 함: 인쇄 템포 표기, `note-expression-v1` 선언, 롤 맞닿음, 기보 `meter` 모양·쉼표 칸, `ext`와 `formatVersion`, `ext.features` 이름표, `fallback`과 옛 칸 값 |
| 2026-11-27 | 처음 작성. formatVersion 1–4·catalogVersion 1–2, `ext`(보존·`features`·대체 재생), 목록 `variants`, 정밀도 규칙, 검증 규칙 코드, 적합성 묶음 |

## 14. AI 이해도 시험 (2026-11-27)

이 문서만 읽게 한 세 모델(Claude Haiku·Sonnet·Opus)에게 같은 과제 5개를 주고, 만든 파일을 앱 검증기·Node 검사기와 과제별 의미 검사로 채점했다. 과제: ① v2 강세·약타·롤·손·아고고 위아래 ② 박자·템포가 바뀌는 v3 ③ 12/8(점4분 = 80) ④ 새 소리(쿠이카)를 `ext.sound`·`ext.features`와 대체값으로 ⑤ 8분 셋잇단과 쉼표가 든 v4 명시 기보.

| 모델 | 앱이 받음 | 의미 검사 |
|---|---|---|
| Haiku | 5/5 | 26/26 |
| Sonnet | 5/5 | 26/26 |
| Opus | 5/5 | 26/26 |
| GPT(`gpt-6.2-sol`, Codex CLI, 2026-11-28) | 5/5 | 26/26 |

Claude가 아닌 모델(GPT)도 이 파일 하나만 읽고(다른 파일이 없는 폴더에서 실행) 같은 결과를 냈다. 네 모델 모두 이 문서만으로 v1~v4와 `ext` 대체 규칙을 맞게 썼다. 모델들이 "확신하지 못했다"고 한 곳은 13장 변경 이력의 첫 줄처럼 문서에 보탰다. 스펙을 크게 바꾸면 같은 시험을 다시 돌려 통과율을 비교한다(과제·채점 기준은 위 목록과 각 과제의 정답 위치·칸 값).

