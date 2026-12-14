# 실험 & 평가

## 평가 세트

본인의 실제 부트캠프 실습 저장소로 만든 8개 시나리오 ([eval/scenarios.json](../eval/scenarios.json)).

| ID | 저장소 | 기대 결과 | 특징 |
|---|---|---|---|
| S1 | ai-agent-mainquest1-health | 초안 완료 | fix 브랜치 PR이 많음 (iOS 상세 화면, 모달 스크롤, 날짜 넘침 등) |
| S2 | ai-agent-mainquest1-health + 주제 힌트 | 초안 완료 | 힌트("iOS 상세 화면")에 맞는 글감을 골라야 함 |
| S3 | mapscle-rag | 초안 완료 | RAG 실습, 실험·판정자 검증·수용 기준 재확인 |
| S4 | ai-agent-mainquest2-inbody-routine-poc | 초안 완료 | Gemini 모델 이름 오류 수정 커밋 1개 |
| S5 | ai-agent-backend | 초안 완료 | fix 커밋이 거의 없음 → README·코드에서 찾아야 함 (어려움) |
| S6 | ai-agent-yolo | 초안 완료 | 커밋 5개뿐 |
| S7 | Hackathon | 글감 부족 알림 | 커밋 1개 → 억지로 만들지 않아야 함 |
| S8 | (없는 저장소) | 실패 이유 표시 | 에이전트를 돌리지 않고 바로 실패해야 함 |

## 측정 기준

| 지표 | 정의 | 측정 |
|---|---|---|
| 기대대로 끝남 | draft 시나리오는 `completed`, S7은 글감 부족 알림, S8은 실패 이유와 함께 실패 | 자동 |
| 작업 완료율 | draft 시나리오 중 사람 개입 없이(평가 모드) `completed`까지 간 비율 | 자동 |
| 규칙 준수율 | 초안이 나온 실행 중 코드 규칙 검사를 모두 통과한 비율 | 자동 |
| 근거 정확 | 초안의 SHA·경로가 모두 저장소에 있는 비율 (환각 0건이면 통과) | 자동 |
| 글감 적합(자동) | 고른 글감·초안 근거가 `expected_evidence`(커밋 기록의 트러블슈팅 흔적)와 겹치는 비율 | 자동 (보조 지표) |
| 글 품질 | 그대로 올릴 수 있는 정도 1~5점 | 사람 (`eval/results/*.json`의 `human_quality`) |
| 시간 / 비용 / 도구 호출 / 자동 수정 | 실행당 평균. 비용은 Gemini 유료 등급 단가 환산값 (무료 등급 실제 청구는 0) | 자동 |

## 실험 설정

| 설정 | 바꾸는 것 |
|---|---|
| baseline | 조사·작성·검토 3개 에이전트, 상세 도구 설명, 조사·작성 Gemini 3.8 Flash + 검토 Gemini 3.5 Flash-Lite, 트러블슈팅 힌트 프롬프트 |
| E1-single | 에이전트 1개가 조사부터 작성까지 |
| E2-short-desc | 도구 설명을 한 줄로 |
| E3-all-lite / E3-all-flash | 모델 조합 (전부 3.5 Flash-Lite / 전부 3.8 Flash) |
| E4-no-review | 검토 단계 없음 |
| E5-base-prompt | 트러블슈팅 흔적 찾는 법 예시를 뺀 기본 프롬프트 |

평가에서는 글감은 1순위 자동 선택·초안은 자동 승인합니다.

## 결과

> `npm run eval -- --config <설정>` 실행 후 `npm run eval:report`가 아래 표를 채웁니다.

