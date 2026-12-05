# 악보 형식 적합성 묶음

[악보 파일 스펙](../SPEC.md)을 구현한 reader·writer가 앱과 같게 동작하는지 판단하는 시험지다. 형식 버전마다 **받아야 하는 파일**과 **거절해야 하는 파일**, 그리고 앱 코드가 계산한 **해석 결과**를 둔다.

## 폴더

| 폴더 | 담긴 것 |
|---|---|
| `v1/` | formatVersion 1: 타격 위치·세기·강세, `formatVersion` 없는 옛 파일, 모르는 칸·`ext` 무시 |
| `v2/` | formatVersion 2: `expression`·`notatedMeter`(6/8), AI 지시문 완성 예, `ext.sound`·`expression.ext.technique` 대체 재생 |
| `v3/` | formatVersion 3: `timingSections`(4/4 → 2/4 → 12/8, 템포 변화) |
| `v4/` | formatVersion 4: 명시 기보(쉼표·붙임줄·셋잇단), 원형 X, 아고고, 인쇄 반복, `expression.ext.head` 대체 |
| `catalog/` | 목록 `catalog.json`: catalogVersion 1·2, 원본 항목, `variants` 고르기 |

폴더마다 `accept/`(앱이 받는 파일), `reject/`(앱이 거절하는 파일, 규칙 하나만 어김), `expected.json`(사례 목록)이 있다.

## `expected.json`

```json
{"description": "…", "cases": [
  {"name": "reject/beat-at-end", "file": "reject/beat-at-end.json", "why": "…", "rule": "beatRange",
   "expect": {"accepted": false, "appCodes": ["beatRange"], "appMessage": "…"}},
  {"name": "accept/basic", "file": "accept/basic.json", "why": "…",
   "expect": {"accepted": true, "formatVersion": 1, "totalQuarters": 8, "durationSeconds": 4.8, "barCount": 2,
              "bars": [...], "simplified": false, "warnings": [], "requiredFeatures": [],
              "tracks": [{"id": "…", "name": "Caixa", "sound": "caixa", "effectiveSound": "caixa",
                          "notes": [{"id": "…", "quarter": 0, "seconds": 0, "frame24k": 0, "velocity": 0.75,
                                     "isAccent": true, "head": null, "effectiveHead": null}]}]}}]}
```

- `rule`(거절 사례): 사람이 정한 "어긴 규칙" 코드. [스펙 7.2](../SPEC.md#72-의미-규칙코드)의 코드다.
- `expect`: **앱 코드가 계산한 값**(iOS 앱 소스, 파일 가져오기 경로). 손으로 쓰지 않는다.
  - 거절: `appCodes`(앱 「가져오기」 화면 진단 코드. 기보·인쇄 반복 파일은 진단이 없어 빈 목록), `appMessage`(앱 검증 문구), 목록은 `appError`.
  - 받음(악보): `formatVersion`(실제로 쓰는 버전), `totalQuarters`(곡 전체 박), `durationSeconds`, `barCount`, `bars[]`(마디 시작 박·길이·bpm·박자표·시작 초), `simplified`(대체 재생으로 단순화됐는지), `warnings`(앱이 알리는 모르는 칸 코드), `tracks[].notes[]`(박 순서). 음표의 `seconds`는 스펙 5장의 초, `frame24k`는 앱이 소리를 놓는 24,000 Hz 표본 위치, `head`는 파일에 적힌 머리, `effectiveHead`·`effectiveSound`는 대체 규칙(스펙 8.3)으로 정한 값. 초는 소수 6자리로 반올림했다.
  - 받음(목록): 항목마다 `kind`, `compatible`(앱이 받을 수 있는지), `selected`(받기 전에 고른 주소·지문·형식 버전).

## 성공 판단

구현이 아래를 모두 만족하면 그 형식 버전을 앱과 같게 읽는다.

1. `accept/`의 모든 파일을 받고, `reject/`의 모든 파일을 거절한다.
2. (이유를 내는 구현) 거절 이유에 그 사례의 `rule` 코드가 있다.
3. (해석하는 구현) 받은 파일의 `totalQuarters`·`barCount`·`bars`, 음표마다 `quarter`·`seconds`(오차 0.0000005 이내)·`isAccent`·`velocity`·`effectiveSound`·`effectiveHead`, `simplified`가 `expect`와 같다. 소리를 표본 단위로 놓는다면 `frame24k`도 같다.
4. (목록 reader) 받은 목록의 항목마다 `compatible`·`selected`가 같다(앱이 아는 기능 = 스펙 3.2의 7개일 때).

새 사례를 더하거나 예제가 바뀌면 앱 저장소에서 `make conformance-update`(입력 파일을 다시 만들고 `expect`를 앱 결과로 씀) 후 diff를 검토한다. 검사는 `make conformance-check`: 앱 코드(iOS 공유 계약 검사기)·Swift 검증기·키트의 Node 검사기가 모두 이 묶음과 같은지 본다. Android 앱 코드는 `make android-core-test`가 본다. 입력 파일은 공개 예제(`docs/formats/score-*.json`)와 앱 가져오기 진단 fixture를 복사하거나 한 곳만 바꿔 `shared/tools/make_conformance_samples.py`가 만든다.

## 한계

- [주법별 소리 사례](v2/accept/technique-sounds.json)는 가져오기와 기존 대체 재생을 확인한다. `expected.json`은 음표별 주법이나 음향을 기록하지 않는다. 키트의 검사기 테스트가 주법 선택과 단순화 경고를 별도로 확인한다.

- 해석 결과는 iOS 앱 코드로 계산했다. Android 공유 계약 테스트(`SharedContractTest.conformanceSuiteMatchesIos`, `make android-core-test`)도 이 묶음을 직접 읽어 판정·진단 코드·해석 결과(형식 버전·기능·마디·음표의 박/초/24k 표본 위치·실제 소리·머리·단순화됨·모르는 칸 경고)와 목록의 호환·고른 판을 대조한다(2026-11-27). 다른 것은 오류 문구(`appMessage`) 일부뿐이고 테스트가 사유와 함께 KNOWN으로 출력한다.
- 인쇄 반복(`v4/accept/printed-repeat.json`)의 방문 연결은 손으로 만들기 어렵다. 반복 파일을 만드는 구현은 앱 저장소의 반복 컴파일러를 쓴다.
