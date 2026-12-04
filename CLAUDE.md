# #11 무역 게임 — 작업 지침

초등학교 6학년 사회 무역 단원 마무리 게임을 만드는 프로젝트다. 지금 있는 것은 9개국·9라운드 Python 경제 시뮬레이터(v17)와 검증 자료, 그리고 그 엔진을 브라우저(Pyodide)에서 그대로 돌리는 수업용 웹앱(`webapp/`)이다. 웹앱은 게임식 화면(첫 화면 = 3D 지도가 배경인 게임 타이틀, 학생 화면 = 전체 화면 3D 세계 지도 + HUD, 조언 캐릭터 '마루 선장', 교사 화면 = 항만 관제실, 혼자 해 보기 `play.html`)이고, 재미 요소(거래 연출·라운드 카드·배지·시상식), 선택 규칙 세계 사건 카드(교과서 3단원 연계), 학생용 추가 규칙(계약·관세·협정·정책 카드·대출, RULES_v1 11절)과 지구촌(오염 게이지·구호·기여 점수, 12절), 기능을 라운드마다 하나씩 여는 학생 화면과 연습 항해(`play.html?local=1&tutorial=1`)가 있다(2026-12-03).

## 대화 방식

- 한국어로 답한다.
- 짧고 직접적으로 말한다. 진단하고 바로 실행하되, 되돌리기 어려운 결정은 먼저 묻는다.

## 먼저 읽을 것

1. `docs/RULES_v1.md` — 확정 규칙 v1
2. `README.md` — 폴더 구조, 현재 상태, 다음 할 일
3. `docs/claude_review_report_v17.md` — Claude 교차 검증 보고서(문제 목록, 실험 결과)
4. `handoff_v17/TRADE_GAME_HANDOFF_V17_KO.txt` — ChatGPT가 만든 v17 인수인계서(규칙·코드 구조·재현 절차)

## 확정된 규칙 (사용자, 2026-11-19)

전체 목록은 `docs/RULES_v1.md`에 있다. 규칙을 바꿀 때는 이 문서부터 고친다.

- 결과는 **나라별 목표 달성도**로 보여 준다. 순위는 중심이 아니다. **공동 목표는 없다.**
- 전자제품: 학생 나라는 1·2라운드 정산 없음, 3라운드부터(웹앱, 사용자 2026-11-30, `classroom.ELEC_FREE_ROUNDS`).
- 학생용 추가 규칙(웹앱, 사용자 2026-11-30, RULES_v1 11절): 학생 나라 시작 돈 +200G(`STUDENT_START_BONUS`), 납품 계약(학생마다 2장, 식량·연료·광물, 기준가 1.25배+완료 보너스), 관세 10%(산 나라 정부가 판 나라에게서 걷음, 협정국끼리 없음, 협정 2개·AI는 신뢰도 20 이상), 경영 카드(2026-12-03: 정책 3칸 + 산업 투자 4칸, 투자 단계(1~7라운드)마다 1장, 정책은 아무 라운드에나. 정책 카드 7장 = 항구 확장·무역 사무소·공원·병원·재생 에너지·공정 무역 인증(계약 보너스 2배)·국제 협력 센터(구호 기여 1.5배)·농업 연구소(밀·바나나 +1), 산업 레벨 업은 한 판 4번까지, `POLICY_SLOTS`·`INVEST_SLOTS`, 검증 `policy_cards_check.py`), 대출(50·100G, 3라운드 뒤 20%). 학생이 낀 경우에만 작동.
- 지구 오염 게이지·구호·지구촌 기여 점수(웹앱, 사용자 2026-12-01, RULES_v1 12절): 학생이 있으면 현금 5점 대신 지구촌 기여 10점(무역 25→20점), 기여 = 구호(돈·식량)+산업 투자·시설 비용, 만점 300. 게이지는 연료·광물·기계·전자제품 생산으로 오르고 40·70에서 기후변화 피해.
- 국가 운영 자원: 연료 R3·6·9, 광물 R4·8에 나라마다 1묶음(`light`). 없으면 긴급 조달(연료 30G, 광물 20G를 국가 수입에서 차감)과 생활 점수 −1점(모자란 날마다).
- 투자: 레벨 3 비용 = 레벨 2 비용(할증 없음). 레벨 4는 2배.
- 경제 점수 20점 = 쓰인 수출 가치 / 나라별 수출 목표. 다른 나라가 실제로 쓴 물건만, min(판매가, 기준 가치), 물물교환은 기준 가치, 같은 물건 맞바꾸기 제외. 다른 물건 맞거래는 허용한다.
- 산업 능력 15점 = 대표 산업(처음 주력 산업)을 1번 이상 레벨 업하면 만점.
- 등급: A ≥ 90, B ≥ 80, C ≥ 60, D < 60.
- 대상: 학생 3명이 일부 국가를 맡고 나머지는 AI, 수업 40분+40분. 규칙은 초등학생이 직관적으로 이해할 수 있어야 한다.

