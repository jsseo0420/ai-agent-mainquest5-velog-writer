---
name: post-review
description: 벨로그 초안 검토 체크리스트 (규칙, 근거 존재, 지어낸 코드·오류 메시지, 글감 일치). velog-reviewer 에이전트가 사용한다.
---

# post-review — 초안 검토 체크리스트

## 1. 코드 검사 (반드시 실행, 결과 인용)

- `check_post_rules` (MCP) 또는 `npx tsx scripts/check-post.ts _workspace/03_velog-writer_draft.md`
- `verify_references` (MCP) 또는 `npx tsx scripts/check-post.ts _workspace/03_velog-writer_draft.md --repo owner/repo`
- 하나라도 실패하면 **REDO**

## 2. 지어낸 내용 찾기 (이 저장소의 실제 실패 사례 F1에서 나온 항목)

| 확인 | 방법 | 실패 예 |
|---|---|---|
| 코드 블록 | 근거 커밋 diff에 같은 코드가 있는지 | diff에 없는 함수가 나옴 |
| 오류 메시지·로그 | diff·README에 그 문구가 있는지 | `google.api_core.exceptions.NotFound: ...` 처럼 원문에 없는 오류 문구 (실패 사례 F1) |
| 수치 | README·실험 표에 그 숫자가 있는지 | "80% 이상" 같은 근거 없는 비율 |
| 파일 경로 | `verify_references`로 확인 | 없는 경로 |

## 3. 글감 일치

- 본문의 문제·원인·해결이 `02_orchestrator_selected-topic.md`와 같은가
- 글감에 없는 다른 문제로 새지 않았는가

## 4. 판정

- **PASS**: 1~3 모두 문제 없음
- **REDO**: 1 실패, 또는 2에서 지어낸 내용 발견, 또는 3 불일치
- **보류**: GitHub API를 못 써서 근거를 확인하지 못함 → 사람이 확인

## 고칠 점 쓰는 법

- 나쁨: "근거를 더 정확히 써 주세요"
- 좋음: "트러블슈팅 섹션 첫 코드 블록(오류 메시지)은 `8d95703` diff에 없음 → 블록을 지우고 '404 오류가 났다'로 바꿀 것"