<!-- auto-table:start -->
| 설정 | 설명 | 기대대로 끝남 | 작업 완료율 (draft 시나리오) | 규칙 준수율 | 근거 정확 | 글감 적합(자동) | 평균 시간 | 평균 비용 | 평균 도구 호출 | 평균 자동 수정 |
|---|---|---|---|---|---|---|---|---|---|---|
| E1-single | E1 단일 에이전트 | 88% (7/8) | 100% (6/6) | 100% (7/7) | 100% (7/7) | 60% (3/5) | 50초 | $0.012 | 8.8 | 0.0 |
| E2-short-desc | E2 도구 설명 한 줄 | 100% (8/8) | 100% (6/6) | 100% (6/6) | 100% (6/6) | 40% (2/5) | 178초 | $0.027 | 16.4 | 0.7 |
| E3-all-flash | E3 전부 3.8 Flash | 100% (8/8) | 100% (6/6) | 100% (6/6) | 100% (6/6) | 40% (2/5) | 68초 | $0.017 | 12.1 | 0.0 |
| E3-all-lite | E3 전부 3.5 Flash-Lite | 100% (8/8) | 100% (6/6) | 100% (6/6) | 100% (6/6) | 40% (2/5) | 57초 | $0.018 | 12.9 | 0.3 |
| E4-no-review | E4 검토 단계 없음 | 100% (8/8) | 100% (6/6) | 100% (6/6) | 100% (6/6) | 40% (2/5) | 55초 | $0.016 | 9.4 | 0.0 |
| E5-base-prompt | E5 트러블슈팅 힌트 없는 기본 프롬프트 | 88% (7/8) | 83% (5/6) | 100% (5/5) | 100% (5/5) | 20% (1/5) | 145초 | $0.024 | 13.6 | 0.4 |
| baseline | 기준: 3개 에이전트, 상세 설명, 조사·작성 3.8 Flash + 검토 3.5 Flash-Lite, 힌트 프롬프트 | 100% (8/8) | 100% (6/6) | 100% (6/6) | 100% (6/6) | 40% (2/5) | 169초 | $0.033 | 16.3 | 1.0 |

