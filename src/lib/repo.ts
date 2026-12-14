// DB 읽기·쓰기 함수 모음 (runs, steps, posts)
import { randomUUID } from "crypto";
import { query } from "./db";
import type { RunSettings } from "./config";
import type { Post, Run, RunContext, Step, StepKind } from "./types";

const J = (v: unknown) => JSON.stringify(v ?? null);

export async function createRun(input: {
  repoUrl: string;
  owner: string;
  repo: string;
  topicHint?: string | null;
  settings: RunSettings;
  evalTag?: string | null;
}): Promise<Run> {
  const id = randomUUID().slice(0, 8);
  const rows = await query<Run>(
    `INSERT INTO runs (id, repo_url, owner, repo, topic_hint, status, settings, context, eval_tag)
     VALUES ($1,$2,$3,$4,$5,'queued',$6::jsonb,$7::jsonb,$8) RETURNING *`,
    [id, input.repoUrl, input.owner, input.repo, input.topicHint || null, J(input.settings), J({ autoRevisions: 0, humanRevisions: 0 }), input.evalTag || null],
  );
  return rows[0];
}

export async function getRun(id: string): Promise<Run | null> {
  const rows = await query<Run>(`SELECT * FROM runs WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function listRuns(limit = 50): Promise<Omit<Run, "messages">[]> {
  return query(
    `SELECT id, created_at, updated_at, repo_url, owner, repo, topic_hint, status, phase, agent, settings, context,
            tool_calls, llm_turns, total_cost, total_input_tokens, total_output_tokens, active_ms, error, eval_tag
     FROM runs ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
}

export async function countRunsToday(): Promise<number> {
  const rows = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM runs WHERE created_at > now() - interval '1 day' AND eval_tag IS NULL`,
  );
  return rows[0]?.n ?? 0;
}

type RunPatch = Partial<Pick<Run, "status" | "phase" | "agent" | "context" | "messages" | "tool_calls" | "llm_turns" | "error">>;

export async function updateRun(id: string, patch: RunPatch): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    params.push(k === "context" || k === "messages" ? J(v) : v);
    sets.push(`${k} = $${params.length}${k === "context" || k === "messages" ? "::jsonb" : ""}`);
  }
  if (!sets.length) return;
  params.push(id);
  await query(`UPDATE runs SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length}`, params);
}

export async function patchContext(run: Run, patch: Partial<RunContext>): Promise<RunContext> {
  const context = { ...run.context, ...patch };
  run.context = context;
  await updateRun(run.id, { context });
  return context;
}

export async function addActiveMs(id: string, ms: number): Promise<void> {
  await query(`UPDATE runs SET active_ms = active_ms + $1 WHERE id = $2`, [Math.round(ms), id]);
}

/** 동시에 두 요청이 같은 실행을 진행하지 않도록 잠금을 잡는다. 잡으면 true */
export async function acquireLock(id: string, ms: number): Promise<boolean> {
  const rows = await query(
    `UPDATE runs SET locked_until = now() + ($1::int * interval '1 millisecond')
     WHERE id = $2 AND (locked_until IS NULL OR locked_until < now()) RETURNING id`,
    [ms, id],
  );
  return rows.length > 0;
}

export async function releaseLock(id: string): Promise<void> {
  await query(`UPDATE runs SET locked_until = NULL WHERE id = $1`, [id]);
}

export interface NewStep {
  kind: StepKind;
  agent?: string | null;
  phase?: string | null;
  name: string;
  reason?: string | null;
  input?: unknown;
  output?: unknown;
  status?: "ok" | "error" | "retry";
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  cost?: number;
}

export async function addStep(runId: string, s: NewStep): Promise<void> {
  await query(
    `INSERT INTO steps (run_id, kind, agent, phase, name, reason, input, output, status, duration_ms,
                        input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15)`,
    [
      runId, s.kind, s.agent ?? null, s.phase ?? null, s.name, s.reason ?? null, J(s.input), J(s.output),
      s.status ?? "ok", Math.round(s.durationMs ?? 0), s.inputTokens ?? 0, s.outputTokens ?? 0,
      s.cacheReadTokens ?? 0, s.cacheWriteTokens ?? 0, s.cost ?? 0,
    ],
  );
  if (s.cost || s.inputTokens || s.outputTokens) {
    await query(
      `UPDATE runs SET total_cost = total_cost + $1, total_input_tokens = total_input_tokens + $2,
              total_output_tokens = total_output_tokens + $3 WHERE id = $4`,
      [s.cost ?? 0, (s.inputTokens ?? 0) + (s.cacheReadTokens ?? 0) + (s.cacheWriteTokens ?? 0), s.outputTokens ?? 0, runId],
    );
  }
}

export async function listSteps(runId: string): Promise<Step[]> {
  return query<Step>(`SELECT * FROM steps WHERE run_id = $1 ORDER BY id`, [runId]);
}

export async function savePost(p: {
  runId: string;
  title: string;
  body: string;
  refs: unknown;
  checks: unknown;
  editedByHuman: boolean;
}): Promise<Post> {
  const rows = await query<Post>(
    `INSERT INTO posts (run_id, title, body, refs, checks, edited_by_human)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6)
     ON CONFLICT (run_id) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, refs = EXCLUDED.refs,
       checks = EXCLUDED.checks, edited_by_human = EXCLUDED.edited_by_human, created_at = now()
     RETURNING *`,
    [p.runId, p.title, p.body, J(p.refs), J(p.checks), p.editedByHuman],
  );
  return rows[0];
}

export async function getPost(runId: string): Promise<Post | null> {
  const rows = await query<Post>(`SELECT * FROM posts WHERE run_id = $1`, [runId]);
  return rows[0] ?? null;
}

/** 실행별 도구·LLM 호출 수 */
export async function runCallCounts(): Promise<{ run_id: string; tools: number; llm: number; errors: number }[]> {
  return query(
    `SELECT run_id, count(*) FILTER (WHERE kind = 'tool')::int AS tools, count(*) FILTER (WHERE kind = 'llm')::int AS llm,
            count(*) FILTER (WHERE status = 'error')::int AS errors
     FROM steps GROUP BY run_id`,
  );
}

/** 대시보드용: 단계·에이전트별 시간·토큰·비용 합계 */
export async function phaseStats(): Promise<
  { phase: string; agent: string; kind: string; n: number; ms: number; tokens: number; cost: number }[]
> {
  return query(
    `SELECT coalesce(phase,'-') AS phase, coalesce(agent,'-') AS agent, kind, count(*)::int AS n,
            sum(duration_ms)::int AS ms, sum(input_tokens + output_tokens + cache_read_tokens + cache_write_tokens)::int AS tokens,
            sum(cost)::float AS cost
     FROM steps GROUP BY 1,2,3 ORDER BY 1,2,3`,
  );
}
