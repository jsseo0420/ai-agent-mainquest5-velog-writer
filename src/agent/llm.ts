// Gemini 호출 래퍼: 호출 1회 = 실행 로그 스텝 1개 (시간·토큰·비용 기록)
// 실패 처리: 혼잡(429·5xx)·시간 초과면 같은 모델로 한 번 더 → 그래도 안 되면 가벼운 대체 모델로 한 번 (대체 경로)
import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type FunctionDeclaration, type GenerateContentResponse } from "@google/genai";
import { FALLBACK_MODELS, type Effort } from "@/lib/config";
import { costOf } from "@/lib/pricing";
import { addStep } from "@/lib/repo";

export type Msg = Content;
export type ApiTool = FunctionDeclaration;

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new MissingKeyError("GEMINI_API_KEY가 설정되지 않았습니다 (.env.local 또는 배포 환경변수)");
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

export class MissingKeyError extends Error {}

const TIMEOUT_MS = 45_000;
/** 혼잡(503)·시간 초과가 난 모델은 이 시간 동안 건너뛴다 (서킷 브레이커). 서버 인스턴스 메모리에만 유지 */
const COOLDOWN_MS = 5 * 60_000;
const cooldownUntil = new Map<string, number>();
const inCooldown = (m: string) => (cooldownUntil.get(m) ?? 0) > Date.now();
const LEVEL: Record<Effort, ThinkingLevel> = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function isBusy(e: unknown): boolean {
  if (e instanceof ApiError) return [429, 500, 502, 503, 504].includes(e.status);
  const name = (e as { name?: unknown } | null)?.name;
  return name === "AbortError" || name === "TimeoutError";
}

export interface CallArgs {
  runId: string;
  agent: string;
  phase: string;
  model: string;
  system: string;
  tools: ApiTool[];
  messages: Msg[];
  effort: Effort;
}

export interface CallResult {
  response: GenerateContentResponse;
  /** 실제로 응답한 모델 (대체 모델일 수 있음) */
  model: string;
  cost: number;
  ms: number;
}

/**
 * 모델 체인: [요청 모델, ...대체 모델]. 503(수요 과다)·시간 초과면 바로 다음 모델로,
 * 429(분당 한도)면 8초 기다렸다 같은 모델로 한 번 더. 대체 모델로 넘어가면 그 단계 동안은 그 모델을 계속 쓴다(sticky).
 */
export interface ModelChain {
  /** 이번 단계에서 지금 쓰는 모델의 체인 위치 */
  index: number;
}

