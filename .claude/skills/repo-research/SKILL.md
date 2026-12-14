---
name: repo-research
description: 실습 GitHub 저장소에서 트러블슈팅 흔적(오류·수정·되돌림·반복 수정)을 찾아 근거가 있는 글감으로 만드는 방법. velog-researcher 에이전트가 사용한다. "트러블슈팅 흔적", "글감 조사" 요청에도 쓸 수 있다.
---

# repo-research — 트러블슈팅 흔적 찾는 법

## 절차 (API 호출 15회 안에서)

1. **저장소 파악 (1~2회)**
   - `gh api repos/{o}/{r}` → 설명, 주 언어
   - `gh api repos/{o}/{r}/readme -H "Accept: application/vnd.github.raw+json"` → 어떤 실습인지, "트러블슈팅·문제·회고" 섹션이 있는지
2. **커밋 훑기 (1회)**
   - `gh api "repos/{o}/{r}/commits?per_page=50" --jq '.[] | "\(.sha[:7]) \(.commit.message | split("\n")[0])"'`
3. **후보 고르기** — 아래 신호가 있는 커밋을 우선한다.
4. **diff 확인 (후보마다 1회)**
   - `gh api repos/{o}/{r}/commits/{sha} --jq '.files[] | {filename, patch}'`
   - 무엇을 무엇으로 바꿨는지가 보여야 근거로 쓴다.
5. **글감 정리** — 문제 / 원인 / 해결 / 근거

## 트러블슈팅 신호

| 신호 | 예 | 의미 |
|---|---|---|
| 커밋 메시지 단어 | fix, bug, error, revert, hotfix, 오류, 에러, 수정, 해결, 안됨 | 직접적인 문제 해결 |
| 브랜치 이름 | `Merge pull request #12 from x/fix/...` | fix 브랜치 PR |
| 같은 파일 반복 수정 | 짧은 시간에 같은 파일을 3번 이상 | 시행착오 |
| revert | `Revert "..."` 와 그 앞뒤 커밋 | 시도했다가 되돌린 방법 |
| 설정 파일 변경 | package.json, requirements.txt, .env.example, vercel.json | 버전·환경·배포 문제 |
| 문서 | README·docs의 실패 분석, 회고, 실험 표 | 정리된 트러블슈팅 |
| 한도·재시도 | retry, pacing, rate limit, timeout, cache | 외부 API 문제 대응 |

키워드가 없어도 diff에 오류 처리·재시도·검증 로직이 추가됐다면 후보가 된다.

## 좋은 글감 / 나쁜 글감

- 좋음: "Gemini 모델이 사라져 404 → 모델명 변경 + 실패한 캐시만 다시 실행" (원인·해결이 diff로 보임)
- 나쁨: "README 업데이트", "파일 정리" (문제가 없음)
- 나쁨: 커밋 메시지만 보고 원인을 상상한 것 (diff 미확인)

## 주제 힌트가 있을 때

힌트와 관련된 커밋을 먼저 찾되(`commits?path=...`도 활용), 근거가 없으면 힌트와 다른 글감을 내고 그 사실을 조사 요약에 적는다.
