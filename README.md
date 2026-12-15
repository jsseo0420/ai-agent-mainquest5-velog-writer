# 벨로그 글쓰기 에이전트

> 아이펠 AI에이전트 부트캠프 Main Quest 5 — 내 도메인의 반복 업무를 대신 처리하는 에이전틱 워크플로 서비스

실습 GitHub 저장소 URL을 넣으면 에이전트가 README·커밋·이슈를 직접 조사해 **트러블슈팅 글감**을 찾습니다. 사람이 글감을 고르면 정해진 규칙에 맞춰 **벨로그 회고 초안**을 쓰고, 스스로 검토해 고친 뒤 사람의 승인을 받아 저장합니다.

- 배포 URL: **https://ai-agent-mainquest5-velog-writer.vercel.app**
- 기획 문서: [PRD.md](PRD.md)
- 실험 결과: [docs/experiments.md](docs/experiments.md) · 실패 사례: [docs/failures.md](docs/failures.md) · 수용 기준 점검: [docs/acceptance.md](docs/acceptance.md)

## 무엇을 해 주나

| 구분 | 내용 |
|---|---|
| 반복 업무 | 실습을 끝낼 때마다 저장소를 다시 훑어보고, 트러블슈팅 글감을 골라, 형식에 맞춰 회고 글 쓰기 |
| 입력 | 공개 GitHub 저장소 URL, (선택) 주제 힌트 |
| 결과물 | 규칙을 지킨 벨로그 마크다운 초안 1편 + 근거(커밋·파일) 링크 → 복사·`.md` 다운로드 |
| 글쓰기 규칙 | 제목은 `[아이펠 AI에이전트 부트캠프]`로 시작 / 본문은 `한줄 요약`으로 시작 → `왜 썼는가` → `트러블슈팅` → `해결방법` → `배운점` ([rules/](rules)) |

## 워크플로

```
저장소 URL ─▶ ① 조사 에이전트 ──(GitHub 읽기 도구)──▶ 글감 후보 2~3개 + 근거
                                                      │
                                       ✋ 사람: 글감 선택·수정  (승인 지점 1)
                                                      │
              ② 작성 에이전트 ──(규칙 읽기·규칙 검사)──▶ 초안
                     ▲                                │
                     └── 고칠 점 (최대 2회) ── ③ 검토 에이전트 ──(규칙 검사·근거 검증)
                                                      │
                                       ✋ 사람: 승인 / 수정 요청 / 직접 편집 / 반려  (승인 지점 2)
                                                      │
                                         save_post (승인 버튼으로만 실행) ─▶ 결과 화면
```

## 구현 요약 (평가 기준별)

### 1. 도구 연결 — 입력·출력 스키마, 실패 처리, 권한 최소화

| 도구 | 종류 | 권한 | 사용하는 에이전트 |
|---|---|---|---|
| `github_get_repo` / `github_list_commits` / `github_get_commit` / `github_get_file` / `github_list_issues` | 외부 API (GitHub REST) | 읽기 전용. **저장소를 입력으로 받지 않고 서버가 실행의 저장소만 넣음** | 조사 (작성은 commit·file만) |
| `get_writing_rules` | 파일 읽기 | `rules/` 폴더만 | 작성 |
| `check_post_rules` | 코드 함수 (결정적 검사) | 부작용 없음 | 작성·검토 |
| `verify_references` | 코드 + GitHub API | 읽기 전용 | 검토 |
| `submit_topics` / `submit_draft` / `submit_review` | 단계 종료(제출) 도구 | 서버가 검증 후 수락 | 각 에이전트 |
| `save_post` | DB 쓰기 | **에이전트에게 주지 않음.** 사람이 승인할 때만 서버가 실행 | 서버 |