_자동 생성: 2026. 12. 15. 오전 2:04:21 · 결과 파일 eval/results/*.json_
<!-- auto-table:end -->

### 시나리오별 상세

<!-- auto-detail:start -->
#### E1-single
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | - | 16초 | $0.010 | 9 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | - | 14초 | $0.009 | 8 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | - | 32초 | $0.016 | 8 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | - | 20초 | $0.010 | 9 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | - | 50초 | $0.011 | 9 |  |
| S6 | jsseo0420/ai-agent-yolo | ✓ | completed | - | 175초 | $0.021 | 11 |  |
| S7 | jsseo0420/Hackathon | ✗ | completed | - | 41초 | $0.017 | 16 |  |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 1초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |

#### E2-short-desc
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS Safari에서 화면 전환 시 깜빡임(flicker) 현상 해결하기 | 246초 | $0.038 | 22 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS에서 운동 상세 화면 열고 닫기(View Transitions) 애니메이션 깜빡임 및 레이아웃 어긋남 문제 해결 | 161초 | $0.039 | 19 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | RAG 챗봇의 기구 불일치 문제 해결: 도감 자료 활용 최적화 | 188초 | $0.033 | 19 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | Gemini API 무료 등급 호출 한도 대응: Pacing과 Retry 전략 | 128초 | $0.025 | 20 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | 로컬 SQLite에서 클라우드 Supabase(Auth + RLS)로 백엔드 아키텍처 전환하기 | 114초 | $0.024 | 14 |  |
| S6 | jsseo0420/ai-agent-yolo | ✓ | completed | YOLO 이미지 분석 시 EXIF 회전 문제 해결하기 | 232초 | $0.049 | 31 |  |
| S7 | jsseo0420/Hackathon | ✓ | failed | - | 9초 | $0.005 | 6 | 글감 부족으로 자동 진행 불가: 현재 저장소는 Initial commit 한 건만 존재하며, 개발 과정에서의 트러블슈팅 기록이나 오류 수정 흔적을 찾을 수 없습니다. 프로젝트가 막 시작된 단계여서 구체적인 문제 해결 사례가 없습니다. |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 1초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |

#### E3-all-flash
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | 비밀번호 재설정 링크가 다른 브라우저에서도 정상 작동하게 만들기 | 86초 | $0.029 | 14 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS Safari에서 View Transitions 사용 시 발생하는 화면 깜빡임 문제 해결 | 89초 | $0.023 | 18 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | RAG 챗봇에서 도감 외 정보(기구 변형) 대응하기 | 42초 | $0.017 | 13 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | Gemini API 무료 등급 이용 시 속도 제한(Rate Limit) 문제 해결하기 | 41초 | $0.015 | 14 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | Render 백엔드 배포 시 'Exited with status 1' 오류 해결하기 | 113초 | $0.013 | 12 |  |
| S6 | jsseo0420/ai-agent-yolo | ✓ | completed | 이미지 EXIF 회전 정보에 따른 객체 탐지 좌표 불일치 해결 | 38초 | $0.025 | 16 |  |
| S7 | jsseo0420/Hackathon | ✓ | failed | - | 50초 | $0.011 | 10 | 글감 부족으로 자동 진행 불가: 저장소 내에 커밋이 'Initial commit' 하나뿐이며, 트러블슈팅을 겪고 해결한 흔적이나 관련 이슈가 존재하지 않습니다. 개발 단계에서 고민한 내용을 PRD.md에 정리해두었으나, 실제로 발생한 기술적 문제와 그에 대한 해결 과정을 확인하기 어렵습니다. |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 1초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |

#### E3-all-lite
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS 모바일 웹에서 뷰 트랜지션(View Transitions API) 깜빡임 문제 해결하기 | 72초 | $0.028 | 15 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS 웹뷰에서 화면 전환 시 발생하는 UI 깜빡임 해결하기 (View Transitions API의 한계 극복) | 67초 | $0.020 | 16 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | RAG 챗봇의 기구 정보 불일치 문제 해결 및 거절 로직 개선 | 34초 | $0.016 | 13 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | Gemini Flash API 모델명 변경 대응기 | 39초 | $0.016 | 14 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | 포트 충돌로 인한 API 오류 해결 (기존 프로세스 점유) | 82초 | $0.033 | 22 |  |
| S6 | jsseo0420/ai-agent-yolo | ✓ | completed | YOLO 모델 추론 시 EXIF 회전 정보 미반영으로 인한 박스 좌표 오류 해결 | 46초 | $0.022 | 15 |  |
| S7 | jsseo0420/Hackathon | ✓ | failed | - | 24초 | $0.006 | 8 | 글감 부족으로 자동 진행 불가: 해당 저장소는 단 하나의 커밋(Initial commit)만 존재하며, 커밋 메시지나 파일 내용에서 트러블슈팅(오류 수정, 문제 해결 과정 등) 흔적을 찾을 수 없습니다. 실습 초기 단계로 보입니다. |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 2초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |

#### E4-no-review
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | Supabase 비밀번호 재설정 링크가 다른 브라우저에서 만료되는 문제 해결 | 62초 | $0.012 | 9 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS Safari에서 부드러운 화면 전환을 위한 커스텀 모핑 애니메이션 구현 | 41초 | $0.021 | 16 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | 도감 자료와 다른 기구 질문 처리하기: RAG 챗봇의 기구 수식어 인식 규칙 추가 | 38초 | $0.020 | 11 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | Gemini API 무료 등급 호출 제한 및 오류 해결하기 | 48초 | $0.017 | 11 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | SQLite에서 Supabase 클라우드 DB + RLS 보안 구조로 전환하기 | 72초 | $0.022 | 10 |  |
| S6 | jsseo0420/ai-agent-yolo | ✓ | completed | 스마트폰 사진 업로드 시 EXIF 회전 정보 누락으로 인한 객체 탐지 좌표 어긋남 문제 해결 | 66초 | $0.025 | 12 |  |
| S7 | jsseo0420/Hackathon | ✓ | failed | - | 63초 | $0.009 | 6 | 글감 부족으로 자동 진행 불가: 이 저장소는 Initial commit 1개만 존재하며, 버그 수정이나 에러 해결 등의 트러블슈팅 내역이 커밋 히스토리나 문서(PRD 등)에 기록되어 있지 않습니다. 따라서 벨로그 회고 글감으로 쓸 수 있는 구체적인 문제·원인·해결 사례를 2개 이상 구성할 수 없습니다. |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 0초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |

#### E5-base-prompt
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS에서 input type="date"가 메모 칸을 침범하던 레이아웃 문제 해결하기 | 154초 | $0.046 | 20 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS에서 웹 애니메이션 최적화: View Transitions 대신 직접 덮개(Cover) 활용하기 | 102초 | $0.022 | 15 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | 도감과 다른 기구(바벨·머신 변형) 질문 대응을 위한 RAG 파이프라인 규칙 개선 트러블슈팅 | 284초 | $0.041 | 21 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | Gemini API 무료 등급 한도에 따른 호출 안정성 개선 | 81초 | $0.021 | 17 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | 백엔드 전환 후 서버 포트 충돌로 인한 API 호출 오류 해결 | 102초 | $0.024 | 14 |  |
| S6 | jsseo0420/ai-agent-yolo | ✗ | failed | YOLO nano 모델의 작은 물체 미탐 현상 분석과 사람의 검토(Review) 과정 | 295초 | $0.023 | 10 | Gemini API 사용량 한도 초과 (무료 등급은 분당 요청 수가 적습니다. 잠시 후 이어서 실행하세요) |
| S7 | jsseo0420/Hackathon | ✓ | failed | - | 117초 | $0.014 | 12 | 글감 부족으로 자동 진행 불가: 현재 저장소는 'jsseo0420/Hackathon'으로, Initial commit (3d968db) 단 1개의 커밋만 존재하며 PRD 문서와 React/Vite/TypeScript 기반의 애플리케이션 초기 구조 코드가 한 번에 작성되어 올라왔습니다. 따라서 실제 개발 과정에서 발생한 트러블슈팅(오류 수정, 시행착오, 버그 fix 등)의 흔적이나 구체적인 문제 해결 과정을 커밋이나 이슈, 문서에서 찾을 수 없습니다. |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 1초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |

#### baseline
| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |
|---|---|---|---|---|---|---|---|---|
| S1 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS Safari date 입력 필드 레이아웃 침범 문제 해결 | 265초 | $0.060 | 24 |  |
| S2 | jsseo0420/ai-agent-mainquest1-health | ✓ | completed | iOS Safari에서 뷰 전환 시 상세 페이지 깜빡임 해결하기 | 190초 | $0.030 | 20 |  |
| S3 | jsseo0420/mapscle-rag | ✓ | completed | 브라우저 RAG 챗봇의 하이브리드 검색과 스트리밍 답변 파이프라인 구축 | 202초 | $0.040 | 17 |  |
| S4 | jsseo0420/ai-agent-mainquest2-inbody-routine-poc | ✓ | completed | Gemini API 무료 등급 Rate Limit(503/429) 대응과 캐시 재실시 로직 개선 | 91초 | $0.048 | 25 |  |
| S5 | jsseo0420/ai-agent-backend | ✓ | completed | Render 배포 시 환경변수 누락으로 인한 서버 중지(Exited with status 1) 오류 해결하기 | 126초 | $0.051 | 21 |  |
| S6 | jsseo0420/ai-agent-yolo | ✓ | completed | YOLO 서비스 개발 중 스마트폰 EXIF 회전 정보 누락으로 인한 좌표 어긋남 해결 | 138초 | $0.032 | 16 |  |
| S7 | jsseo0420/Hackathon | ✓ | failed | - | 73초 | $0.007 | 7 | 글감 부족으로 자동 진행 불가: 제시된 저장소가 'Initial commit' 하나뿐이며, 추가적인 커밋이나 이슈가 없어 트러블슈팅 사례를 찾을 수 없습니다. 추가적인 개발이나 트러블슈팅 기록이 포함된 저장소를 제공해주시면 분석이 가능합니다. |
| S8 | jsseo0420/this-repo-does-not-exist-mq5 | ✓ | failed | - | 0초 | $0.000 | 0 | 저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요. |
<!-- auto-detail:end -->

## 세부 지표 (실제로 응답한 모델 등)

`npx tsx scripts/eval-analyze.ts`로 각 실행의 트레이스를 모아 `eval/results/analysis.json`에 저장했습니다. 이 표의 숫자는 그 파일에서 계산했습니다 (실행이 있었던 시나리오 기준 평균).

| 설정 | 실제로 응답한 모델 (LLM 호출 비율) | 요청한 모델이 응답한 비율 | 실행당 혼잡 재시도 | 실행당 검토 실패(자동 수정 유발) | 실행당 근거 거절(submit_topics) |
|---|---|---|---|---|---|
| baseline | 3.5 Flash-Lite 74%, 3.1 Flash-Lite 25%, 3 Flash Preview 2% | 23% | 7.3 | 1.00 | 0.14 |
| E1-single | 3.1 Flash-Lite 92%, 3.5 Flash-Lite 8% | 0% | 1.7 | — | — |
| E2-short-desc | 3.1 Flash-Lite 75%, 3.5 Flash-Lite 23% | 4% | 7.6 | 0.57 | 0.43 |
| E3-all-flash | 3.1 Flash-Lite 93%, 3.5 Flash-Lite 5% | 0% | 5.6 | 0.00 | 0.43 |
| E3-all-lite | 3.1 Flash-Lite 96%, 3.5 Flash-Lite 4% | 4% | 4.3 | 0.29 | 0.29 |
| E4-no-review | 3.1 Flash-Lite 60%, 3.5 Flash-Lite 38% | 0% | 3.1 | — | 0.43 |
| E5-base-prompt | 3.1 Flash-Lite 54%, 3.5 Flash-Lite 44% | 4% | 14.7 | 0.29 | 0.43 |

## 글감 적합 — 사람 대조 (baseline)

자동 지표 "글감 적합"은 정답 목록(`expected_evidence`)을 커밋 메시지 키워드와 **머지 커밋** 기준으로 만들어서, 에이전트가 PR 안의 실제 수정 커밋(예: `1120822`)을 고르면 틀린 것으로 셉니다. 그래서 baseline 6건은 저장소 내용과 직접 대조했습니다 (Claude가 대조, 사람 최종 확인 필요).

| 시나리오 | 고른 글감 | 근거 | 대조 결과 |
|---|---|---|---|
| S1 | iOS Safari date 입력 필드 레이아웃 침범 해결 | `1120822` "Keep the log sheet date field inside its column on iOS" | ✓ 실제 수정 (fix/log-date-overflow PR 안의 커밋) |
| S2 (힌트: iOS 상세 화면) | iOS에서 뷰 전환 시 상세 페이지 깜빡임 해결 | `ceb46d4` "Open the exercise detail with our own growing sheet..." | ✓ 힌트와 일치 |
| S3 | RAG 챗봇의 하이브리드 검색과 스트리밍 파이프라인 구축 | `638ec28`, `src/rag/engines.ts` | △ 실제 커밋이지만 문제 해결보다 기능 구현 |
| S4 | Gemini 무료 등급 503/429 대응과 캐시 재실행 | `8d95703`, `9d2cc52` | ✓ |
| S5 | Render 배포 시 환경변수 누락으로 서버 중지 해결 | `README.md` | ✓ 본문의 로그 문구가 README 145행에 그대로 있음 |
| S6 | 스마트폰 EXIF 회전 정보로 인한 좌표 어긋남 | `5a193fc`, `docs/REVIEW.md` | ✓ REVIEW.md에 EXIF 회전 기록 |

→ baseline 글감 적합: **5/6 적합, 1/6 부분 적합**.

## 분석

1. **형식과 근거 존재는 모든 설정에서 100%.** 초안이 나온 실행은 전부 규칙 검사와 SHA·경로 검증을 통과했습니다. 서버가 코드로 검사하고(`checkPostRules`, `verifyReferences`), `submit_topics`가 없는 근거를 거절하기 때문입니다. 설정 차이는 형식이 아니라 **글감 선택, 정직성, 시간·비용**에서 나타났습니다.

2. **단일 에이전트(E1)는 가장 빠르고 싸지만, 근거 없는 글을 만들었습니다.** 평균 50초, $0.012, 도구 8.8회로 baseline(169초, $0.033, 16.3회)보다 훨씬 가볍습니다. 하지만 커밋이 1개뿐인 S7에서 다른 모든 설정은 "글감 부족"으로 멈췄는데, E1만 "React 타이머 중복 생성 오류 해결기"를 끝까지 썼습니다. 저장소에는 Initial commit뿐이라 그런 오류를 고친 기록이 없습니다 (실패 사례 F3). 또 단일 에이전트는 사람이 글감을 고르는 단계가 없습니다. 조사와 작성을 나누고 그 사이에 사람이 끼어드는 구조가 이런 억지 글감을 막습니다.

3. **모델 비교(E3)는 결론을 낼 수 없습니다.** 평가 시간대에 무료 등급이 혼잡해서, 요청한 모델이 직접 응답한 비율이 0~23%였습니다. 실제로는 대체 체인의 3.1·3.5 Flash-Lite가 대부분 응답했습니다. E3-all-flash는 3.8 Flash 응답이 한 번도 없었습니다. 따라서 E3의 시간·비용 차이는 모델 차이가 아니라 혼잡 정도와 대체 경로의 차이입니다. 모델 비교는 유료 등급이나 혼잡하지 않은 시간대에 다시 해야 합니다.

4. **시간 차이도 대부분 혼잡 때문입니다.** baseline이 가장 먼저(00:39~) 돌았고 실행당 혼잡 재시도가 7.3회였습니다. 평균 시간이 짧은 설정(E3, E4: 55~68초)은 혼잡 재시도가 3~6회로 적었습니다. E5는 재시도가 14.7회로 가장 많았고, S6가 Gemini 분당 한도로 실패했습니다 (F4). 시간 비교는 실행 순서와 혼잡의 영향을 크게 받았습니다.

5. **트러블슈팅 힌트 프롬프트(E5와 비교)**: 힌트를 뺀 E5는 자동 글감 적합이 20%(1/5)로 가장 낮았습니다. baseline·E2~E4는 40%였습니다. 표본이 작고 자동 지표의 한계(위)가 있어 강한 결론은 아니지만, 힌트가 글감 선택에 도움이 되는 방향입니다.

6. **도구 설명 한 줄(E2)**: 완료율은 같았지만, 근거 거절(없는 근거로 글감을 제출했다가 서버에 거절당함)이 실행당 0.43회로 baseline(0.14회)의 약 3배였습니다. 상세 설명("근거로 쓸 커밋은 반드시 이 도구로 내용을 확인한다")이 근거 확인 습관을 만든다고 볼 수 있습니다.

7. **검토 단계(E4와 비교)**: 검토를 빼도 이번 지표(규칙·근거 존재)는 똑같이 100%였습니다. baseline에서는 검토가 실행당 1.0회 수정을 요청했지만, 그 효과(지어낸 코드·오류 메시지 제거 등)는 자동 지표로 잡히지 않습니다. 실제로 첫 실행(실패 사례 F1)에서 지어낸 오류 메시지가 나왔고, 검토에 diff 대조를 넣은 뒤 baseline 초안의 코드 블록은 실행당 0.71개였습니다. 검토의 효과를 보려면 사람의 글 품질 점수(`human_quality`)를 채워야 합니다.

## 채택한 설정과 다음 개선

- **채택: baseline (조사·작성·검토 3개 에이전트 + 사람 개입 2곳 + 상세 도구 설명 + 힌트 프롬프트).** E1이 더 싸고 빠르지만, 근거 없는 글을 끝까지 쓰는 실패(F3)는 이 서비스에서 가장 피해야 할 실패입니다. 시간·비용 차이(약 2분, $0.02)는 감수할 만합니다.
- **다음 개선**
  1. 기본 모델을 실제로 응답하는 모델로 바꾸기 (3.8 Flash는 이번 평가에서 거의 응답하지 못함) → 혼잡 재시도와 시간 감소
  2. 정답 목록을 PR 안의 실제 수정 커밋까지 포함하도록 보완 → 자동 글감 적합 지표 신뢰도 개선
  3. `human_quality`(1~5점) 채우기 → 검토 단계의 효과 측정
  4. 모델 비교(E3)를 혼잡하지 않은 시간대에 다시 실행
