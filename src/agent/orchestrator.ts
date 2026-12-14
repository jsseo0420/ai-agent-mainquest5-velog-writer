// 상태 머신: queued → researching → awaiting_topic → writing(작성↔검토) → awaiting_approval → completed
// advanceRun은 사람을 기다리는 상태가 되거나, 요청 시간 예산을 다 쓰거나, 실패할 때까지 진행한다.
import { LIMITS } from "@/lib/config";
import { gh, GitHubNotFoundError, GitHubRateLimitError } from "@/lib/github";
import { referenceTargets, verifyReferences } from "@/lib/references";
import { addActiveMs, addStep, acquireLock, getRun, releaseLock, savePost, updateRun } from "@/lib/repo";
import { allPassed, checkPostRules } from "@/lib/rules";
import { ACTIVE_STATUSES, type Draft, type Evidence, type Run, type RunStatus, type Topic } from "@/lib/types";
import { describeError, type Msg } from "./llm";
import { FatalRunError, runAgentLoop, type LoopResult } from "./loop";
import * as P from "./prompts";
import { TOOLSETS } from "./tools";

export async function advanceRun(runId: string): Promise<Run | null> {
  const started = Date.now();
  if (!(await acquireLock(runId, LIMITS.requestBudgetMs + 120_000))) return getRun(runId); // 다른 요청이 진행 중
  let run = await getRun(runId);
  try {
    if (!run) return null;
    const deadline = started + LIMITS.requestBudgetMs;
    const activeAtStart = run.active_ms;

    while (ACTIVE_STATUSES.includes(run.status) && Date.now() < deadline) {
      const res = await step(run, deadline, activeAtStart, started);
      if (res === "yield") break;
      run = (await getRun(runId))!;
    }
  } catch (e) {
    if (run) await fail(run, e instanceof FatalRunError ? e.message : describeError(e));
  } finally {
    await addActiveMs(runId, Date.now() - started);
    await releaseLock(runId);
  }
  return getRun(runId);
}

