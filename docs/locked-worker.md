# 번호로 잠근 저장소 만들기 (링크 + 접근 번호)

## 먼저: 권리 확인 (올리기 전에 반드시)

번호로 잠가도 번호를 아는 사람은 누구나 받고, 번호는 퍼질 수 있습니다. 잠금은 권리를 대신하지 않습니다.

- [ ] 올릴 **모든 악보와 원본 사진·PDF를 팀원에게 나눠 줄 권리**가 있다(직접 만들었거나, 권리자에게 허락을 받았다). 권리가 확실하지 않은 악보는 올리지 않는다.
- [ ] 받은 사람의 기기에 남은 파일은 **지워도 되돌릴 수 없다**는 것을 안다.
- [ ] 파일 지문(SHA-256)은 파일이 바뀌지 않았다는 것만 보여 주고 **허락을 증명하지 않는다**는 것을 안다.
- [ ] `release.json`에 `"visibility": "locked"`, `"rightsAcknowledged": true`를 적었다. 누가 권리를 가졌는지 `attribution`에 적어 두었다(`license`가 없으면 `build`가 주의를 보입니다. [release-json.md](release-json.md) "권리 표기").

팀원이 앱에 **링크와 접근 번호**를 넣으면, 서버가 번호를 확인하고 **열쇠**를 내줍니다. 앱은 번호를 저장하지 않고 열쇠만 기기 안에 보관해 목록과 악보를 받습니다. 열쇠가 없으면 목록도 악보도 받을 수 없습니다.

이 일은 **컴퓨터를 잘 아는 사람과 함께** 하는 것을 권합니다. Cloudflare 계정이 필요합니다(무료로 시작할 수 있고, 한도·요금은 Cloudflare 안내를 확인하세요).

> 2026-11-28 이 문서의 순서를 처음부터 실제 Cloudflare 계정에서 따라 해 확인했습니다(시험용 서비스를 만들고 지움): 비밀값 전 503, 비밀값 뒤 `check-live --expect output --health --strict` 통과(번호로 열쇠 받기, 열쇠 없이 목록·악보·원본 401, 목록 바이트 일치), 틀린 번호 401. 이용 한도·요금은 Cloudflare 안내를 확인하세요.

## 구조

```text
locked-worker/
├── src/worker.mjs        서버 프로그램 (번호 확인 + 열쇠 검사 + 파일 내주기)
├── src/worker.test.mjs   자동 시험
└── wrangler.jsonc        설정 틀 (이름·계정 id는 자리표시)
```

서버가 하는 일: `/health`(생존 확인), `POST /api/access`(번호 → 열쇠), 그리고 열쇠가 맞을 때만 `/catalog.json`·`/scores/…`·`/sources/…`·`/publisher/mark.*`. 새 악보 알림·기기 등록·관리자 알림은 **없습니다**(앱이 더는 쓰지 않아 뺐습니다).

## 비밀값 두 개 (이름과 뜻)

| 이름 | 무엇 | 만드는 법 |
| --- | --- | --- |
| `CATALOG_ACCESS_TOKEN` | **열쇠**. 번호를 맞게 말한 사람에게 내주는 긴 문자열(32자 이상) | `node tools/secrets.mjs key` (무작위 64자). 사람이 외울 필요 없습니다 |
| `CATALOG_ACCESS_CODE_SHA256` | **접근 번호의 SHA-256 지문**(소문자 16진수 64자). 번호 자체는 서버에 두지 않습니다 | `node tools/secrets.mjs code-hash` (번호 4~12자리 숫자, 입력은 화면에 보이지 않음) |

속도 제한 두 개는 `wrangler.jsonc`에 이미 들어 있습니다: `READ_RATE_LIMIT`(읽기), `ACCESS_RATE_LIMIT`(번호 확인, 설정은 IP당 1분 5번). **`ACCESS_RATE_LIMIT`이 없으면 번호 확인은 열리지 않습니다**(번호 추측을 늦추는 유일한 장치입니다). Cloudflare의 속도 제한은 데이터센터마다 대략적으로 셉니다. 2026-11-28 시험에서 틀린 번호를 빠르게 30번 보냈을 때 19번째에 처음 429가 나왔고 그 뒤로도 일부만 막혔습니다. 정확히 5번에서 막힌다고 기대하지 마세요.

비밀값은 `wrangler.jsonc`·목록·저장소에 **쓰지 않습니다.** 아래처럼 파이프로 곧바로 넘겨, 화면과 명령 기록에 남지 않게 합니다.

## 순서

모든 명령은 이 묶음(kit) 폴더에서 시작합니다.

