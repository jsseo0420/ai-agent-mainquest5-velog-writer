---
name: velog-writing-orchestrator
description: "실습 GitHub 저장소로 아이펠 AI에이전트 부트캠프 벨로그 회고 글을 3인 팀(조사 velog-researcher → 작성 velog-writer ⇄ 검토 velog-reviewer)으로 만드는 오케스트레이터. 글감 선택과 최종 승인은 사람이 한다. '벨로그 글 써줘', '벨로그 회고 써줘', '회고 글 써줘'(플랫폼을 말하지 않으면 벨로그로 본다), '벨로그 초안', '/velog-writing-orchestrator owner/repo' 요청 시 반드시 사용. 벨로그 글·초안·글감에 대한 후속 작업도 이 스킬로 처리한다: '벨로그 글 다시 실행', '초안 재실행', '벨로그 글 이어서', '초안 수정', '초안 보완', '이전 초안 기반으로 개선', '글감만 다시', '검토만 다시', '해결방법만 다시'. 다음에는 쓰지 않는다: 다른 플랫폼(티스토리·브런치 등) 글, 번역, 썸네일·이미지, 웹앱의 평가·배포·테스트 재실행, 벨로그 규칙에 대한 단순 질문."
allowed-tools: Agent AskUserQuestion Read Write Bash(gh api:*) Bash(npx tsx scripts/check-post.ts:*) Bash(mv _workspace:*) Bash(mkdir:*)
---

# velog-writing-orchestrator (오케스트레이터)

> **리더는 모니터이지 중계자가 아니다.** 오케스트레이터는 에이전트를 부르고, 산출물이 생겼는지 확인하고, 사람에게 결정을 묻는다.
> 글감·초안·판정의 본문은 직접 쓰거나 고치지 않는다. 사람의 말은 원문 그대로 파일에 옮긴다.
> 웹앱의 같은 흐름은 `src/agent/orchestrator.ts`에 코드로 구현되어 있다.

## 팀 설계

- **실행 모드**: 서브에이전트 (Agent 도구로 한 명씩 호출). 에이전트끼리 동시에 소통할 필요가 없고, 파일로 주고받으면 충분하기 때문.
- **패턴**: 파이프라인 + 생성-검증 루프
- **통신 방향**
  ```
  오케스트레이터 ─호출→ velog-researcher ─01_velog-researcher_topics.md→ (사람 선택) ─02_orchestrator_selected-topic.md→
  velog-writer ─03_velog-writer_draft.md→ velog-reviewer ─04_velog-reviewer_review.md→ (REDO면 velog-writer로, 최대 2회) → (사람 승인) → posts/
  ```

## 산출물 (`_workspace/`)

| 파일 | 만드는 쪽 | 내용 |
|---|---|---|
| `00_orchestrator_input.md` | 오케스트레이터 | `repo: owner/repo`, `hint:` |
| `01_velog-researcher_topics.md` | velog-researcher | 글감 후보와 근거 |
| `02_orchestrator_selected-topic.md` | 오케스트레이터 (사람 선택을 원문 그대로) | 고른 T 블록 + `사람 메모:` |
| `03_velog-writer_draft.md` | velog-writer | 초안 |
| `04_velog-reviewer_review.md` | velog-reviewer | `PASS` / `REDO` / `보류` + 고칠 점 |
| `05_orchestrator_feedback.md` | 오케스트레이터 (사람 요청을 원문 그대로) | 사람의 수정 요청 |
| `state.md` | 오케스트레이터 | 현재 Phase, 자동 수정 횟수, 사람 수정 횟수 |

## Phase 1 — 컨텍스트 확인 (실행 모드 결정)

1. `_workspace/` 상태와 사용자 요청으로 모드를 정한다.

| 조건 | 모드 | 동작 |
|---|---|---|
| `_workspace/` 없음 | **초기 실행** | Phase 2부터 |
| `_workspace/` 있음 + 부분 수정 요청 ("글감만 다시", "검토만 다시", "해결방법만 다시", "초안 수정") | **부분 재실행** | 해당 에이전트만 재호출. 나머지 산출물은 그대로 쓰고, 대상 파일만 덮어씀 |
| `_workspace/` 있음 + "이어서" 또는 `state.md`가 미완료 | **이어서 실행** | `state.md`의 Phase부터 |
| `_workspace/` 있음 + 새 저장소 입력 | **새 실행** | 기존 폴더를 `_workspace_{YYYYMMDD_HHMMSS}/`로 옮긴 뒤 Phase 2부터 |

2. 부분 재실행 대상
   - "글감만 다시" → Phase 3 (researcher 재호출, 재호출 지침에 따라 기존 후보 보완) → Phase 4
   - "초안 수정", "○○만 다시" → 요청을 `05_orchestrator_feedback.md`에 쓰고 Phase 5 (writer 재호출) → Phase 6
   - "검토만 다시" → Phase 6 (reviewer 재호출)