async function step(run: Run, deadline: number, activeAtStart: number, startedAt: number): Promise<"continue" | "yield"> {
  const s = run.settings;
  const base = { run, settings: s, deadline, activeMsAtStart: activeAtStart, requestStartedAt: startedAt };

  if (run.status === "queued") {
    await addStep(run.id, { kind: "system", name: "start", reason: `실행 시작: ${run.owner}/${run.repo}`, input: { settings: s, hint: run.topic_hint } });
    // 저장소가 없거나 비공개면 에이전트를 돌리지 않고 바로 실패 (비용 0)
    try {
      await gh(`/repos/${run.owner}/${run.repo}`);
    } catch (e) {
      if (e instanceof GitHubNotFoundError) {
        await fail(run, "저장소를 찾을 수 없습니다. 공개 저장소 URL인지 확인하세요.");
        return "yield";
      }
      if (e instanceof GitHubRateLimitError) throw new FatalRunError(e.message);
      throw e;
    }
    if (s.architecture === "single") {
      await startAgent(run, "researching", "single", "single", P.researcherKickoff(run.owner, run.repo, run.topic_hint));
    } else {
      await startAgent(run, "researching", "research", "researcher", P.researcherKickoff(run.owner, run.repo, run.topic_hint));
    }
    return "continue";
  }

  if (run.status === "researching" && run.agent === "single") {
    const r = await runAgentLoop({ ...base, agent: "single", phase: "single", model: s.writerModel, system: P.singleSystem(s), tools: TOOLSETS.single, maxToolCalls: LIMITS.researchToolCalls + LIMITS.writeToolCalls });
    if (r.kind !== "terminal") return handleNonTerminal(run, r);
    await acceptDraft(run, r.input);
    await finishWriting(run);
    return "continue";
  }

  if (run.status === "researching") {
    const r = await runAgentLoop({ ...base, agent: "researcher", phase: "research", model: s.researcherModel, system: P.researcherSystem(s), tools: TOOLSETS.researcher, maxToolCalls: LIMITS.researchToolCalls });
    if (r.kind !== "terminal") return handleNonTerminal(run, r);
    const input = r.input as { plan_summary?: string; insufficient?: string; topics: Omit<Topic, "id">[] };
    const topics: Topic[] = input.topics.map((t, i) => ({ ...t, id: `t${i + 1}` }));
    await updateRun(run.id, {
      status: "awaiting_topic",
      context: { ...run.context, plan: input.plan_summary, topics, insufficient: input.insufficient, forcedFinish: false },
    });
    await addStep(run.id, { kind: "system", phase: "research", name: "awaiting_topic", reason: input.insufficient ? `글감 부족: ${input.insufficient}` : `글감 후보 ${topics.length}개 → 사람의 선택을 기다림` });
    if (s.autoApprove) {
      const fresh = (await getRun(run.id))!;
      if (!topics.length) {
        await fail(fresh, `글감 부족으로 자동 진행 불가: ${input.insufficient ?? ""}`);
        return "yield";
      }
      await selectTopic(fresh, { topicId: topics[0].id, note: "(평가 모드: 1순위 자동 선택)" });
    }
    return "continue";
  }

  if (run.status === "writing" && run.phase === "write") {
    const r = await runAgentLoop({ ...base, agent: "writer", phase: "write", model: s.writerModel, system: P.writerSystem(s), tools: TOOLSETS.writer, maxToolCalls: LIMITS.writeToolCalls });
    if (r.kind !== "terminal") return handleNonTerminal(run, r);
    const draft = await acceptDraft(run, r.input);
    if (!s.reviewer) {
      await finishWriting(run);
      return "continue";
    }
    // 작성 에이전트 대화는 따로 보관하고, 검토 에이전트를 새로 시작
    run.context = { ...run.context, savedWriterMessages: run.messages };
    await startAgent(run, "writing", "review", "reviewer", P.reviewerKickoff(run.owner, run.repo, run.context.selectedTopic!, draft));
    return "continue";
  }

  if (run.status === "writing" && run.phase === "review") {
    const r = await runAgentLoop({ ...base, agent: "reviewer", phase: "review", model: s.reviewerModel, system: P.reviewerSystem(), tools: TOOLSETS.reviewer, maxToolCalls: LIMITS.reviewToolCalls });
    if (r.kind !== "terminal") return handleNonTerminal(run, r);
    const review = r.input as { approved: boolean; issues: string[] };
    // 검토 에이전트의 판단만 믿지 않고, 코드 검사 결과를 함께 본다
    const codeOk = allPassed(run.context.checks ?? []) && (run.context.missingRefs?.shas.length ?? 0) + (run.context.missingRefs?.paths.length ?? 0) === 0;
    const approved = review.approved && codeOk;
    const issues = [...review.issues];
    if (!codeOk) {
      for (const c of run.context.checks ?? []) if (!c.passed) issues.push(`[규칙] ${c.label}: ${c.detail}`);
      const m = run.context.missingRefs;
      if (m?.shas.length) issues.push(`[근거] 저장소에 없는 커밋: ${m.shas.join(", ")}`);
      if (m?.paths.length) issues.push(`[근거] 저장소에 없는 파일: ${m.paths.join(", ")}`);
    }
    run.context.reviewNotes = issues;
    await addStep(run.id, { kind: "system", phase: "review", name: approved ? "review_passed" : "review_failed", reason: approved ? "검토 통과" : `검토 실패 (${issues.length}건)`, output: { reviewer_approved: review.approved, code_checks_ok: codeOk, issues } });

    const autoRev = run.context.autoRevisions ?? 0;
    if (approved || autoRev >= LIMITS.autoRevisions) {
      if (!approved) await addStep(run.id, { kind: "system", phase: "review", name: "limit", reason: `자동 수정 ${LIMITS.autoRevisions}회 초과 → 실패 항목을 표시한 채 사람 승인으로`, status: "retry" });
      await finishWriting(run);
      return "continue";
    }
    run.context.autoRevisions = autoRev + 1;
    await reopenWriter(run, `검토 결과 고칠 점이 있습니다 (자동 수정 ${autoRev + 1}/${LIMITS.autoRevisions}회차). 고친 뒤 check_post_rules로 확인하고 submit_draft를 다시 호출하세요.\n- ${issues.join("\n- ")}`);
    return "continue";
  }
  return "yield";
}

async function handleNonTerminal(run: Run, r: Exclude<LoopResult, { kind: "terminal" }>): Promise<"yield"> {
  if (r.kind === "failed") await fail(run, r.reason);
  return "yield";
}