## 잠정·미확인

- 시뮬레이터 수출 목표(트로피아 205, 그레니아 155, 오일리아 340, 메카니아 235, 미네리아 315, 테크니아 765G)와 웹앱 목표는 모두 잠정이다. 시범 수업 뒤 다시 본다.
- 실제 학생의 이해도, 80분 진행, 사건 카드·배지가 수업에 도움이 되는지, 학교 기기에서의 웹앱 동작, 여러 기기 동시 접속은 확인하지 않았다. 지도를 0.25 간격으로 촘촘하게 그리면서(2026-11-27) 무거워졌으니 크롬북·iPad에서 꼭 본다. 1서버(Firebase `trade-a55c6`)와 GitHub Pages(`https://pju0417.github.io/trade/webapp/`) 연결은 2026-11-20 방 1개로 확인했다.
- 11·12절 추가 규칙(계약·관세·협정·시설·대출·지구촌), 교과서 사건 카드, 학생 전자제품 1·2라운드 면제, 시작 돈 +200G는 시뮬레이션으로만 확인했다(`docs/new_rules_check.md`, `docs/globe_check.md`, `claude_review/classroom_scenario_report.md`). 규칙이 많이 늘었으니 초등학생이 80분 안에 이해하는지 시범 수업에서 본다. 교사 안내·학생 규칙 요약은 2026-12-01에 이 변경을 반영했다(학생 요약의 시작 돈·수출 목표·점수는 웹앱 학생 나라 기준).
- 웹앱은 수출 목표 v2(트로피아 255, 그레니아 205, 오일리아 425, 메카니아 155, 미네리아 330, 테크니아 475G)를 쓴다(사용자 결정 2026-11-20). W1·W3 통과, W2 실패. 5G 내림(v3)도 W2 실패로 채택하지 않았다(`docs/webapp_human_play.md`). 원자재 진단은 `docs/raw_materials_diagnosis.md`.
- 수업 상황 9가지 관찰(`docs/scenario_sweep.md`, 2026-12-01, 기준 없음): 학생 3명까지는 계약·협정·시설·구호를 섞어 쓰면 91~95점, 신중하기만 하면 85~89점. **학생 6명이면 메카니아 C(71~74점)·오일리아 B·C(82~83점)**로 떨어진다(AI 구매자가 줄어서로 추정, 확인 안 함). 6명 수업 전에 다시 본다.
- 최종 시뮬레이션(혼합 행동, 학생 3명 vs 6명)은 기준 F1~F7을 모두 통과했다(`docs/final_simulation.md`). 추가 3개국에는 수출 목표가 없어 학생 7명 이상이면 따로 정해야 한다.
- 학생 투자를 흉내 낼 때는 AI 예비금 조건을 빼고 본다(`sim_lib.LevelUpNoReserve`, `MainIndustryStudent`). 예비금은 AI 정책이지 학생 규칙이 아니다.
- 시뮬레이터 기본값(`operating_profile='none'` 등)은 원본 그대로다. 확정 규칙은 `sim_lib.make_game(seed, fee=1.0, l3_flat=True)`와 `final_validation.py`의 점수 함수로 적용한다.

## 코드 작업 규칙

