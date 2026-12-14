import type { RunSettings } from "./config";

export type RunStatus =
  | "queued"
  | "researching"
  | "awaiting_topic"
  | "writing"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

/** 자동으로 진행되는(사람을 기다리지 않는) 상태 */
export const ACTIVE_STATUSES: RunStatus[] = ["queued", "researching", "writing"];

export type Phase = "research" | "write" | "review" | "single";
export type AgentName = "researcher" | "writer" | "reviewer" | "single";

export interface Evidence {
  type: "commit" | "file" | "issue";
  /** 커밋 SHA, 파일 경로, 이슈 번호 */
  ref: string;
  note: string;
}

export interface Topic {
  id: string;
  title: string;
  problem: string;
  cause: string;
  solution: string;
  evidence: Evidence[];
}

export interface Draft {
  title: string;
  body: string;
  references: Evidence[];
}

export interface RuleCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface RunContext {
  plan?: string;
  topics?: Topic[];
  /** 글감이 부족할 때 조사 에이전트가 남긴 이유 */
  insufficient?: string;
  selectedTopic?: Topic & { userNote?: string };
  draft?: Draft;
  checks?: RuleCheck[];
  missingRefs?: { shas: string[]; paths: string[] };
  reviewNotes?: string[];
  autoRevisions?: number;
  humanRevisions?: number;
  humanFeedback?: string;
  /** failed 상태에서 이어서 실행할 때 돌아갈 상태 */
  resumeStatus?: RunStatus;
  failureReason?: string;
  /** 도구 호출 한도에 도달해 마무리를 강제했는지 */
  forcedFinish?: boolean;
  /** 검토 단계로 넘어갈 때 보관한 작성 에이전트 대화 (수정 시 이어서 씀) */
  savedWriterMessages?: unknown[];
  /** 지금 단계에서 쓰는 모델의 체인 위치 (0 = 요청 모델, 1~ = 대체 모델). 요청이 바뀌어도 유지 */
  modelChainIndex?: number;
  /** 이어서 실행할 때의 active_ms. 시간 한도는 이 값부터 다시 센다 */
  timeBudgetBaseMs?: number;
}

export interface Run {
  id: string;
  created_at: string;
  updated_at: string;
  repo_url: string;
  owner: string;
  repo: string;
  topic_hint: string | null;
  status: RunStatus;
  phase: Phase | null;
  agent: AgentName | null;
  settings: RunSettings;
  context: RunContext;
  messages: unknown[];
  tool_calls: number;
  llm_turns: number;
  total_cost: number;
  total_input_tokens: number;
  total_output_tokens: number;
  active_ms: number;
  locked_until: string | null;
  error: string | null;
  eval_tag: string | null;
}

export type StepKind = "llm" | "tool" | "human" | "system";

export interface Step {
  id: number;
  run_id: string;
  created_at: string;
  kind: StepKind;
  agent: string | null;
  phase: string | null;
  name: string;
  reason: string | null;
  input: unknown;
  output: unknown;
  status: "ok" | "error" | "retry";
  duration_ms: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  cost: number;
}

export interface Post {
  id: number;
  run_id: string;
  created_at: string;
  title: string;
  body: string;
  refs: Evidence[];
  checks: RuleCheck[];
  edited_by_human: boolean;
}
