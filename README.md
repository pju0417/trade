# #11 무역 게임 (v17 경제 시뮬레이터 + 검증 자료)

초등학교 6학년 사회 무역 단원 마무리 게임의 경제 규칙을 만들고 검증하는 저장소다. 작업 지침은 `CLAUDE.md`에 있다.

마지막 정리: 2026-12-08

## 폴더 구조

| 경로 | 내용 |
| --- | --- |
| `CLAUDE.md` | 다른 PC에서 Claude와 작업할 때의 지침, 확정 결정, 코드 작업 규칙 |
| `docs/RULES_v1.md` | **확정 규칙 v1** (2026-11-19). 학생용·교사용 자료의 기준 |
| `docs/student_rules_summary.md` | 학생용 규칙 요약(1쪽) |
| `docs/teacher_guide.md` | 교사용 운영 안내 |
| `docs/RULES_v2_draft.md` | **규칙 v2 초안**(2026-12-04~): 보드게임식 자원 교환 + 시설·정책 카드. 웹앱에서 교사 설정 `rules: 'v2'`로 고름 |
| `docs/v2_check.md` | v2 시뮬레이션 실험 기록(E1~E10, 기준 V1~V5) |
| `docs/final_simulation.md` | 확정 규칙 최종 시뮬레이션: 혼합 행동, 학생 3명 vs 6명 |
| `docs/virtual_students.md` | 가상 학생 3명(민준·서연·지호) 시뮬레이션과 한 판 따라가기 |
| `docs/scenario_sweep.md` | 수업 상황 9가지 관찰(2026-12-01): 학생 6명이면 메카니아 C·오일리아 B·C |
| `docs/new_rules_check.md` | 학생용 추가 규칙(계약·관세·협정·시설·대출, RULES_v1 11절) 점검(2026-11-30) |
| `docs/globe_check.md` | 지구 오염 게이지·구호·지구촌 기여 점수(12절) 점검(2026-12-01) |
| `claude_review/classroom_scenario_report.md` | 수업 시나리오 시뮬레이션 240케이스(2026-11-29)와 진행·복구 피드백 |
| `docs/supply_cut.md` | AI 전용 3개국 원자재 생산 줄이기 실험(2026-11-29): 학생 판매가 늘지 않아 채택하지 않음, 대신 의뢰 게시판 |
| `docs/events_check.md` | 세계 사건 카드(선택 규칙) 검증(2026-11-28): 안전·효과·균형 기준 모두 통과 |
| `docs/advisor_follower.md` | 마루 선장 말대로만 하는 학생 시뮬레이션(2026-11-28): 보통 수준이면 모두 D, 생각하는 학생은 대부분 A |
| `docs/webapp_human_play.md` | 웹앱의 사람용 규칙이 점수 균형에 주는 영향 |
| `webapp/` | 수업용 웹앱(교사 화면이 엔진을 돌리고 학생 기기가 접속). `webapp/README.md`, 디자인용 `webapp/API.md` |
| `version2/` | 세계 지도 데모(`world-map-demo.html`, 9개국 가상 세계·3단계 확대, three.js r128)와 Tripo 에셋 계획. 게임용 엔진은 `webapp/js/world-engine.js` |
| `docs/claude_review_report_v17.md` | Claude 교차 검증 보고서. 원본은 [Claude 문서](https://claude.ai/artifact/ExUwWNfED9nKjbTCEEYbSN) |
| `handoff_v17/` | ChatGPT가 만든 v17 인수인계 묶음 그대로. 인수인계서, 검증 요청문, v13~v16 이력, 목표 보정 자료(`calibration_v15/`) |
| `trade_v17/` | v17 전체 패키지(코드·설정·보고서·작은 결과). 대형 원본 6개는 제외 |
| `claude_review/` | Claude 검증 코드와 결과 |
| `claude_review/new_games/` | Claude가 새로 돌린 게임 결과(JSON)와 비교 결과 |

## 현재 상태

- v17 저장 결과 6,740판은 독립 재계산으로 모두 재현됐다.
- 수업 결과는 나라별 목표 달성도로 보여 주고, 공동 목표는 두지 않기로 정했다.
- 운영 자원 규칙은 `light`가 후보다. 다만 학생이 연료·광물을 사지 않으면 오히려 이득인 문제가 있었다.
- 이를 막는 '긴급 조달' 규칙을 시험했다. 정산일에 부족하면 기초 가격(연료 30G, 광물 20G)을 국가 수입에서 빼는 것만으로 충분했다. 정상 플레이 점수는 변하지 않았다. 아직 확정은 아니다.

- 새 경제(light + 긴급 조달 1.0배)에서 자산 증가 방식으로 목표를 다시 뽑았다(`docs/recalibration_light_fee1.md`). 무행동 미네리아가 여전히 목표의 83%를 채웠다.
- 그래서 경제 점수를 **수출 매출**로 재기로 했다(사용자 결정). 다른 나라가 실제로 쓴 물건만, 기준 가격까지만 인정하는 '쓰인 수출 가치'로 시험했다(`docs/export_revenue_experiment.md`). 무행동은 경제 점수 0, 혼자 1G 판매는 30/30판 손해, 나라 간 난도도 가장 고르다. 맞거래로 달성도가 0.09~0.11 오르는 허점이 남았다.
- 같은 물건 맞바꾸기를 수출에서 빼는 규칙을 시험했다(`docs/export_noswap_experiment.md`). 같은 물건 맞거래는 막혔고 정상 플레이에는 영향이 없었다. 다른 물건을 비싸게 주고받는 경우(미네리아 +0.102)는 남았지만 한쪽이 항상 손해라 허용하기로 했다(사용자 결정).

## 다음 할 일

1. 학생 3명 시범 수업으로 이해도·진행 시간 확인하기(`docs/student_rules_summary.md`, `docs/teacher_guide.md` 사용)
2. 시범 수업 뒤 수출 목표 숫자 다시 보기(지금은 잠정). 학생 7명 이상이면 추가 3개국 목표도 정하기
3. 웹앱(`webapp/README.md`): 여러 방·서버(Firebase 프로젝트)·진행 방식(교사/준비 완료/시간 제한), 주소 `https://pju0417.github.io/trade/webapp/`, 1서버 연결 확인(2026-11-20).
   - 2026-11-26~28에 화면을 게임식으로 바꿨다. 첫 화면 = 게임 타이틀(뒤에 3D 세계 지도가 나라들 사이를 날아다님, 메뉴: 학생 입장·수업 준비·혼자 해 보기), 학생 화면 = 전체 화면 3D 지도 + HUD(자원 줄, 메뉴, 알림, 턴 다이얼, 단계마다 저절로 열리는 창), 조언 캐릭터 '마루 선장', 교사 화면 = 항만 관제실 디자인, 혼자 해 보기(`webapp/play.html`, AI와 플레이). 글꼴 주아, 놋쇠·청록 톤.
   - 재미 요소(2026-11-28, 점수·규칙 영향 없음): 거래 성사 연출과 효과음, 라운드 시작 카드(지난 라운드 결산 + 바닷길 신문), 업적 배지 11개, 게임 끝 시상식, 지도 마을 분위기(불꽃·회색 구름), 교사 화면 무역로 다시 보기.
   - 학생 화면 연출(2026-11-29): 시장 같은 주문 한 줄로, 모자란 물건은 '주민들이 기다려요' 카드와 수도 위 말풍선, 직접 거래는 협상 테이블, AI 나라가 사 줄 물건을 보여 주는 의뢰 게시판(`webapp/README.md`).
   - 세계 사건 카드(선택 규칙, 교사가 켤 때만, `docs/RULES_v1.md` 10절): 2~8라운드에 사건이 하나씩, 그 라운드 생산량만 바뀐다. 2026-11-30에 사회 3단원 「지구촌 사람들」(교과서 140~151쪽) 카드 7장(기후변화 가뭄·홍수, 자원 고갈, 생태계 파괴, 난민, 국제기구 농업 지원, 친환경 기술)으로 바꿨다. 점수 균형은 거의 그대로(`docs/events_check.md`).
   - 학생용 추가 규칙(2026-11-30~12-01, 학생이 있을 때만): 학생 나라 전자제품 1·2라운드 정산 없음, 시작 돈 +200G, 납품 계약·관세 10%와 무역 협정·시설·은행 대출(RULES_v1 11절, `docs/new_rules_check.md`), 지구 오염 게이지·구호·지구촌 기여 점수 10점(현금 5점 빼고 무역 25→20점, 12절, `docs/globe_check.md`).
   - 화면(2026-11-29): 나라 국기(`webapp/assets/flags/`), 선장 그림(`assets/advisor/`), 배지·브랜딩 그림(`assets/marks/`), 자원 그림(`assets/resources/`), 처음 들어오면 '우리 나라 소개' 화면, 정산 준비 칩, 알림 줄이기, 돈 계획. 진행 타이머 기본 판매 90·거래 150·투자 60초.
   - 화면(2026-12-01~03, 규칙·점수 그대로): 시장은 화면 가득 + 물건 진열대(물건을 눌러 그 물건만), 지구 오염은 오른쪽 위 지구가 검게 변함, 투자 창은 '나라 경영'(상황판 + 경영 카드: 정책 3칸·산업 투자 4칸, 정책 카드 7장 중 3장), 기능을 라운드마다 하나씩 열기(교사 설정 `unlock`, 메뉴 '거래' → '협상'), 연습 항해(`play.html?local=1&tutorial=1`, 3라운드 미션), 선장은 새 경고만 저절로 열리고 가리키는 버튼을 밝힘, 정산 달력 창, 나라 이야기(`js/nation-lore.js`), 화면 글자 줄이기(규칙 설명은 '?'로 접기), 겹침 정리(`webapp/tests/ui_layout.cjs`).
   - 마루 선장 도움 수준(교사가 고름): 많이 / 보통(기본, 1라운드 코치 → 2~3라운드 질문 힌트 → 4라운드부터 규칙 경고만) / 경고만 / 끔. 수량·가격은 칸에 채우지 않는다. 선장 말대로만 하면 보통 수준에서 모두 D(49~55점), 스스로 판단하는 가상 학생은 90~95점(`docs/advisor_follower.md`, 150판).
   - 남은 것: 학생 6명일 때 메카니아·오일리아 점수 낮음 확인(`docs/scenario_sweep.md`), 시범 수업에서 사건 카드를 켤지 정하기(처음엔 끄고 익숙해지면 켜기 권장), `webapp/tests/browser_e2e.py`를 새 화면 기준으로 고치기(사용자), 학교 기기·여러 기기 동시 접속 시험, 서버 추가(`webapp/FIREBASE_SETUP.md`)
4. 규칙 v2 카드 게임(2026-12-04~08, 사용자 '규칙·기능이 많아 복잡'): v1은 그대로 두고 웹앱에 v2를 따로 넣었다(교사 설정 `rules: 'v2'`, 엔진 `webapp/py/trade2.py`·`trade2_session.py`, 학생 화면 `webapp/js/student2-ui.js`).
   - 한 라운드 = 생산 → ① 무역(나라끼리 자원·금화 교환) → ② 개발(시설 1곳 또는 정책 1개, 찜하기) → ③ 정산(식량), 8라운드. 단계마다 화면 전체 알림판, 새 라운드 앞에 나라별 결과 카드(2026-12-08). 은행 자원 사고팔기는 없앰(E10, V1~V5 통과).
   - 화면: 시설 18종·정책 6종 카드(과슈풍 그림 `webapp/assets/cards/`, `js/card-art.js`), 교환 창(왼쪽 우리 나라·오른쪽 나라 목록, 받은 제안은 메뉴 숫자 + '받은 제안' 탭), 마루 선장 조언·첫 안내(`js/advisor-v2.js`), 진행 표시 '① 교환 › ② 짓기 › ③ 정산'과 장바구니(교환 단계에 지을 시설을 담으면 교환 창에서 모자란 자원을 채워 줌, 화면만).
   - 확인: `webapp/tests/v2_check.py`, `v2_session_check.py`, `node_v2_host.mjs`, `ui_v2.cjs`(1280·390).
   - 남은 것: v2 선장 말대로만 하는 학생 시뮬레이션, 재미 요소·연습 항해 v2판, 시범 수업에서 v1·v2 중 고르기, 남은 금화(평균 10.3) 문제는 사용자 결정으로 멈춤
5. 세계 지도(Claude 담당): 데모 `version2/world-map-demo.html`과 게임용 `webapp/js/world-engine.js`에 같은 `createWorldMap`. 9개국, 수도·마을·밭, 강, 공항·배·비행기 무역 교통, Tripo 모델, 해안 모래사장·절벽, 발전하면 고개 길이 터널로(산업 레벨 3). `webapp/tests/map_audit.cjs`로 뜨거나 묻힌 물건·끊긴 길이 0인지 확인한다(2026-11-27 모두 0).
   - 경량화(2026-11-29): 모델 LOD, 가까이서만 그림자, 먼 지형 성기게, 느린 기기 자동 품질, 첫 화면 30fps.
   - 깜박임 수정(2026-12-06): 상태가 바뀔 때마다 나라 막대·이름표의 국기 그림을 새로 만들던 것을 내용이 같으면 건너뜀.
   - 남은 것: 실제 iPad·크롬북 확인, 실제 수업 흐름 확인

## 실행 방법

Python 3.10 이상, 표준 라이브러리만 필요하다. 저장소 루트에서 실행한다.

```bash
# 저장된 결과 요약 통계 (games_compact.json.gz 사용, 대형 파일 불필요)
python3 -X utf8 claude_review/stats_v17.py claude_review/games_compact.json.gz

# 새 시뮬레이션 예: 긴급 조달 1.2배에서 운영 자원을 무시하는 나라 (6개국 × 30시드)
PYTHONDONTWRITEBYTECODE=1 python3 -X utf8 claude_review/new_sims.py trade_v17 mult1.2_skip claude_review/new_games/mult1.2_skip.json

# 저장된 정상 게임과 짝 비교
python3 -X utf8 claude_review/compare_new.py claude_review/games_compact.json.gz claude_review/new_games/new_skip.json

# 긴급 조달 배수 비교 요약
python3 -X utf8 claude_review/analyze_mult.py claude_review
```

`recalibrate_targets.py`는 목표 재산출(`run A|B|valid`, `report`)을 한다. `export_revenue.py`는 수출 매출 점수 실험(`run cal|valid`, `report`), `export_noswap.py`는 같은 물건 맞바꾸기 제외 실험이다. 산업 목표 실험은 `industrial_levelup.py`(A안), `main_industry.py`(1번), `l3_flat_cost.py`(3번), `main_k1.py`(추천안)다. 등급 비교는 `grades.py`, 운영 부족 감점 재채점은 `grades_ops_penalty.py`, 종합 검증은 `final_validation.py`·`final_food_check.py`, 최종 시뮬레이션은 `final_simulation.py`, 가상 학생 3명은 `virtual_students.py`다. `sim_lib.py`는 공통 엔진 변형(Skip, Emergency)이다.

`new_sims.py`의 실험 이름: `repro`, `skip`, `class3`, `class3_cheap`, `fix`, `mult<배수>_normal|skip|idle`. 한 판에 약 0.35초 걸린다.

`recompute_v17.py`는 저장소에 없는 `validation_runs.jsonl.gz`가 있어야 돈다.

```bash
python3 -X utf8 claude_review/recompute_v17.py <trade_v17 전체 폴더> claude_review/games_compact.json.gz
```

## 저장소에 없는 대형 원본

GitHub 파일 크기 제한(100MB)과 저장소 용량 때문에 아래 6개는 넣지 않았다. 원래 PC의 `Downloads/trade/trade_game_national_resources_v17/trade_v17/operating_results/`에 있다. ChatGPT의 원래 전체 증거 ZIP에도 들어 있다(링크는 `handoff_v17/START_HERE_KO.txt`).

| 파일 | 크기(바이트) | SHA-256 |
| --- | --- | --- |
| `summary.json` | 199,314,350 | `982075c9fb102a7821e4d1b8e2a96b7b7f9375e21437463f631cbb23f1dfa147` |
| `representative_traces.json.gz` | 59,766,357 | `465243d82c1c4fe614f3f3b03e7ba2d677a0c8e0fb44e4f79dc10eb70a696bbc` |
| `validation_runs.jsonl.gz` | 55,701,287 | `308f40ed059de4d1a7a1aafaea8ebdae941dff2d5833be7caa89cbb3725153d9` |
| `operating_round_ledgers.jsonl.gz` | 20,268,722 | `d3024c70dcd7880f12af331aa94e5fb2da40b0adbdf61ac0649ccd2cd3a1bbf5` |
| `round_ledgers.jsonl.gz` | 13,826,323 | `3c4fdd46c283aabd1bbd75938116afd02a5a0480faf65c9c81bb4d456890a49f` |
| `raw_round_ledgers.jsonl.gz` | 9,937,473 | `6fe7b98e0590b6f65ff7f8829a10d555d50a602540ca325f652f450a0692d689` |

이 파일이 없어도 코드 실행, 새 시뮬레이션, `games_compact.json.gz` 기반 통계는 된다. 기존 감사기(`audit_operating_validation.py`)와 전체 원장 재검산에는 필요하다.