- `trade_v17/source_v13/`의 `.py`와 `trade_v17/test_*.py`는 수정하지 않는다. 동결 해시 대상이라 바꾸면 기존 검증 영수증이 깨진다.
- `handoff_v17/`은 전달받은 원본이다. 수정하지 않는다(`HANDOFF_MANIFEST.json`에 해시가 있다).
- 새 검증 코드와 결과는 `claude_review/` 아래에 둔다. 엔진을 바꿀 때는 원본을 고치지 말고 하위 클래스로 덮어쓴다(`claude_review/new_sims.py`의 `Skip`, `Emergency` 참고).
- 실험은 한 번에 한 요인만 바꾼다. 성공 기준은 실행 전에 정한다. 결과를 보고 목표나 계수를 맞추지 않는다.
- 확정 규칙의 점수는 `final_validation.py`의 `total()`로 계산한다. v17 원래 비교 점수(`fixed_evaluation.score`, v15 목표)는 옛 기준과 비교할 때만 쓰고 섞지 않는다.
- 국가별 1위 횟수를 같게 만드는 것을 공정성 목표로 삼지 않는다. 생활 유지, 무역 필요, 투자 선택, 실제 활용, 목표 달성 가능성을 함께 본다.
- 실행한 게임 수, 시드, 실패·재시도를 기록한다. 읽지 않은 파일이나 돌리지 않은 계산을 확인했다고 쓰지 않는다.
- Python 3.10 이상, 표준 라이브러리만 쓴다. 바이트코드 파일이 원본 폴더에 생기지 않게 `PYTHONDONTWRITEBYTECODE=1`로 실행한다.

## 웹앱 작업 규칙

