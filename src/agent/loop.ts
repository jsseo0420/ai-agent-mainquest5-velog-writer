// 에이전트 루프: 계획 → 도구 호출 → 결과 관찰 → 다음 행동.
// 매 반복(모델 응답 + 도구 결과)을 DB에 저장하므로, 요청이 끊겨도 마지막 저장 지점부터 이어서 실행할 수 있다.
import type { Part } from "@google/genai";
import { LIMITS, type RunSettings } from "@/lib/config";
import { GitHubNotFoundError, GitHubRateLimitError } from "@/lib/github";
import { addStep, updateRun } from "@/lib/repo";
import type { AgentName, Phase, Run } from "@/lib/types";
import { callModel, type ModelChain, type Msg } from "./llm";
import { TERMINAL_TOOLS, toApiTools, type AnyTool, type ToolContext } from "./tools";

export interface LoopConfig {
  run: Run;
  agent: AgentName;
  phase: Phase;
  model: string;
  system: string;
  tools: AnyTool[];
  settings: RunSettings;
  maxToolCalls: number;
  /** 이 요청이 루프를 멈추고 저장해야 하는 시각 */
  deadline: number;
  /** 이 요청이 시작될 때까지 쌓인 실행 시간 (사람 대기 제외) */
  activeMsAtStart: number;
  requestStartedAt: number;
}

export type LoopResult =
  | { kind: "terminal"; tool: string; input: Record<string, unknown> }
  | { kind: "yield" }
  | { kind: "failed"; reason: string };

/** 실행이 멈춰야 하는 치명적 오류 (재시도해도 소용없음) */
export class FatalRunError extends Error {}

/** 안전 필터 등으로 응답이 막힌 경우 */
const BLOCKED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "LANGUAGE"]);

