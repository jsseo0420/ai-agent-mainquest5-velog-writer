# CLAUDE.md

이 저장소의 코딩 규칙과 구조는 AGENTS.md에 있습니다. Claude Code도 같은 안내를 따릅니다.

@AGENTS.md

## 하네스: 벨로그 글쓰기

**목표:** 실습 GitHub 저장소에서 트러블슈팅 글감을 찾아, 아이펠 AI에이전트 부트캠프 벨로그 규칙에 맞는 회고 초안을 사람 승인까지 거쳐 만든다.

**트리거:** 벨로그 글·회고 초안 작성, 벨로그 글감 조사, 벨로그 초안의 수정·검토·재실행 요청 시 `velog-writing-orchestrator` 스킬을 사용하라. 새 에이전트 팀·스킬을 만들어 달라는 요청에는 `harness-builder` 스킬을 사용하라. 단순 질문(예: "벨로그 제목 머리말이 뭐야?")은 직접 응답 가능. 웹앱의 평가·배포 재실행은 하네스가 아니라 AGENTS.md의 명령어로 처리한다.

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-12-15 | 초기 구성 — 조사·작성·검토 에이전트 3 + 에이전트별 스킬 3 + 오케스트레이터 + 메타스킬 | 전체 | 웹앱과 같은 3인 팀을 Claude Code 하네스로도 실행 |
| 2026-12-15 | 에이전트를 교재 8섹션 구조로 변경, 재실행 키워드·부분 재실행·하네스 포인터 추가 | 에이전트 3, velog-writing-orchestrator, CLAUDE.md | 하네스 엔지니어링 교재 7·10장 기준 |
| 2026-12-15 | velog-reviewer에 커밋 diff 대조 추가 | velog-reviewer, post-review | 실패 사례 F1 (지어낸 오류 메시지를 검토가 통과시킴) |
| 2026-12-15 | 메타스킬을 교재 Phase 0~7(현황 감사·검증·진화)로 재구성, 오케스트레이터 이름을 `velog-writing-orchestrator`로, 산출물을 `{phase}_{agent}_{artifact}`로 변경 | harness-builder, 오케스트레이터, 에이전트 3 | 하네스 엔지니어링 교재 7장 |
| 2026-12-15 | Phase 6 검증 실시 — 구조·드라이런 69개 통과, With/Without에서 지어낸 내용 잡기는 차이 없음 | docs/harness-test-report.md | Phase 7 항목 3건 도출 |
| 2026-12-15 | Phase 7 진화 — 검토 스킬을 차이를 만든 항목 중심으로 재구성, 검토자에 입력 이상 시 보류 규칙, 재실행 키워드를 벨로그 글과 묶고 제외 대상 명시 | post-review, velog-reviewer, velog-writing-orchestrator, CLAUDE.md | Phase 6 With/Without·트리거 검증 결과. 회귀 확인 통과 |