- 스키마·설명: [src/agent/tools.ts](src/agent/tools.ts) — 모든 도구 입력에 `reason`(왜 호출하는지)이 필수라 트레이스에 이유가 남습니다. 설명은 "언제 쓰는지 / 쓰지 말아야 할 때 / 다음에 이어 쓸 도구"를 적은 상세판과 한 줄판 두 가지(실험 E2).
- 실패 처리: GitHub 5xx·네트워크 오류 2회 재시도(1초→3초) / 사용량 한도는 즉시 실행 중단 / 404는 `is_error` 결과로 돌려 에이전트가 다른 경로 선택 / 스키마와 다른 입력은 오류와 이유를 돌려줌 / Gemini 혼잡(429·5xx)·시간 초과는 같은 모델로 1회 재시도 후 가벼운 대체 모델로 전환, 그래도 실패하면 실패 처리(이어서 실행 가능) / 안전 필터·출력 잘림은 실패 처리, 잘못된 형식의 함수 호출·빈 응답은 2회까지 다시 요청 / 없는 저장소는 에이전트를 돌리지 않고 바로 실패.
- 환각 방지: `submit_topics`는 서버가 근거 SHA·경로를 GitHub에서 확인하고 없으면 거절합니다. 초안도 서버가 코드로 규칙·근거를 다시 검사하며, 검토 에이전트가 승인해도 코드 검사가 실패하면 통과시키지 않습니다.

### 2. 에이전트 루프 & 오케스트레이션

- 직접 구현한 도구 호출 루프 ([src/agent/loop.ts](src/agent/loop.ts)) + 상태 머신 ([src/agent/orchestrator.ts](src/agent/orchestrator.ts)). Google Gen AI SDK(`@google/genai`)의 함수 호출을 씁니다.
- 상태: `queued → researching → awaiting_topic → writing(작성↔검토) → awaiting_approval → completed` (+ `failed`, `cancelled`)
- **이어서 실행**: 어시스턴트 응답과 도구 결과를 한 쌍으로 매 반복 DB에 저장합니다. 요청 1번은 약 45초만 진행하고 저장한 뒤 응답하므로, 서버리스 시간 제한이나 오류로 끊겨도 마지막 저장 지점부터 다시 시작합니다. 실패한 실행은 "이어서 실행" 버튼으로 같은 단계부터 재개합니다. 같은 실행을 두 요청이 동시에 진행하지 않도록 DB 잠금을 둡니다.
- **종료 조건**: 조사 도구 호출 15회 · 작성 8회 · 검토 6회 / 단계당 LLM 호출 20회 / 자동 수정 2회 / 사람 수정 요청 3회 / 실행당 비용 $0.50 / 실행 시간 10분(사람 대기 제외) / 하루 실행 30회. 제출 없이 멈추면 2번까지 다시 요청하고 그 뒤에는 "중간 포기"로 실패 처리합니다.
- **멀티 에이전트**: 조사(Gemini 3.8 Flash) → 작성(Gemini 3.8 Flash) → 검토(Gemini 3.5 Flash-Lite). 단일 에이전트 구성과 비교 실험(E1).

### 3. 사람 개입 & 관찰 가능성

- 승인 지점: 글감 선택(후보 수정·직접 입력·메모 가능) / 초안 승인(승인·수정 요청·직접 편집 후 승인·반려)
- 실행 상세 화면에 스텝별 **종류(LLM·도구·사람·시스템), 에이전트, 이유(생각 요약 또는 `reason`), 입력·출력, 소요 시간, 토큰(입력·캐시·출력), 비용**을 시간 순서대로 표시합니다. 단계별 시간·비용 막대로 병목을 확인합니다.
- 결과 화면은 에이전트의 "완료" 메시지가 아니라 **DB에 저장된 최종본**을 보여 줍니다 (규칙 검사 결과, 근거 링크 포함).
- 대시보드: 실험 설정별 완료율·규칙 준수율·근거 정확도·시간·비용, 에이전트별 누적 시간·비용.

### 4. 실험 & 평가