export async function runAgentLoop(cfg: LoopConfig): Promise<LoopResult> {
  const { run } = cfg;
  const messages = run.messages as Msg[];
  const apiTools = toApiTools(cfg.tools, cfg.settings.toolDescriptions);
  const terminalName = cfg.tools.find((t) => TERMINAL_TOOLS.has(t.name))?.name ?? "submit";
  const ctx: ToolContext = {
    run,
    gh: {
      onRetry: (e) =>
        void addStep(run.id, { kind: "system", agent: cfg.agent, phase: cfg.phase, name: "retry", reason: `GitHub 재시도 ${e.attempt}회차`, output: e, status: "retry" }),
    },
  };
  let nudges = 0;
  let turnsOverLimit = 0;
  const chain: ModelChain = { index: run.context.modelChainIndex ?? 0 };

  const nudge = async (modelContent: Msg | null, text: string, why: string): Promise<LoopResult | null> => {
    nudges += 1;
    if (nudges > 2) return { kind: "failed", reason: `에이전트가 ${terminalName}를 호출하지 않고 멈춤 (중간 포기: ${why})` };
    if (modelContent) messages.push(modelContent);
    messages.push({ role: "user", parts: [{ text }] });
    await addStep(run.id, { kind: "system", agent: cfg.agent, phase: cfg.phase, name: "nudge", reason: `${why} → 다시 요청`, status: "retry" });
    await save(run, messages);
    return null;
  };

  while (true) {
    // ── 종료 조건 ──
    if (Date.now() > cfg.deadline) return { kind: "yield" };
    if (run.total_cost >= LIMITS.maxCostUsd) return { kind: "failed", reason: `비용 한도 초과 ($${run.total_cost.toFixed(3)} ≥ $${LIMITS.maxCostUsd})` };
    const active = cfg.activeMsAtStart + (Date.now() - cfg.requestStartedAt) - (run.context.timeBudgetBaseMs ?? 0);
    if (active > LIMITS.maxActiveMs) return { kind: "failed", reason: `시간 한도 초과 (${Math.round(active / 1000)}초)` };
    if (run.llm_turns >= LIMITS.llmTurnsPerPhase) return { kind: "failed", reason: `한 단계의 LLM 호출 한도(${LIMITS.llmTurnsPerPhase}회) 도달` };

    // ── 계획·행동 결정 (LLM) ──
    const { response, cost } = await callModel({
      runId: run.id,
      agent: cfg.agent,
      phase: cfg.phase,
      model: cfg.model,
      system: cfg.system,
      tools: apiTools,
      messages,
      effort: cfg.settings.effort,
    }, chain);
    run.total_cost += cost;
    run.llm_turns += 1;
    run.context.modelChainIndex = chain.index;

    const cand = response.candidates?.[0];
    const finish = String(cand?.finishReason ?? "");
    if (!cand?.content?.parts?.length) {
      if (BLOCKED.has(finish) || response.promptFeedback?.blockReason) {
        return { kind: "failed", reason: `모델 응답이 안전 필터에 막힘 (${finish || response.promptFeedback?.blockReason})` };
      }
      const r = await nudge(null, `응답이 비어 있습니다. 필요한 도구를 호출하고, 끝났다면 ${terminalName}를 호출하세요.`, `빈 응답 (${finish || "이유 없음"})`);
      if (r) return r;
      continue;
    }
    // 모델 응답은 생각 서명(thoughtSignature)까지 그대로 대화에 붙인다
    const modelContent: Msg = { role: "model", parts: cand.content.parts };
    if (BLOCKED.has(finish)) return { kind: "failed", reason: `모델 응답이 안전 필터에 막힘 (${finish})` };
    if (finish === "MAX_TOKENS") return { kind: "failed", reason: "응답이 최대 출력 토큰에서 잘림" };
    if (finish === "MALFORMED_FUNCTION_CALL") {
      const r = await nudge(null, "방금 도구 호출 형식이 잘못되었습니다. 스키마에 맞게 다시 호출하세요.", "잘못된 형식의 도구 호출");
      if (r) return r;
      continue;
    }

    const calls = cand.content.parts.filter((p) => p.functionCall).map((p) => p.functionCall!);
    if (calls.length === 0) {
      const r = await nudge(modelContent, `아직 단계가 끝나지 않았습니다. 필요한 도구를 호출하고, 끝났다면 ${terminalName}를 호출하세요.`, "제출 없이 응답 종료");
      if (r) return r;
      continue;
    }

    // ── 도구 실행 (제출 도구는 마지막) ──
    const order = calls.map((c, i) => ({ c, i })).sort((a, b) => Number(TERMINAL_TOOLS.has(a.c.name ?? "")) - Number(TERMINAL_TOOLS.has(b.c.name ?? "")) || a.i - b.i);
    const responses: Part[] = new Array(calls.length);
    let terminal: LoopResult | null = null;

    for (const { c: fc, i } of order) {
      const name = fc.name ?? "";
      const def = cfg.tools.find((t) => t.name === name);
      const t0 = Date.now();
      const input = (fc.args ?? {}) as Record<string, unknown>;
      const reason = typeof input.reason === "string" ? input.reason : null;
      const isTerminal = TERMINAL_TOOLS.has(name);
      let output: unknown;
      let isError = false;

      if (!def) {
        isError = true;
        output = { error: `이 단계에서 쓸 수 없는 도구입니다: ${name}` };
      } else if (!isTerminal && run.tool_calls >= cfg.maxToolCalls) {
        isError = true;
        output = { error: `도구 호출 한도(${cfg.maxToolCalls}회)에 도달했습니다. 지금까지 얻은 정보로 바로 ${terminalName}를 호출하세요.` };
        if (!run.context.forcedFinish) {
          run.context.forcedFinish = true;
          await addStep(run.id, { kind: "system", agent: cfg.agent, phase: cfg.phase, name: "limit", reason: "도구 호출 한도 도달 → 제출 강제", status: "retry" });
        }
      } else if (terminal) {
        isError = true;
        output = { error: "이미 제출했습니다." };
      } else {
        const parsed = def.schema.safeParse(input);
        if (!parsed.success) {
          // 스키마와 다른 입력 → 오류를 돌려주고 모델이 고치게 함
          isError = true;
          output = { error: "입력이 스키마와 다릅니다", issues: parsed.error.issues.map((x: { path: PropertyKey[]; message: string }) => `${x.path.join(".")}: ${x.message}`) };
        } else {
          try {
            if (!isTerminal) run.tool_calls += 1;
            const r = await def.run(ctx, parsed.data);
            output = r.output;
            isError = !!r.isError;
            if (r.terminal) terminal = { kind: "terminal", tool: name, input: parsed.data as Record<string, unknown> };
          } catch (e) {
            if (e instanceof GitHubRateLimitError) {
              await addStep(run.id, { kind: "tool", agent: cfg.agent, phase: cfg.phase, name, reason, input, output: { error: e.message }, status: "error", durationMs: Date.now() - t0 });
              throw new FatalRunError(e.message);
            }
            isError = true;
            output = { error: e instanceof GitHubNotFoundError ? `${e.message} — 다른 경로를 시도하세요` : (e as Error).message };
          }
        }
      }

      await addStep(run.id, {
        kind: "tool",
        agent: cfg.agent,
        phase: cfg.phase,
        name,
        reason,
        input: stripReason(input),
        output,
        status: isError ? "error" : "ok",
        durationMs: Date.now() - t0,
      });
      responses[i] = { functionResponse: { id: fc.id, name, response: isError ? { error: output } : { output } } };
    }

    messages.push(modelContent, { role: "user", parts: responses });
    await save(run, messages);
    if (terminal) return terminal;
    // 한도 도달 후에도 제출하지 않고 3번 더 도구를 부르면 중단
    if (run.tool_calls >= cfg.maxToolCalls && calls.some((c) => !TERMINAL_TOOLS.has(c.name ?? ""))) {
      turnsOverLimit += 1;
      if (turnsOverLimit >= 3) return { kind: "failed", reason: "도구 호출 한도 도달 후에도 제출하지 않음 (불필요한 반복)" };
    }
  }
}

async function save(run: Run, messages: Msg[]) {
  run.messages = messages;
  await updateRun(run.id, { messages, tool_calls: run.tool_calls, llm_turns: run.llm_turns, context: run.context });
}

function stripReason(input: Record<string, unknown>) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { reason, ...rest } = input;
  return rest;
}