export async function callModel(a: CallArgs, chainState: ModelChain = { index: 0 }): Promise<CallResult> {
  const chain = [a.model, ...FALLBACK_MODELS.filter((m) => m !== a.model)];
  let lastError: unknown;
  let rateLimitRetried = false;
  let secondPass = false;
  let start = Math.min(chainState.index, chain.length - 1);
  const skipped: string[] = [];
  while (start < chain.length - 1 && inCooldown(chain[start])) skipped.push(chain[start++]);
  if (skipped.length) {
    await addStep(a.runId, { kind: "system", agent: a.agent, phase: a.phase, name: "cooldown", reason: `최근 혼잡했던 모델 건너뜀: ${skipped.join(", ")} → ${chain[start]} 사용`, status: "retry" });
  }
  for (let i = start; i < chain.length; ) {
    const model = chain[i];
    const t0 = Date.now();
    try {
      const response = await getClient().models.generateContent({
        model,
        contents: a.messages,
        config: {
          systemInstruction: a.system,
          tools: [{ functionDeclarations: a.tools }],
          toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO } },
          thinkingConfig: { includeThoughts: true, thinkingLevel: LEVEL[a.effort] },
          maxOutputTokens: 16000,
          httpOptions: { timeout: TIMEOUT_MS },
        },
      });
      const ms = Date.now() - t0;
      const u = usageOf(response);
      const cost = costOf(model, u);
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      await addStep(a.runId, {
        kind: "llm",
        agent: a.agent,
        phase: a.phase,
        name: model,
        reason: summarize(response),
        input: { messages: a.messages.length, tools: a.tools.length, requested_model: a.model, fallback: model !== a.model },
        output: {
          finish_reason: response.candidates?.[0]?.finishReason ?? null,
          parts: parts.map((p) =>
            p.functionCall ? { functionCall: { name: p.functionCall.name, args: p.functionCall.args } } : p.thought ? { thought: (p.text ?? "").slice(0, 1200) } : p.text ? { text: p.text.slice(0, 2000) } : { other: Object.keys(p) },
          ),
        },
        durationMs: ms,
        inputTokens: u.input,
        outputTokens: u.output,
        cacheReadTokens: u.cachedRead,
        cost,
      });
      chainState.index = i;
      return { response, model, cost, ms };
    } catch (e) {
      lastError = e;
      const busy = isBusy(e);
      const rateLimited: boolean = e instanceof ApiError && e.status === 429 && !rateLimitRetried;
      // 체인 끝까지 모두 혼잡하면 15초 쉬고 대체 모델부터 한 바퀴 더 (최대 1번)
      const wrap = !rateLimited && !chain[i + 1] && !secondPass && chain.length > 1;
      const nextIndex = rateLimited ? i : wrap ? 1 : i + 1;
      const next = chain[nextIndex];
      const willRetry = busy && !!next;
      await addStep(a.runId, {
        kind: willRetry ? "system" : "llm",
        agent: a.agent,
        phase: a.phase,
        name: model,
        reason: willRetry
          ? rateLimited
            ? "Gemini 분당 한도 → 8초 뒤 같은 모델로 재시도"
            : wrap
              ? `모든 모델이 혼잡 → 15초 뒤 ${next}부터 한 번 더`
              : `Gemini 혼잡·시간 초과 → 대체 모델 ${next}로 전환`
          : "Gemini 호출 실패",
        output: { error: describeError(e) },
        status: willRetry ? "retry" : "error",
        durationMs: Date.now() - t0,
      });
      if (busy && !rateLimited) cooldownUntil.set(model, Date.now() + COOLDOWN_MS);
      if (!willRetry) throw e;
      rateLimitRetried = rateLimited;
      if (rateLimited) await sleep(8000);
      if (wrap) {
        secondPass = true;
        await sleep(15000);
      }
      i = nextIndex;
    }
  }
  throw lastError;
}

export interface NormalizedUsage {
  /** 캐시되지 않은 입력 토큰 */
  input: number;
  cachedRead: number;
  /** 출력 + 생각(thinking) 토큰 — 둘 다 출력 단가로 과금 */
  output: number;
}

function usageOf(r: GenerateContentResponse): NormalizedUsage {
  const m = r.usageMetadata ?? {};
  const cached = m.cachedContentTokenCount ?? 0;
  return {
    input: Math.max(0, (m.promptTokenCount ?? 0) - cached) + (m.toolUsePromptTokenCount ?? 0),
    cachedRead: cached,
    output: (m.candidatesTokenCount ?? 0) + (m.thoughtsTokenCount ?? 0),
  };
}

export function describeError(e: unknown): string {
  if (e instanceof MissingKeyError) return e.message;
  if (e instanceof ApiError) {
    if (e.status === 400 && /api key/i.test(e.message)) return "GEMINI_API_KEY가 올바르지 않습니다";
    if (e.status === 429) return "Gemini API 사용량 한도 초과 (무료 등급은 분당 요청 수가 적습니다. 잠시 후 이어서 실행하세요)";
    return `Gemini API 오류 ${e.status}: ${e.message.slice(0, 300)}`;
  }
  const name = (e as { name?: string } | null)?.name;
  if (name === "AbortError" || name === "TimeoutError") return "Gemini 응답 시간 초과";
  return (e as Error)?.message ?? String(e);
}

/** 트레이스에 보여줄 "왜": 생각 요약 → 없으면 텍스트 */
function summarize(r: GenerateContentResponse): string {
  const parts = r.candidates?.[0]?.content?.parts ?? [];
  const thought = parts.filter((p) => p.thought && p.text).map((p) => p.text).join("\n").trim();
  const text = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join("\n").trim();
  return (thought || text).slice(0, 1200);
}