1. **도구 설치**(한 번): `npm install` (Cloudflare 도구 `wrangler`가 설치됩니다)
2. **Cloudflare 로그인**(한 번, 본인이 직접): `npx wrangler login` — 브라우저가 열립니다.
3. **설정 고치기**: `locked-worker/wrangler.jsonc`의 `name`(서비스 이름)과 `account_id`(본인 Cloudflare 계정 id, `npx wrangler whoami`로 확인)를 바꿉니다. 속도 제한의 `namespace_id`가 이 계정의 다른 것과 겹치면 바꿉니다.
4. **처음 한 번 올려서 주소 알아내기**: 주소를 알아야 목록을 만들 수 있어서, 연습용 예제로 한 번 올립니다.
   ```sh
   node tools/build.mjs example/release.json https://placeholder.example/ output
   cd locked-worker
   npx wrangler deploy
   ```
   끝에 나오는 `https://<서비스이름>.<계정이름>.workers.dev` 주소가 **최종 주소**입니다. (이 시점에는 비밀값이 없어 서버가 모두 503으로 막아 둡니다.)
5. **비밀값 넣기**(같은 `locked-worker/` 폴더에서):
   ```sh
   node ../tools/secrets.mjs key | npx wrangler secret put CATALOG_ACCESS_TOKEN
   node ../tools/secrets.mjs code-hash | npx wrangler secret put CATALOG_ACCESS_CODE_SHA256
   ```
   두 번째 명령은 접근 번호를 묻습니다(입력이 보이지 않습니다). 번호를 안전한 곳에 적어 두세요(서버에는 지문만 있어 번호를 되찾을 수 없습니다).
6. **내 악보로 목록 만들기**(kit 폴더로 돌아가서): `node tools/build.mjs my-team/release.json https://<서비스이름>.<계정이름>.workers.dev/ output`
7. **올리기**: `cd locked-worker && npx wrangler deploy`
8. **확인**: kit 폴더에서
   ```sh
   CATALOG_ACCESS_CODE=내번호 node tools/check-live.mjs https://<서비스이름>.<계정이름>.workers.dev/catalog.json --expect output --health --strict
   ```
   "/health 200", "열쇠 없이는 401로 막힙니다", "열쇠 없이는 악보 파일도 401로 막힙니다", "실서버 목록이 배포 폴더의 catalog.json과 바이트까지 같습니다", "확인 통과"가 나와야 합니다. `--strict`는 목록·첫 악보·첫 원본 중 하나라도 열쇠 없이 열리면 실패로 끝냅니다. 옵션 설명은 [README](../README.md)의 "`check-live` 선택 옵션".
9. **팀원에게 알리기**: 링크 `…/catalog.json`과 번호를 **따로**, 팀원만 보는 곳에 알립니다. 앱의 「악보 다운로드」 → 「커뮤니티 등록」에 링크와 번호를 넣으면 됩니다.

## 악보를 더하거나 고칠 때

목록을 다시 만들고(`node tools/build.mjs … output`) 다시 올립니다(`cd locked-worker && npx wrangler deploy`). 비밀값은 다시 넣지 않아도 유지됩니다. 자세한 규칙(원본을 고치면 새 UUID 등)은 [README](../README.md)의 "일상 작업".

## 번호·열쇠 바꾸기

- **번호를 바꾸려면**: 5번의 두 번째 명령만 새 번호로 다시 합니다. 이미 등록한 팀원은 **계속 받습니다**(이미 받은 열쇠가 그대로 유효). 새로 등록하는 사람만 새 번호를 씁니다.
- **이미 등록한 사람도 막으려면**: 5번의 첫 번째 명령으로 **열쇠를 새로** 만듭니다. 팀원 앱은 다음 새로 확인에서 거절되고, 새 번호로 다시 등록해야 합니다.
- 4자리 번호는 1만 가지뿐입니다. 속도 제한(설정은 IP당 1분 5번, 실제로는 대략적)은 추측을 늦출 뿐 여러 IP로 나눠 시도하는 것은 막지 못합니다. 오래 쓸 저장소는 더 긴 번호(최대 12자리)로 바꾸세요. 번호가 맞으면 **팀 전원이 같이 쓰는 열쇠**가 나가므로, 의심되면 열쇠도 바꾸세요.

## 지우기 · 문제 해결

- 서비스를 지우려면 `locked-worker/`에서 `npx wrangler delete`(되돌릴 수 없음).
- 번호는 맞는데 거절: 서버의 번호 지문이 다른 번호로 만들어졌을 수 있습니다. 5번의 두 번째 명령을 다시 하세요.
- 목록이 401: 열쇠(`CATALOG_ACCESS_TOKEN`)를 넣었는지, 팀원이 번호로 다시 등록했는지 확인하세요.
- 503 `access_code_not_configured`: 두 비밀값과 `ACCESS_RATE_LIMIT`이 모두 있어야 번호 확인이 열립니다.
- 429: 번호 확인을 짧은 시간에 너무 많이 했습니다(대략 1분 5번 넘게, 정확한 횟수는 아님).