- 평가 세트: 본인의 실제 실습 저장소 8개 시나리오 ([eval/scenarios.json](eval/scenarios.json)) — 정상 6개(힌트 있는 경우 포함), 글감 부족 1개, 없는 저장소 1개
- 실험 설정 ([eval/configs.ts](eval/configs.ts)): 기준 / E1 단일 에이전트 / E2 도구 설명 한 줄 / E3 모델 조합 / E4 검토 없음 / E5 힌트 없는 프롬프트
- `npm run eval -- --config <설정>` → `npm run eval:report` 로 [docs/experiments.md](docs/experiments.md)와 [docs/failures.md](docs/failures.md)의 표를 자동 갱신합니다.

**결과 요약** (배포 URL에서 7개 설정 × 8개 시나리오 = 56건, 2026-12-15)

| 설정 | 기대대로 끝남 | 규칙·근거 | 평균 시간 | 평균 비용(환산) | 비고 |
|---|---|---|---|---|---|
| **baseline (채택)** | 8/8 | 100% | 169초 | $0.033 | 글감 사람 대조 5/6 적합 |
| E1 단일 에이전트 | 7/8 | 100% | 50초 | $0.012 | 커밋 1개 저장소에서 근거 없는 글을 끝까지 씀 (F3) |
| E2 도구 설명 한 줄 | 8/8 | 100% | 178초 | $0.027 | 없는 근거 제출이 baseline의 약 3배 |
| E5 힌트 없는 프롬프트 | 7/8 | 100% | 145초 | $0.024 | 자동 글감 적합 최저, 분당 한도 실패 1건 |

모델 비교(E3)는 무료 등급 혼잡으로 요청한 모델이 거의 응답하지 않아 결론을 내지 않았습니다. 전체 표와 분석은 [docs/experiments.md](docs/experiments.md), 실패 사례 F1~F4는 [docs/failures.md](docs/failures.md), 수용 기준 A1~A6(모두 통과)은 [docs/acceptance.md](docs/acceptance.md)에 있습니다.

### 5. 확장

- **Claude Code 하네스** ([.claude/](.claude)): 메타스킬 `harness-builder`로 설계한 조사·작성·검토 에이전트 3개(교재 8섹션 구조), 에이전트별 스킬 3개, 오케스트레이터 `velog-writing-orchestrator`(재실행·부분 재실행 지원). 진입점은 [CLAUDE.md](CLAUDE.md)의 `## 하네스:` 포인터. 메타스킬 Phase 6 검증 결과는 [docs/harness-test-report.md](docs/harness-test-report.md) (구조 검사 69개 통과, With/Without 비교)
- **MCP 서버** ([mcp/server.mts](mcp/server.mts)): 웹앱과 같은 규칙·검사 코드를 `get_writing_rules`, `check_post_rules`, `verify_references` MCP 도구로 노출 → Claude Code에서도 같은 규칙으로 글을 쓰고 검사
- 멀티 에이전트(조사·작성·검토), 검토 에이전트 판단 + 코드 검사 이중 확인, 실시간 진행 UI

## 화면

| 화면 | 경로 | 내용 |
|---|---|---|
| S1 홈 | `/` | 저장소 URL·주제 힌트 입력, 최근 실행 |
| S2 실행 상세 | `/runs/[id]` | 단계 진행, 실시간 트레이스, 글감 선택·초안 승인 패널 |
| S3 결과 | `/runs/[id]/result` | 최종본 미리보기·원문, 복사·다운로드, 근거, 규칙 검사 |
| S4 대시보드 | `/dashboard` | 실험 비교 표, 병목, 전체 실행 |

### S1 홈
![홈](docs/screenshots/s1-home.png)

