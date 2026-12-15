# AGENTS.md — 벨로그 글쓰기 에이전트

코딩 에이전트(Claude Code, Codex 등)와 사람이 이 저장소에서 일할 때 먼저 읽는 안내입니다.
서비스 설명은 [README.md](README.md), 기획은 [PRD.md](PRD.md)에 있습니다.

## 이 저장소는 무엇인가

실습 GitHub 저장소 URL을 받아 조사 → 글감 선택(사람) → 작성 → 검토 → 승인(사람) 순서로 벨로그 회고 초안을 만드는 Next.js 웹앱입니다.
LLM은 Gemini API(`@google/genai`), DB는 Postgres(배포: Neon, 로컬: PGlite)입니다.

## 요청별로 먼저 읽을 파일

| 요청 상황 | 먼저 읽을 파일 |
|---|---|
| 기능 추가·변경 (무엇을 만들어야 하나) | `PRD.md` |
| 도구 추가·수정 (스키마, 설명, 권한) | `src/agent/tools.ts` |
| 에이전트 루프, 종료 조건, 상태 | `src/agent/loop.ts`, `src/agent/orchestrator.ts`, `src/lib/config.ts` |
| 프롬프트 수정 | `src/agent/prompts.ts` |
| 모델·혼잡 대응·비용 | `src/agent/llm.ts`, `src/lib/pricing.ts` |
| 벨로그 글 규칙 | `rules/벨로그 제목.md`, `rules/벨로그 내용.md`, `src/lib/rules.ts` |
| 벨로그 글을 직접 써 달라는 요청 | `.claude/skills/velog-writing-orchestrator/SKILL.md` (오케스트레이터) |
| 에이전트 팀·스킬 설계 | `.claude/skills/harness-builder/SKILL.md` (메타스킬) |
| 평가·실험 | `eval/scenarios.json`, `eval/configs.ts`, `docs/experiments.md`, `docs/failures.md` |
| 배포·환경변수 | `README.md`의 실행 방법, `.env.example` |

## 명령어

```bash
npm run dev            # 로컬 서버 http://localhost:3000 (.env.local 필요)
npm run build          # 프로덕션 빌드
npx tsc --noEmit -p .  # 타입 검사
npx eslint .           # lint
npm run test:tools     # LLM 없이 GitHub 도구·규칙 검사·근거 검증·실패 처리 시험
npm run test:mcp       # MCP 서버 시험
npm run eval -- --config baseline [--only S1,S4] [--base <URL>]   # 평가 (EVAL_SECRET 필요)
npm run eval:report    # eval/results → docs/experiments.md, docs/failures.md 표 갱신
```

코드를 고친 뒤에는 최소한 `npx tsc --noEmit -p .`, `npx eslint .`, `npm run test:tools`를 통과시킵니다.

## 반드시 지킬 것

1. **비밀값을 커밋하지 않는다.** `.env.local`(Gemini 키, GitHub 토큰, 평가 비밀값)은 `.gitignore`에 있다. 커밋 전에 스테이징된 내용에 `github_pat_`, `AIza`, `postgres://...:...@` 같은 문자열이 없는지 확인한다.
2. **에이전트에게 쓰기 도구를 주지 않는다.** 데이터를 바꾸는 도구는 `save_post` 하나뿐이고, 사람이 승인할 때만 서버(`decide()`)가 실행한다. 새 도구는 읽기 전용으로 만들고, 쓰기가 필요하면 사람 승인 단계 뒤에 둔다.
3. **GitHub 도구는 실행의 저장소만 읽는다.** 도구 입력으로 owner/repo를 받지 않는다. 서버가 `ToolContext.run`의 저장소를 넣는다.
4. **모든 도구 입력에 `reason`을 둔다.** 실행 로그에 "왜 호출했는지"로 표시된다.
5. **모델 판단만 믿지 않는다.** 규칙 준수와 근거(커밋 SHA·파일 경로)는 코드(`checkPostRules`, `verifyReferences`)로 다시 검사한다.
6. **종료 조건을 없애지 않는다.** 도구 호출·LLM 호출·자동 수정·비용·시간 한도는 `src/lib/config.ts`의 `LIMITS`에 모여 있다.
7. **대화 기록은 덧붙이기만 한다.** `run.messages`의 앞부분을 고치거나 지우지 않는다 (Gemini 생각 서명이 깨지고, 이어서 실행이 어긋난다).
8. **평가 결과를 지어내지 않는다.** `docs/experiments.md`, `docs/failures.md`, `docs/acceptance.md`의 숫자는 실제 실행 결과(`eval/results/*.json`)에서만 가져온다.

## 폴더 구조

```
src/agent/      tools(도구) · prompts · llm(Gemini 호출·대체 모델) · loop(에이전트 루프) · orchestrator(상태 머신·사람 개입)
src/lib/        db · repo(DB 함수) · github · rules(규칙 검사) · references(근거 검증) · config(설정·한도) · pricing
src/app/        화면(S1 홈, S2 실행 상세, S3 결과, S4 대시보드)과 API
rules/          벨로그 규칙 파일 (규칙 읽기 도구가 읽음)
mcp/            벨로그 규칙 MCP 서버
.claude/        Claude Code 하네스 (에이전트·스킬). 진입점은 CLAUDE.md의 하네스 포인터
_workspace/     하네스 중간 산출물 (커밋 안 함)
posts/          승인된 벨로그 글
eval/           평가 시나리오·설정·결과
scripts/        시험·평가·보고서·글 검사 스크립트
docs/           실험 결과, 실패 사례, 수용 기준 점검, 화면 캡처
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