/** 새 에이전트 대화를 시작한다 */
async function startAgent(run: Run, status: RunStatus, phase: Run["phase"], agent: Run["agent"], kickoff: string) {
  const messages: Msg[] = [{ role: "user", parts: [{ text: kickoff }] }];
  run.status = status;
  run.phase = phase;
  run.agent = agent;
  run.messages = messages;
  run.tool_calls = 0;
  run.llm_turns = 0;
  run.context.forcedFinish = false;
  run.context.modelChainIndex = 0;
  await updateRun(run.id, { status, phase, agent, messages, tool_calls: 0, llm_turns: 0, context: run.context });
}

/** 작성 에이전트의 이전 대화에 피드백을 붙여 다시 작성하게 한다 */
async function reopenWriter(run: Run, feedback: string) {
  const saved = (run.context.savedWriterMessages ?? (run.agent === "writer" ? run.messages : null)) as Msg[] | null;
  const messages: Msg[] = saved
    ? [...saved, { role: "user", parts: [{ text: feedback }] }]
    : [{ role: "user", parts: [{ text: P.writerKickoff(run.owner, run.repo, run.context.selectedTopic!, run.topic_hint) + "\n\n" + feedback }] }];
  run.status = "writing";
  run.phase = "write";
  run.agent = "writer";
  run.messages = messages;
  run.context.forcedFinish = false;
  run.context.modelChainIndex = 0;
  await updateRun(run.id, { status: "writing", phase: "write", agent: "writer", messages, tool_calls: 0, llm_turns: 0, context: run.context });
}

async function acceptDraft(run: Run, input: Record<string, unknown>): Promise<Draft> {
  const draft: Draft = {
    title: String(input.title ?? "").trim(),
    body: String(input.body_markdown ?? "").trim(),
    references: (input.references as Evidence[]) ?? [],
  };
  const checks = checkPostRules(draft.title, draft.body);
  const t = referenceTargets(draft.body, draft.references);
  const v = await verifyReferences(run.owner, run.repo, t.shas, t.paths);
  run.context = { ...run.context, draft, checks, missingRefs: { shas: v.missing_shas, paths: v.missing_paths } };
  await updateRun(run.id, { context: run.context });
  await addStep(run.id, {
    kind: "system",
    agent: run.agent,
    phase: run.phase,
    name: "draft_checked",
    reason: `초안 코드 검사: 규칙 ${checks.filter((c) => c.passed).length}/${checks.length} 통과, 없는 근거 ${v.missing_shas.length + v.missing_paths.length}건`,
    output: { checks, verify: v },
    status: allPassed(checks) && v.all_found ? "ok" : "error",
  });
  return draft;
}

async function finishWriting(run: Run) {
  await updateRun(run.id, { status: "awaiting_approval", context: run.context });
  await addStep(run.id, { kind: "system", phase: run.phase, name: "awaiting_approval", reason: "초안 완성 → 사람의 승인을 기다림" });
  if (run.settings.autoApprove) {
    const fresh = (await getRun(run.id))!;
    await decide(fresh, { action: "approve", actor: "평가 모드 자동 승인" });
  }
}

async function fail(run: Run, reason: string) {
  const resumeStatus = ACTIVE_STATUSES.includes(run.status) && run.status !== "queued" ? run.status : run.context.resumeStatus;
  run.context = { ...run.context, failureReason: reason, resumeStatus };
  await updateRun(run.id, { status: "failed", error: reason, context: run.context });
  await addStep(run.id, { kind: "system", phase: run.phase, name: "failed", reason, status: "error" });
}

// ───────────────────────── 사람 개입 ─────────────────────────

export class ActionError extends Error {}