### S2 실행 상세 — 단계 진행과 실행 로그(트레이스)
LLM·도구·사람·시스템 스텝마다 이유, 시간, 비용이 남습니다. 혼잡할 때 대체 모델로 넘어가는 과정(노란색), 스키마 오류로 거절된 제출을 에이전트가 고쳐 다시 내는 과정(빨간색 → 다음 스텝)도 보입니다.
![실행 상세](docs/screenshots/s2-run-trace.png)

### S3 결과 — DB에 저장된 최종본
![결과](docs/screenshots/s3-result.png)

### S4 대시보드
![대시보드](docs/screenshots/s4-dashboard.png)

## 실행 방법

### 로컬

```bash
npm install
cp .env.example .env.local   # GEMINI_API_KEY 입력 (Google AI Studio에서 무료 발급)
npm run dev                  # http://localhost:3000
```

`DATABASE_URL`을 비우면 로컬 내장 Postgres(PGlite, `.data/pglite`)에 저장합니다.

### 시험

```bash
npm run test:tools   # LLM 없이 GitHub 도구·규칙 검사·근거 검증·실패 처리 시험
npm run test:mcp     # MCP 서버 시험
```

### 평가

```bash
# 서버와 같은 EVAL_SECRET을 .env.local에 두고, 서버를 띄운 상태에서
npm run eval -- --config baseline
npm run eval -- --config E1-single --only S1,S3,S4
npm run eval:report
```

### 배포 (Vercel)

1. GitHub에 올린 저장소를 Vercel에서 Import
2. Storage에서 Postgres(Neon) 연결 → `DATABASE_URL` 자동 등록 (CLI: `vercel integration add neon --billing-plan free_v3`)
3. 환경변수: `GEMINI_API_KEY`(필수), `GITHUB_TOKEN`(권장, 공개 저장소 읽기 전용), `EVAL_SECRET`(평가용), `DAILY_RUN_LIMIT`
4. 배포 후 [docs/acceptance.md](docs/acceptance.md)의 수용 기준으로 다시 확인

### MCP 서버를 Claude Code에 등록

```bash
claude mcp add velog-rules -- npx tsx mcp/server.mts
```

## 환경변수

| 이름 | 필수 | 설명 |
|---|---|---|
| `GEMINI_API_KEY` | ✓ | Gemini API 키 (Google AI Studio) |
| `DATABASE_URL` | 배포 시 ✓ | Postgres 연결 문자열 (Neon). 비우면 로컬 PGlite |
| `GITHUB_TOKEN` | | 공개 저장소 읽기 전용 토큰. 없으면 GitHub API 시간당 60회 |
| `EVAL_SECRET` | | 평가 실행(`evalTag`) 허용용 비밀값 |
| `DAILY_RUN_LIMIT` | | 하루 실행 수 (기본 30) |
| `MAX_COST_PER_RUN_USD` | | 실행당 비용 한도 (기본 0.5) |
| `GEMINI_FALLBACK_MODEL` | | 혼잡할 때 넘어갈 모델 (기본 `gemini-3.5-flash-lite`) |
| `RESEARCHER_MODEL` / `WRITER_MODEL` / `REVIEWER_MODEL` | | 에이전트별 모델 |

## 폴더 구조

```
PRD.md                     기획 문서
rules/                     벨로그 제목·본문 규칙 (규칙 읽기 도구가 읽는 파일)
src/agent/                 에이전트: tools(도구), prompts, llm(호출·기록), loop(루프), orchestrator(상태 머신·사람 개입)
src/lib/                   DB(Neon/PGlite), GitHub 클라이언트, 규칙 검사, 근거 검증, 단가
src/app/                   화면 S1~S4와 API
mcp/server.mts             MCP 서버 (확장)
eval/                      평가 시나리오, 실험 설정, 결과
scripts/                   도구 시험, MCP 시험, 평가 실행, 보고서 생성
docs/                      실험 결과, 실패 사례, 수용 기준 점검
```

## 기술 스택

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Google Gen AI SDK (Gemini) · Postgres (Neon / PGlite) · Zod · MCP TypeScript SDK · Vercel