- 웹앱은 원본 엔진을 Pyodide에서 그대로 돌린다. 규칙·계산은 `webapp/py/classroom.py`(하위 클래스)에서만 바꾸고 원본은 건드리지 않는다.
- 학생 0명 세션은 `sim_lib.make_game(seed, fee=1.0, l3_flat=True)`와 결과가 같아야 한다(`webapp/tests/test_equivalence.py`). 사람용 추가 규칙은 학생이 있을 때만 작동해야 한다.
- `classroom.py`나 엔진 묶음 대상 파일을 바꾸면 `python3 webapp/build_bundle.py`로 `engine_bundle.json`을 다시 만들고 `webapp/README.md`의 검증을 다시 돌린다.
- 진행·복구(2026-11-29, `claude_review/classroom_scenario_report.md` 피드백): 기본 타이머 판매 90·거래 150·투자 60초(라운드 5분). `RoomHost.advance`는 요청한 때의 단계 번호(`stage`)가 그대로일 때만 넘긴다(시간 초과+교사 클릭 겹침 방지). 일시정지 중 학생 행동은 거부, 남은 시간·준비 표시는 `trade-timing-<방>`으로 저장해 이어하기 때 복구, 내부 오류 되감기 재생도 사건 카드 설정을 넘긴다. 교사 화면은 엔진 준비 전 '수업 만들기'를 막고, 수업 만들기가 실패하면 빈 저장 기록을 지운다. 학생은 성공한 접속 번호를 탭에 기억해 새로고침 때 다시 들어간다(`sessionStorage trade-pin:<방>:<나라>`). 확인은 `webapp/tests/node_host_timing.mjs`(Pyodide 불필요).
- 서버 1개 = Firebase 프로젝트 1개(무료 동시 접속 100). `webapp/js/config.js`의 `SERVERS` 순서가 방 코드의 서버 번호이므로 순서를 바꾸지 않는다. 교사 화면 하나가 여러 방(독립 게임)을 엔진 하나로 돌린다.
- 화면 디자인은 GPT와 Claude가 같이 작업한다(사용자, 2026-11-26). 학생 게임 화면은 전체 화면 지도 + HUD(`webapp/student.html`, `js/student-ui.js`, `game.css`)다. 화면 코드(`*.html`, `js/*-ui.js`)와 엔진·통신 코드(`py/`, `js/engine-*`, `host.js`, `student-client.js`, `transport.js`)를 섞지 않는다. 화면이 쓰는 계약은 `webapp/API.md`다.
- `webapp/tests/browser_e2e.py`는 학생 화면 개편(2026-11-26) 전 기준이라 새 화면 선택자로 고쳐야 한다(사용자가 이어서 작업 예정). 바뀐 것: 메시지는 `#msg` 대신 `#toasts` 알림, 준비 완료는 `.turn-dial`, 수량·가격은 [−]/[+] 조절기(`data-act="step"`), 처음에 선장 안내(`[data-adv=tour-skip]`), 혼자 해 보기 진행 막대는 접혀 있음(`#bar-handle`), 직접 거래는 협상 테이블(나라는 `[data-act=nego-to]`, 방법은 `[data-act=nego-kind]`, `of-to`·`of-kind` 선택 칸은 숨김), 시장의 같은 나라·가격 주문은 한 줄(`data-oids`). 시장 창은 화면을 꽉 채우고(넓은 화면은 위쪽 재고 줄 바로 아래부터, `fitMarket`) 사기/팔기 탭 대신 물건 진열대(`[data-act=mgood][data-good=…]`, 고른 물건 `.mk-good.on`)에서 물건을 골라 그 물건의 사기·팔기·의뢰만 본다(2026-12-01). 지구 오염은 HUD 칩 대신 오른쪽 위 지구(`#hud-globe .globe-btn`, 오염될수록 바다·땅이 어두워지고 매연, 누르면 지구촌 창). 처음 들어오면 지도를 불러오는 동안 전체 화면 '우리 나라 소개'(`#intro-screen`, 이 기기에서 방·나라당 한 번)가 덮고, 지도가 준비되면 켜지는 `.intro-start`(게임 시작하기)를 눌러야 시작된다(단, 2라운드 이후·판매 등록 밖·단계 시간이 흐르는 중이면 바로 켜진다)(화면 검사 스크립트도 이것부터 누른다). 나중에는 목표 창의 '우리 나라 소개 다시 보기'(`win-intro`)로 본다. HUD 위쪽에 '정산 준비' 칩(`.settle-chip`, 다음 연료·광물 마감, 전자제품은 모자랄 때만)이 있다. 알림은 줄였다(2026-11-29): 단계 시작 알림 없음, 준비 완료 성공 알림 없음, 잠깐 뜨는 알림은 2개까지(같은 제목은 바꿔 끼움), 출항·입항은 한 알림으로, 주민 요청 카드는 거래 단계에만. 돈 계획(2026-11-29, 규칙은 그대로): 투자 창 '앞으로 살 물건'(우리가 안 만드는 물건, 3라운드 앞까지, 몇 라운드 뒤·대략 값·모자란 돈)과 투자 버튼별 '투자하면 OOG 남아요' 경고, 주민 요청 카드에 모자란 돈·시장에 없는 물건·그다음 살 물건. 값은 시장 최저가, 없으면 시세(기계·전자제품은 `maker_gen` 세대~한 세대 위 범위). 트로피아·그레니아는 1라운드에 투자하면 2라운드 전자제품(약 119G)을 못 사는 문제가 있었다.
- 화면을 고치면 `webapp/tests/ui_play.cjs`, `ui_advisor.cjs`, `ui_host.cjs`로 확인한다(웹 서버 없이 Playwright가 파일을 직접 넘긴다). 이 PC(Windows)에는 Playwright가 없어서 저장소 밖에 `playwright-core`와 설치된 Chrome을 쓰는 `playwright` 대리 모듈을 두고 `NODE_PATH`로 돌린다(2026-12-01, 방법은 `webapp/README.md`). 게임 화면 버튼은 trade.css·atlas.css의 공통 버튼 규칙이 덮으므로 `game.css`·`host.css`에서는 `.game`·`.host-page` 접두어로 쓴다.
- 게임 글꼴은 주아(`webapp/assets/fonts/jua/`, SIL OFL)를 저장소에 넣어 쓴다(학교 네트워크에서 외부 글꼴이 막힐 수 있음). 이모지 대신 `js/good-icons.js`의 `goodIcon`·`uiIcon` 그림 아이콘을 쓴다. 자원 6종 그림은 `assets/resources/*.png`(Codex 제작, 2026-11-29)이고 지도 엔진도 `resourceBase`로 같은 그림을 쓴다. 닫기 버튼은 `uiIcon('cross')`. 나라 국기는 `assets/flags/<나라>.png`(사용자, 2026-11-29: 도형 단순화, 실제 국기와 겹치지 않게 4개 수정), 배지·브랜딩 그림은 `assets/marks/`(사용자 2026-11-29).
- 조언 캐릭터 '마루 선장'(`webapp/js/advisor-ui.js`): 캐릭터 그림·말풍선 디자인은 GPT가 맡는다(사용자, 2026-11-27). 그림은 `face(mood)`(mood = '' | 'warn' | 'happy')와 `game.css`의 `.advisor*`만 바꾸면 된다. 지금 그림은 사용자가 넣은 `assets/advisor/female/{normal,warn,happy}.png`(2026-11-29)다. 조언 내용(`adviceFor`)과 안내 순서(`tour`)는 Claude가 맡는다. 첫 안내(`tour`, 7단계)는 설명하는 창을 실제로 연다(각 단계 `show`: 지도 → 창고 → 정산 달력 → 시장 → 목표 → 준비 완료 → 선장, 끝나거나 건너뛰면 지금 단계 창으로, 2026-12-02). 화면 검사는 안내를 먼저 건너뛴다(`[data-adv=tour-skip]`). 결과가 일률적이 되지 않게 조언을 규칙 경고(늘)와 전략 조언(단계에 따라 줄임)으로 나누고, 교사가 도움 수준(많이·보통·경고만·끔, 기본 보통)을 고른다. 수량·가격은 칸에 미리 채우지 않는다(사용자 결정 2026-11-28). 선장 말대로만 하는 학생은 보통 수준에서 모두 D(49~55점), 생각하는 학생은 90~95점이었다(`docs/advisor_follower.md`, 150판). 조언을 늘릴 때는 이 시뮬레이션을 다시 돌린다. 새 규칙·지구촌 조언은 `addonAdvice`(2026-12-01, Python 쪽 `follow_addons`). 선장이 저절로 열리는 것은 줄였다(2026-12-01): 새 경고만, 같은 경고는 라운드에 한 번, 코치 단계가 아니면 라운드당 한 번, 거래 단계 '모자라요'는 주민 요청 카드가 보여 주므로 열지 않음, 라운드 카드가 닫힌 뒤. 열리면 화면을 어둡게(`.advisor-dim`) 하고 선장과 조언이 가리키는 버튼(`.advisor-focus`, 그 HUD 묶음 `.advisor-lift`)만 밝게 한다. 어두운 막은 보기만 하고(누르면 그 아래가 눌림) 선장 밖을 누르면 말풍선이 닫힌다. 알림('!')이 있으면 얼굴이 통통 튀어 Playwright는 `click({ force: true })`로 누른다.
- 화면 겹침 정리(2026-12-02, `game.css` 끝 '겹침 정리'): 오른쪽 줄(144px) = 확대 버튼·(1180px 이하) 지구·미션·준비 완료 다이얼, 시장 창은 이 줄을 비운다(`right:144px`, 위쪽은 `fitMarket()`이 재고 막대·미션 패널 아래). 왼쪽 줄 = 메뉴(위, 키 860px 이하면 촘촘히)·선장(아래). 지도 나라 막대(`.wm-natbar`)는 선장 옆부터, 1180px 이하에서 지도 거래 표(`.wm-legend`) 숨김, 휴대폰은 둘 다 숨김. 바꾸면 `webapp/tests/ui_layout.cjs`로 확인.
- 화면 글자 줄이기(사용자 2026-12-02 '설명이 장황하다'): 학생 창은 숫자·짧은 구로 보이고 문장 설명은 줄인다. 규칙 설명은 제목 옆 '?' 버튼(`helpBtn(id)`·`helpText(id, html)`, `helpOpen`)으로 접어 둔다(지구 오염·기여·구호·정책 카드·은행·계약·협정). 학생 화면에는 교과서 쪽수를 쓰지 않는다(국제기구는 `ORG_SHORT` 한 줄, 전체 설명은 title). 정책 카드는 `CARD_SHORT`, 정산 문구는 `deadlineText()` 짧은 꼴('연료 1개 · 3R'), 배지는 `badgesHtml(true)`(아이콘, 얻은 것만 이름). 선장 조언·첫 안내·새 기능 소개는 두 문장 이하. 새 글을 넣을 때도 이 규칙을 따른다.
- 기능 차례로 열기·연습 항해(사용자 2026-12-02, 화면만, 규칙·점수는 그대로): `js/unlock.js`의 `FEATURES` 순서로 학생 메뉴가 열린다(1라운드 시장·목표·기록 → 1라운드 투자 단계 경영 → 2라운드 협상·계약 → 3라운드 지구촌·지구 → 3라운드 투자 단계 은행). 열리는 단계에 선장이 '새 기능' 소개를 한 번 저절로 열고(`unlock-*` 조언) 메뉴에 '새' 표시. 교사 설정 `unlock`(`step` 기본·`all`). 메뉴 '거래'는 '협상'으로 이름을 바꿨다(`data-win=trade` 그대로). 정산 달력(9라운드 표)은 늘 펼쳐 두지 않고 위쪽 라운드 표시(`button.res.turn`)나 정산 준비 칩을 누르면 '정산 달력' 창(`calendar`)으로 연다. 정산 내역(목표 창·칩·달력 창)은 바로 다음 정산 라운드 하나만 보인다(`nextDeadlines()`). 달력 표는 앞으로 3라운드만, 창고 열 없이, 필요 없는 물건 줄은 뺀다. 처음 나라 소개에는 정산 대신 나라 이야기(`js/nation-lore.js`: 가상의 수도·인구·기후·땅·역사(번호 없이 한 문단), 지도 지형·이웃과 맞춤)를 보이고 나라 창에도 같은 이야기를 보인다. 연습 항해 = `play.html?local=1&tutorial=1`(첫 화면 '연습 항해' 버튼): 트로피아·시드 7·선장 많이, 라운드마다 미션 2~3개(`js/tutorial-ui.js`, 넓은 화면은 오른쪽 위 재고 막대와 확대 버튼 사이 `#hud-mission`, 701~1180px는 오른쪽 줄, 휴대폰은 선장 옆 줄), 4라운드가 되면 끝 화면(`#tut-end`). 확인은 `webapp/tests/ui_tutorial.cjs`.
- 세계 사건 카드(선택 규칙, `docs/RULES_v1.md` 10절, 2026-11-28, 2026-11-30에 사회 3단원 「지구촌 사람들」 교과서 140~151쪽 내용(지구촌 문제 5장·노력 2장, 원인·질문·쪽수)으로 바꿈, 교사용 지도서는 사용자 로컬 `6_2_사회_3_지도서.pdf`): `classroom.Session(seed, students, events=False)`. 교사가 켤 때만, 2~8라운드 생산량만 바뀐다. 기본 끔이라 학생 0명 등가성은 그대로다. 기계는 주문 생산이라 생산 뒤에 더 만든다. 사건을 바꾸면 `webapp/tests/events_check.py`(E1~E4)와 `ui_events.cjs`를 다시 돌린다. 점수 균형은 거의 그대로였다(`docs/events_check.md`).
- 계약·관세·협정·시설·대출(RULES_v1 11절, 2026-11-30): 엔진은 `classroom.py`의 `ClassroomGame.settle_transaction`(관세, 세금 장부로 두 나라 사이 이동)·`settle_round`(공원 +5)와 `Session`의 `_make_contracts`·`_close_contracts`·`_repay_loans`·`_fta_*`·`_build`·`_loan`. 화면은 HUD '계약' 창(`dealsWindow`: 계약·협정·관세)과 '경영' 창(옛 투자 창, 2026-12-01: 경영 상황판 `dashboardHtml` + 경영 카드 칸 `policyHtml`(정책 3칸 `slots` + 산업 투자 4칸 `invest_slots`, 손패에 산업 카드·정책 카드, 효과 `policy_effects`) + 산업·주력·은행 `bankHtml`), 협정 제안은 알림 카드, 계약 마감·대출 상환은 목표 창 마감 목록. 계약 규칙·관세를 바꾸면 `webapp/tests/new_rules_check.py`를 다시 돌린다.
- 관세 보이기(2026-12-03, 사용자 '관세 체감이 없다', 규칙 그대로): 엔진 `tariff_log`에 거래마다 `saved`(협정·항구로 아낀 관세)·`gross`를 남기고(협정국 거래도 0G로 기록), 거래 보기(`_tx_view`)에 `tariff {amount, payer, collector, saved, fta}`, `state.tariff.by_round`. 화면은 협상 테이블 관세 영수증(`tariffReceipt`: 받을 돈 − 관세 = 실제로 받는 돈, 협정이면 아낀 돈), 시장 팔기 칸 관세율, 출항·입항 알림의 관세, 라운드 시작 카드 결산의 관세 줄(`tariffLine`). 다음 단계(사용자 2026-12-03 순서): ② 협상만 하는 거래(아래, 했음) → ③ 생산비(했음, RULES_v1 14절: 학생 나라 기준가 40%, `PROD_COST`, `Session(..., prod_cost=None)` = 협상 수업에서 켜짐, 라운드 시작 `_charge_production`, `state.production_cost`, 검증 `prodcost_check.py`·`docs/prodcost_check.md`, 학생 3명 점수 그대로·6명은 돈 바닥) → ④ 환경·공정 무역 정책 카드는 생산비 상승(했음: `CARD_COST_UP` 카드마다 +25%, 공정 무역은 `FAIRTRADE_OPEN`·`FAIRTRADE_MAX` 제값, `Session.card_cost_on`, 검증 `card_cost_check.py`·`docs/card_cost_check.md`). 돈이 모자라면 낼 수 있는 만큼만 생산(사용자 2026-12-03, `_charge_production`이 대표 산업 아닌 것·비싼 것부터 이번 라운드 물건을 주인 없음으로 되돌리고 `created`·`produced` 장부도 되돌림, `prod_log.cut`). 착한 카드 두 장을 일찍 사면 덜 만들어 3~5.5점 하락(메카니아 5.5로 5점 기준 실패, 기록만). 대책은 화면만(사용자 2026-12-03): 재생 에너지·공정 무역 카드에 돈 계획 `cardCostPlan`(생산비 라운드마다 약 +○G, 붙이면 남는 돈 / 다음 생산비, 모자라면 빨간 '덜 만들 수 있어요', 이번 라운드 만든 양 기준). 단계마다 사용자가 해 보고 다음으로.
- 협상만 하는 거래(RULES_v1 13절, 2026-12-03 ②단계): `Session(seed, students, events, market=True)`의 `market=False`가 새 수업(호스트 `RoomHost.market`, 저장 기록 `market`, 예전 저장은 값이 없으면 True로 이어감). 학생 `list`·`buy` 거부, 시세판 흥정 `bid`(`bid_floor`·`bid_price`, `BID_STEPS=3`), AI 먼저 사기 제안 `_ai_offers`(시장 사기 전에, `ClassroomGame.reserved`로 그만큼 `need`를 잡아 둠, 거래 끝에 풀어 줌 `_release`), 반대 가격 `counter`, 물물교환에 돈 얹기(`cash`, `cash_from`), AI 거절 때 반대 가격 `counter`, 학생 나라 모자란 물건 `peer_requests`, `market_open`. `sim_lib.export_measures`는 다리가 둘 이상인 거래를 기준 가치로 센다(원래 엔진 결과 그대로). 화면: 시장 창 `negoMarket`(시세판 흥정·사고 싶다는 제안·의뢰·팔기 제안), AI 사기 제안은 알림 카드 하나로 묶음, 협상 테이블 '돈도 얹기'·'그 값에 하기'. 확인 `webapp/tests/nego_check.py`(N2~N4), `docs/nego_check.md`. 예전 검증 스크립트(H·H2·HM·선장 추종 등)는 `market=True`(예전 방식)로 돈다. 학생 6명은 학생끼리 협상해야 점수가 나오고 예전보다 낮다(66~84점). 시세판·의뢰서(2026-12-04, 사용자 '예전 문장·시세판 어색·학생도 의뢰서'): 시세판은 한 줄 = 한 나라(`boardRow`, '만드는 나라'(`profiles.levels`)·'남는 것' 표시, 만드는 나라 먼저·싼 값 순, 고른 줄 `bidPick`만 흥정 칸, 처음엔 맨 위 줄 열림), 창 제목 '시세판', 단계 이름 '판매 등록' → '협상 준비'(`phase_label`, play·교사 화면도). 학생 의뢰서 `want`·`unwant`(`Session.wants`, `WANT_OPEN=2`, `WANT_ANSWERS=3`, `_answer_want`가 AI '팔게요' 제안(`kind='sell'`, `ai`, `want`, 숨김 `oids`·`min_unit`), 받기 `_take_ai_sale`, 깎기는 `_counter`의 sell 갈래), 다른 학생에게는 `peer_requests`의 `posted`. 화면 `wantsHtml`, 알림 '의뢰서에 답이 왔어요'.
- 지구촌(RULES_v1 12절, 2026-12-01): 엔진 `Session._pollute`·`_plan_climate`·`_donate`·`contrib_points`, `ClassroomGame.climate_prod`·`crisis_rounds`, 결과 점수는 `_results`에서 학생이 있을 때만 바꾼다. 화면은 오른쪽 위 지구(`drawGlobe`, `#hud-globe`: 오염될수록 검게, 2026-12-01에 HUD 오염 칩 `gaugeChip`을 대신함)와 '지구촌' 창(`globeWindow`: 게이지·기여·구호), 교사 방 카드에 게이지. 계수를 바꾸면 `webapp/tests/globe_check.py`를 다시 돌린다.
- 의뢰 게시판(`state.requests`, `classroom.ai_requests`, 2026-11-29): AI 나라가 직접 거래로 사 줄 물건을 `_ai_answer`와 같은 계산으로 보여 준다(읽기만). 대답 계산을 바꾸면 `webapp/tests/requests_check.py`를 다시 돌린다. 원자재가 안 팔리는 문제로 AI 전용 3개국 생산을 줄이는 실험은 판매가 늘지 않아 채택하지 않았다(`docs/supply_cut.md`).
- 재미 요소(`webapp/js/fun-ui.js`, 2026-11-28): 거래 연출·효과음, 라운드 시작 카드(결산 + 바닷길 신문), 업적 배지, 시상식, 지도 마을 분위기(`setMood`), 교사 무역로 다시 보기. 상태를 읽기만 하고 점수·규칙에 영향을 주지 않는다(배지도 점수 아님). 라운드 카드가 화면을 덮으므로 화면 검사 스크립트는 `.fun-card [data-fun=close]`로 닫는다. 확인은 `webapp/tests/ui_fun.cjs`.
- 세계 지도의 디자인은 Claude가 맡는다(사용자, 2026-11-24). 데모는 `version2/world-map-demo.html`, 게임용은 `webapp/js/world-engine.js`이고 둘에 같은 `createWorldMap`이 들어 있으므로 함께 고친다. 게임은 `political: false`, `theme: 'game'`(지도 컨트롤을 HUD 톤으로)으로 쓰고 학생 화면은 `card: false`, 첫 화면 배경은 `controls: false, labels: false`(조작 버튼·이름표 없음, 전체 지도 고정)다. 지도 이름표·항구·나라 버튼의 국기는 `flagBase`(학생·교사 화면이 `assets/flags/`를 넘김, 없으면 대표 물건 아이콘)로 그린다. 첫 화면도 3D 지도를 그리므로 학교 기기 성능 확인 대상이다. 데모 기본도 게임과 같은 지도이고 `?political`이면 예전 정치 색 지도다. 지도를 고치면 `webapp/tests/map_audit.cjs`로 뜨거나 묻힌 물건·끊긴 길이 0인지 확인한다(물 위 길 1곳은 항구 부두). 물건·길·강은 화면에 그려지는 지형 높이 `meshH`에 놓는다. 해안은 바다까지 거리 `CD`로 모래사장·절벽을 나누고, 산업 하나가 레벨 3이 되면 고개 길이 터널로 바뀐다. three.js는 r128 고정(`webapp/assets/world/vendor/`). 성능(2026-11-29): Tripo 모델은 불러올 때 `simplifyGeo`로 가벼운 모델을 같이 만들어 멀리서는 그것을 그린다(`THREE.LOD`, 배·비행기·산업 건물 인스턴스도 카메라 거리로 고름). 그림자는 가까이(z<0.5)서만, 멀리(z>0.64)서는 성긴 지형(`terrGeoFar`)을 쓰고, 느린 기기(프레임 간격 40ms 초과)는 해상도·그림자 품질을 자동으로 낮춘다. 첫 화면은 `maxFps: 30`. 측정은 `getState()`의 `tris`·`cpu`·`gap`, 물체별 삼각형은 `triScan()`. Tripo 원본 4K 모델은 `version2/assets/models/`에 로컬로만 두고, 경량화본만 저장소에 넣는다.

## 저장소에 없는 대형 파일

`trade_v17/operating_results/`의 대형 원본 6개(약 359MB)는 GitHub 용량 제한 때문에 넣지 않았다. 목록과 SHA-256은 `README.md`에 있다. 전체 원장 재검산이나 `recompute_v17.py` 재실행에만 필요하다. 그 결과를 요약한 `claude_review/games_compact.json.gz`는 저장소에 있다.
