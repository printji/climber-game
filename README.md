# 클라이머 키우기

훈련하고, 오르고, 더 높은 그레이드로. 실내 볼더링을 소재로 한 클라이밍 성장 웹 게임이에요.
근력·지구력·기술·멘탈을 훈련하고, 암장 4곳의 V0~V9 루트에 도전하고, 상금으로 장비를 사며 클라이머를 키워요.

- 플레이: GitHub Pages 주소 (배포 후 추가)
- 기술: 순수 HTML/CSS/JS 한 파일, 빌드 도구 없음, 진행 상황은 브라우저 localStorage에 저장

## 폴더 구조

| 경로 | 내용 |
|---|---|
| `game/game.html` | 게임 본체 원본 (개발용 Artifact에서 가져온 그대로) |
| `index.html` | 배포용 페이지. `scripts/sync.sh`가 원본을 감싸서 만들어요 (직접 고치지 않기) |
| `analytics.js` | 플레이 데이터 수집 레이어 |
| `scripts/sync.sh` | 원본 → `index.html` 생성 |

## 새 버전 배포

```bash
scripts/sync.sh path/to/latest-game.html   # game/game.html 갱신 + index.html 재생성
git commit -am "Update game" && git push   # GitHub Pages가 1~2분 뒤 반영
```

## 플레이 데이터 수집

게임 코드는 건드리지 않아요. 게임이 상태를 localStorage(`climber-v1`)에 저장할 때마다
`analytics.js`가 이전 상태와 비교해 이벤트를 만들어요. 그래서 게임 기능이 바뀌어도 계측은 그대로 동작해요.

- 도구: [PostHog](https://posthog.com) 무료 플랜 (월 100만 이벤트)
- 쿠키 없음, 화면 녹화 없음, 자동 클릭 수집 없음, IP 저장 안 함. 브라우저별 익명 ID만 사용
- `?debug`: 콘솔에 이벤트 출력 · `?notrack`: 이 브라우저는 수집 제외(개발자 본인 플레이용) · `?track`: 해제
- localhost에서는 보내지 않아요

### 이벤트

| 이벤트 | 언제 | 주요 속성 |
|---|---|---|
| `session_start` | 페이지 열 때 | `new_player`, `days_since_last_visit`, `session_number`, `referrer_host`, `screen` |
| `game_start` | 첫 플레이 시작 | |
| `route_attempt` | 루트 도전 | `route_gym`, `grade`, `attempt_no`, `cleared_before` |
| `route_clear` | 완등 | `grade`, `first_clear`, `attempts_on_grade`, `reward`, `climb_ms`, `perfect`(크럭스 퍼펙트) |
| `route_fail` | 추락 | `grade`, `reason`(crux/pump/slip), `fail_move` |
| `new_best_grade` | 최고 그레이드 갱신 | `grade` |
| `stat_level_up` | 스탯 레벨업 | `stat`, `level` |
| `training_complete` | 훈련 미니게임 완료 | `training`, `stat_name`, `xp`, `grade`, `score` |
| `sleep_start` / `day_rest` | 잠자기 시작 / 다음 날 | `duration_s`, `trainings_that_day` |
| `comp_enter` / `comp_problem` / `comp_result` | 대회 참가, 문제별 결과, 최종 순위 | `comp`, `problem`, `attempt`, `result`(top/zone/fail), `perfect`, `rank` |
| `random_event`, `day_condition`, `legend_unlock` | 랜덤 이벤트, 오늘의 컨디션, 전설 달성 | `event`, `effect`, `condition` |
| `gym_join` / `gym_switch` | 암장 회원권 / 이동 | `joined_gym`, `fee` |
| `purchase` | 장비·도구·간식 구매 | `category`, `item`, `price` |
| `snack_use`, `equip` | 간식 사용, 장비 교체 | |
| `tab_view` | 탭 이동 | `tab`, `ms_on_prev_tab` |
| `game_reset` | 처음부터 다시 | `prev_day`, `prev_best_grade` |
| `$pageview`, `$pageleave` | PostHog 기본 | 세션 길이 계산 |

모든 이벤트에는 현재 진행도(`day`, `fame`, `money`, `best_grade`, 스탯 레벨, 장비, `game_version`)가 같이 붙어요.

### 이 데이터로 볼 수 있는 것

- **리텐션**: `session_start` 기준 1일·7일 재방문율
- **난이도 곡선**: 그레이드별 `route_clear / route_attempt` 완등률, 추락 원인(크럭스 vs 체력)
- **이탈 지점**: 마지막으로 본 `best_grade`·`day` 분포, 첫 세션 퍼널(`game_start` → 첫 `route_attempt` → 첫 `route_clear` → `gym_join`)
- **경제**: 첫 구매까지 걸린 Day, 많이 사는 아이템
- **버전 비교**: `game_version`별로 같은 지표를 비교해 밸런스 수정 효과 확인