export async function selectTopic(run: Run, input: { topicId?: string; custom?: Omit<Topic, "id" | "evidence"> & { evidence?: Evidence[] }; note?: string; edits?: Partial<Topic> }) {
  if (run.status !== "awaiting_topic") throw new ActionError(`글감을 고를 수 있는 상태가 아닙니다 (현재: ${run.status})`);
  let topic: Topic | undefined;
  if (input.custom) topic = { id: "custom", evidence: [], ...input.custom };
  else topic = run.context.topics?.find((t) => t.id === input.topicId);
  if (!topic) throw new ActionError("글감을 찾을 수 없습니다");
  if (input.edits) topic = { ...topic, ...input.edits, id: topic.id };
  const selected = { ...topic, userNote: input.note || undefined };
  run.context = { ...run.context, selectedTopic: selected, autoRevisions: 0 };
  await addStep(run.id, { kind: "human", phase: "topic", name: "select_topic", reason: input.custom ? "사람이 직접 글감 입력" : `사람이 글감 선택: ${topic.title}`, input: selected });
  await startAgent(run, "writing", "write", "writer", P.writerKickoff(run.owner, run.repo, selected, run.topic_hint));
}

export type Decision =
  | { action: "approve"; title?: string; body?: string; actor?: string }
  | { action: "revise"; feedback: string }
  | { action: "reject"; reason?: string };

export async function decide(run: Run, d: Decision) {
  if (run.status !== "awaiting_approval") throw new ActionError(`승인할 수 있는 상태가 아닙니다 (현재: ${run.status})`);
  const draft = run.context.draft;
  if (!draft) throw new ActionError("초안이 없습니다");

  if (d.action === "approve") {
    const title = d.title?.trim() || draft.title;
    const body = d.body?.trim() || draft.body;
    const edited = title !== draft.title || body !== draft.body;
    const checks = edited ? checkPostRules(title, body) : (run.context.checks ?? checkPostRules(title, body));
    await addStep(run.id, { kind: "human", phase: "approval", name: "approve", reason: d.actor ?? (edited ? "사람이 직접 고친 뒤 승인" : "사람이 초안 승인"), input: { edited } });
    // 데이터를 쓰는 유일한 도구. 에이전트에게는 주지 않고, 승인했을 때만 서버가 실행한다
    const t0 = Date.now();
    const post = await savePost({ runId: run.id, title, body, refs: draft.references, checks, editedByHuman: edited });
    await addStep(run.id, { kind: "tool", phase: "approval", name: "save_post", reason: "승인된 최종본 저장", input: { title }, output: { post_id: post.id, chars: body.length }, durationMs: Date.now() - t0 });
    await updateRun(run.id, { status: "completed" });
    return;
  }
  if (d.action === "revise") {
    const n = run.context.humanRevisions ?? 0;
    if (n >= LIMITS.humanRevisions) throw new ActionError(`수정 요청은 ${LIMITS.humanRevisions}회까지 가능합니다. 승인하거나 반려하세요.`);
    if (!d.feedback?.trim()) throw new ActionError("수정 요청 내용을 입력하세요");
    run.context.humanRevisions = n + 1;
    run.context.autoRevisions = 0;
    await addStep(run.id, { kind: "human", phase: "approval", name: "revise", reason: `사람의 수정 요청 (${n + 1}/${LIMITS.humanRevisions})`, input: { feedback: d.feedback } });
    await reopenWriter(run, `사람이 초안을 보고 수정을 요청했습니다. 반영해서 다시 제출하세요.\n요청: ${d.feedback}`);
    return;
  }
  await addStep(run.id, { kind: "human", phase: "approval", name: "reject", reason: d.reason || "사람이 초안 반려" });
  await updateRun(run.id, { status: "cancelled" });
}

export async function resumeRun(run: Run) {
  if (run.status !== "failed") throw new ActionError("실패한 실행만 이어서 실행할 수 있습니다");
  const to = run.context.resumeStatus;
  if (!to) throw new ActionError("이어서 실행할 지점이 없습니다. 새로 실행하세요.");
  await addStep(run.id, { kind: "human", name: "resume", reason: `이어서 실행 → ${to} (${run.phase} 단계, 마지막 저장 지점부터)` });
  // 사람이 이어서 실행을 누르면 시간 한도를 지금부터 다시 센다
  run.context = { ...run.context, failureReason: undefined, timeBudgetBaseMs: run.active_ms };
  await updateRun(run.id, { status: to, error: null, llm_turns: 0, context: run.context });
}

export async function cancelRun(run: Run) {
  if (["completed", "cancelled"].includes(run.status)) throw new ActionError("이미 끝난 실행입니다");
  await addStep(run.id, { kind: "human", name: "cancel", reason: "사람이 실행 중단" });
  await updateRun(run.id, { status: "cancelled" });
}
