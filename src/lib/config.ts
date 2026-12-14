// 실행 설정과 종료 조건. 실험(E1~E5)에서 바꾸는 값은 RunSettings로 실행마다 저장한다.

export type Effort = "low" | "medium" | "high";

export interface RunSettings {
  /** multi: 조사·작성·검토 3개 에이전트 / single: 에이전트 1개가 전부 처리 (평가 전용) */
  architecture: "multi" | "single";
  researcherModel: string;
  writerModel: string;
  reviewerModel: string;
  effort: Effort;
  /** detailed: 언제 쓰는지·다음 도구까지 적은 설명 / short: 한 줄 설명 */
  toolDescriptions: "detailed" | "short";
  /** 검토 에이전트 사용 여부 (E4) */
  reviewer: boolean;
  /** base: 기본 / hints: 트러블슈팅 흔적 찾는 법 예시 추가 (E5) */
  promptVariant: "base" | "hints";
  /** 평가용: 글감 1순위 자동 선택, 초안 자동 승인 */
  autoApprove: boolean;
}

export const DEFAULT_SETTINGS: RunSettings = {
  architecture: "multi",
  researcherModel: process.env.RESEARCHER_MODEL || "gemini-3.8-flash",
  writerModel: process.env.WRITER_MODEL || "gemini-3.8-flash",
  reviewerModel: process.env.REVIEWER_MODEL || "gemini-3.5-flash-lite",
  effort: "medium",
  toolDescriptions: "detailed",
  reviewer: true,
  promptVariant: "hints",
  autoApprove: false,
};

export const LIMITS = {
  /** 조사 단계 도구 호출 한도 */
  researchToolCalls: 15,
  /** 작성 단계 도구 호출 한도 (작성 1회당) */
  writeToolCalls: 8,
  /** 검토 단계 도구 호출 한도 (검토 1회당) */
  reviewToolCalls: 8,
  /** 한 에이전트가 같은 단계에서 LLM을 부를 수 있는 최대 횟수 */
  llmTurnsPerPhase: 20,
  /** 작성 → 검토 자동 수정 반복 */
  autoRevisions: 2,
  /** 사람의 수정 요청 */
  humanRevisions: 3,
  /** 실행당 비용 한도 (USD) */
  maxCostUsd: Number(process.env.MAX_COST_PER_RUN_USD || 0.5),
  /** 실행당 전체 시간 (사람 대기 제외) */
  maxActiveMs: 10 * 60 * 1000,
  /** 요청 1번이 루프를 도는 시간 예산. 이 시간이 지나면 저장하고 응답한다 */
  requestBudgetMs: Number(process.env.REQUEST_BUDGET_MS || 45_000),
  /** 하루 전체 실행 수 */
  dailyRuns: Number(process.env.DAILY_RUN_LIMIT || 30),
  /** 도구 결과 최대 길이 (문자) */
  toolResultMaxChars: 8000,
};

/** 주 모델이 혼잡(503)하거나 시간 초과일 때 차례로 넘어갈 가벼운 모델들 */
export const FALLBACK_MODELS = (process.env.GEMINI_FALLBACK_MODELS || "gemini-3-flash-preview,gemini-3.5-flash-lite,gemini-3.1-flash-lite")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

export const TITLE_PREFIX = "[아이펠 AI에이전트 부트캠프]";