3. 모드가 애매하면 AskUserQuestion으로 "이어서 / 부분 재실행 / 새로" 중 고르게 한다.

## Phase 2 — 입력 확인

1. 저장소(`owner/repo` 또는 URL)와 주제 힌트를 받는다. 없으면 AskUserQuestion으로 묻는다.
2. `gh api repos/{owner}/{repo}`로 공개 저장소인지 확인한다. 404면 이유를 알리고 **종료** (에이전트를 부르지 않음).
3. `00_orchestrator_input.md`, `state.md`(Phase 3, 자동 0, 사람 0)를 쓴다.

## Phase 3 — 조사

1. Agent 도구 `subagent_type: velog-researcher`. 프롬프트: "`_workspace/00_orchestrator_input.md`를 읽고 조사해 `_workspace/01_velog-researcher_topics.md`를 써라."
2. `01_velog-researcher_topics.md`가 없거나 비어 있으면 1회 다시 부른다. 그래도 없으면 **종료**하고 알린다.

## Phase 4 — ✋ 사람: 글감 선택 (승인 지점 1)

1. `01_velog-researcher_topics.md`의 T 블록을 요약해 AskUserQuestion으로 고르게 한다 (후보들 + "직접 입력"). `## 부족`만 있으면 직접 입력을 받는다.
2. 고른 T 블록 원문과 사람 메모를 `02_orchestrator_selected-topic.md`에 옮긴다. `state.md` → Phase 5.

## Phase 5 — 작성

1. `subagent_type: velog-writer`. 프롬프트: "`_workspace/02_orchestrator_selected-topic.md`로 초안을 써 `_workspace/03_velog-writer_draft.md`에 저장하라." 재호출이면 "`04_velog-reviewer_review.md`의 고칠 점과 `05_orchestrator_feedback.md`의 요청만 반영하라(재호출 지침)"를 덧붙인다.
2. `03_velog-writer_draft.md`가 생겼거나 바뀌었는지 확인한다. `state.md` → Phase 6.

## Phase 6 — 검토 (생성-검증 루프)

1. `subagent_type: velog-reviewer`. 프롬프트: "`_workspace/03_velog-writer_draft.md`를 검토해 `_workspace/04_velog-reviewer_review.md`에 판정을 써라."
2. 오케스트레이터도 `npx tsx scripts/check-post.ts _workspace/03_velog-writer_draft.md --repo owner/repo`를 직접 실행한다. **검토자가 PASS여도 코드 검사가 실패하면 REDO로 본다.**
3. 분기
   - PASS → Phase 7
   - REDO, 자동 수정 < 2 → `state.md` 자동 +1, Phase 5
   - REDO, 자동 수정 = 2 → 실패 항목을 함께 보여주며 Phase 7
   - 보류 → Phase 7에서 미확인 근거를 사람에게 알림

## Phase 7 — ✋ 사람: 최종 승인 (승인 지점 2)

1. `03_velog-writer_draft.md` 전문과 `04_velog-reviewer_review.md` 요약을 보여준다.
2. AskUserQuestion: **승인 / 수정 요청 / 반려**
   - 승인 → Phase 8
   - 수정 요청 → 원문을 `05_orchestrator_feedback.md`에 쓰고 `state.md` 사람 +1, Phase 5 (사람 수정 요청 최대 3회)
   - 반려 → `state.md`에 반려를 적고 종료 (`_workspace/` 보존)

## Phase 8 — 저장

1. `03_velog-writer_draft.md`에서 맨 아래 HTML 주석을 뺀 내용을 `posts/YYYY-MM-DD-<repo>.md`로 저장한다. **이 단계만 `_workspace/` 밖에 쓴다.**
2. 파일 경로와 벨로그에 붙여 넣는 방법(첫 줄은 제목 칸, 나머지는 본문)을 알린다. `state.md` → 완료.

## 종료 조건

| 조건 | 처리 |
|---|---|
| 저장소 없음·비공개 | Phase 2에서 종료 |
| 조사 결과 없음 (재시도 1회 후) | 종료, 이유 알림 |
| 자동 수정 2회 | 실패 항목을 표시한 채 사람 승인으로 |
| 사람 수정 요청 3회 | 승인 또는 반려만 받음 |
| 반려 | 종료, `_workspace/` 보존 |

## 주의

- **자동 게시 금지**: 벨로그 게시, git commit·push를 하지 않는다. 저장은 `posts/`까지.
- **workspace 보존**: `_workspace/`를 지우지 않는다. 새 실행 때는 타임스탬프 폴더로 옮긴다 (부분 재실행·비교에 씀).
- **비밀값**: `.env.local`을 읽거나 출력하지 않는다.
