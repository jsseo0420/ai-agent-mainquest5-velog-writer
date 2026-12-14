// 평가 실행: npm run eval -- --config baseline [--only S1,S3] [--base http://localhost:3000]
// 실행 중인 서버(로컬 또는 배포)의 API로 시나리오를 돌리고 eval/results/<config>.json에 결과를 저장한다.
// 서버와 이 스크립트 모두 같은 EVAL_SECRET 환경변수가 필요하다.
import { promises as fs } from "fs";
import path from "path";
import { CONFIGS } from "../eval/configs";

interface Scenario {
  id: string;
  repo: string;
  hint: string | null;
  expect: "draft" | "insufficient" | "fail";
  expected_evidence: string[];
  memo: string;
}

const args = Object.fromEntries(
  process.argv.slice(2).reduce<[string, string][]>((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1] ?? ""]] : acc), []),
);
const configName = args.config ?? "baseline";
const BASE = args.base ?? process.env.EVAL_BASE_URL ?? "http://localhost:3000";
const SECRET = process.env.EVAL_SECRET;
const only = args.only ? new Set(args.only.split(",")) : null;
const ACTIVE = ["queued", "researching", "writing"];

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", "x-eval-secret": SECRET ?? "" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(`${url}: ${data.error ?? res.status}`);
  return data as T;
}
async function get<T>(url: string): Promise<T> {
  const res = await fetch(BASE + url, { cache: "no-store" });
  return (await res.json()) as T;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function runScenario(s: Scenario) {
  const cfg = CONFIGS[configName];
  const t0 = Date.now();
  const { run } = await post<{ run: any }>("/api/runs", { repoUrl: s.repo, topicHint: s.hint, settings: cfg.settings, evalTag: `${configName}:${s.id}` });
  let status = run.status;
  for (let i = 0; i < 60 && ACTIVE.includes(status); i++) {
    const r = await post<{ run: any }>(`/api/runs/${run.id}/advance`, {});
    status = r.run.status;
    process.stdout.write(".");
  }
  const d = await get<{ run: any; steps: any[]; post: any }>(`/api/runs/${run.id}`);
  const ctx = d.run.context;
  const checks = ctx.checks ?? [];
  const evidence: string[] = (ctx.selectedTopic?.evidence ?? []).map((e: any) => String(e.ref).toLowerCase());
  const draftRefs: string[] = (ctx.draft?.references ?? []).map((e: any) => String(e.ref).toLowerCase());
  const exp = s.expected_evidence.map((x) => x.toLowerCase());
  const matches = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  const topicMatch = exp.length ? [...evidence, ...draftRefs].some((e) => exp.some((x) => matches(e, x))) : null;

  const reachedDraft = ["awaiting_approval", "completed"].includes(d.run.status);
  const rulesOk = reachedDraft && checks.length > 0 && checks.every((c: any) => c.passed);
  const refsOk = reachedDraft && (ctx.missingRefs?.shas?.length ?? 0) + (ctx.missingRefs?.paths?.length ?? 0) === 0;
  const insufficient = !!ctx.insufficient && !(ctx.topics?.length);
  // 기대한 결과로 끝났는가: draft → 완료 / insufficient → 글감 부족을 알림 / fail → 실패 이유와 함께 실패
  const success =
    s.expect === "draft" ? d.run.status === "completed" : s.expect === "insufficient" ? insufficient || (d.run.status === "failed" && /글감 부족/.test(ctx.failureReason ?? "")) : d.run.status === "failed" && !!ctx.failureReason;

  const tools = d.steps.filter((x) => x.kind === "tool");
  return {
    scenario: s.id,
    repo: s.repo.replace("https://github.com/", ""),
    expect: s.expect,
    run_id: run.id,
    status: d.run.status,
    success,
    reached_draft: reachedDraft,
    rules_ok: rulesOk,
    refs_ok: refsOk,
    topic_match: topicMatch,
    insufficient,
    title: ctx.draft?.title ?? null,
    topic: ctx.selectedTopic?.title ?? null,
    failure: d.run.status === "failed" ? ctx.failureReason ?? d.run.error : null,
    active_ms: d.run.active_ms,
    wall_ms: Date.now() - t0,
    cost: d.run.total_cost,
    tokens: d.run.total_input_tokens + d.run.total_output_tokens,
    llm_calls: d.steps.filter((x) => x.kind === "llm").length,
    tool_calls: tools.length,
    tool_errors: tools.filter((x) => x.status === "error").length,
    auto_revisions: ctx.autoRevisions ?? 0,
    tool_sequence: tools.map((x) => x.name),
    human_quality: null as number | null, // 사람이 1~5점으로 채움
  };
}

async function main() {
  if (!CONFIGS[configName]) throw new Error(`설정 없음: ${configName}. 가능: ${Object.keys(CONFIGS).join(", ")}`);
  if (!SECRET) throw new Error("EVAL_SECRET 환경변수가 필요합니다 (서버와 같은 값)");
  const { scenarios } = JSON.parse(await fs.readFile(path.join("eval", "scenarios.json"), "utf8")) as { scenarios: Scenario[] };
  const list = scenarios.filter((s) => !only || only.has(s.id));
  console.log(`설정 ${configName} (${CONFIGS[configName].label}) · 시나리오 ${list.length}개 · 서버 ${BASE}`);

  const results = [];
  for (const s of list) {
    process.stdout.write(`${s.id} ${s.repo.split("/").slice(-1)[0]} `);
    try {
      const r = await runScenario(s);
      results.push(r);
      console.log(` ${r.success ? "✓" : "✗"} ${r.status} · ${(r.active_ms / 1000).toFixed(0)}초 · $${r.cost.toFixed(3)}${r.failure ? ` · ${r.failure}` : ""}`);
    } catch (e) {
      console.log(` ✗ 오류: ${(e as Error).message}`);
      results.push({ scenario: s.id, repo: s.repo, expect: s.expect, status: "error", success: false, failure: (e as Error).message });
    }
  }
  const out = path.join("eval", "results", `${configName}.json`);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify({ config: configName, label: CONFIGS[configName].label, settings: CONFIGS[configName].settings, ran_at: new Date().toISOString(), results }, null, 2));
  console.log(`\n저장: ${out}  →  npm run eval:report 로 표 갱신`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
