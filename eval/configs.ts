// 실험 설정 (PRD 7.3). 모두 평가 모드(글감 1순위 자동 선택, 자동 승인)로 사람 없이 끝까지 돌린다.
import type { RunSettings } from "../src/lib/config";

const base: Partial<RunSettings> = {
  architecture: "multi",
  researcherModel: "gemini-3.8-flash",
  writerModel: "gemini-3.8-flash",
  reviewerModel: "gemini-3.5-flash-lite",
  effort: "medium",
  toolDescriptions: "detailed",
  reviewer: true,
  promptVariant: "hints",
  autoApprove: true,
};

export const CONFIGS: Record<string, { label: string; settings: Partial<RunSettings> }> = {
  baseline: { label: "기준: 3개 에이전트, 상세 설명, 조사·작성 3.8 Flash + 검토 3.5 Flash-Lite, 힌트 프롬프트", settings: base },
  "E1-single": { label: "E1 단일 에이전트", settings: { ...base, architecture: "single" } },
  "E2-short-desc": { label: "E2 도구 설명 한 줄", settings: { ...base, toolDescriptions: "short" } },
  "E3-all-lite": { label: "E3 전부 3.5 Flash-Lite", settings: { ...base, researcherModel: "gemini-3.5-flash-lite", writerModel: "gemini-3.5-flash-lite" } },
  "E3-all-flash": { label: "E3 전부 3.8 Flash", settings: { ...base, reviewerModel: "gemini-3.8-flash" } },
  "E4-no-review": { label: "E4 검토 단계 없음", settings: { ...base, reviewer: false } },
  "E5-base-prompt": { label: "E5 트러블슈팅 힌트 없는 기본 프롬프트", settings: { ...base, promptVariant: "base" } },
};
