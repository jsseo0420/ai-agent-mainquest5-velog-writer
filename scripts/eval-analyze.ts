// 평가 실행의 세부 지표(실제 응답한 모델, 대체 모델 전환, 검토 실패, 코드 블록 수)를 배포 서버에서 모아 eval/results/analysis.json에 저장한다
// 사용: npx tsx scripts/eval-analyze.ts [base_url]
import { promises as fs } from "fs";
import path from "path";
/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = process.argv[2] ?? "https://ai-agent-mainquest5-velog-writer.vercel.app";
async function main() {
  const dir = path.join("eval", "results");
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json") && f !== "analysis.json");
  const out: any[] = [];
  for (const f of files) {
    const set = JSON.parse(await fs.readFile(path.join(dir, f), "utf8"));
    for (const r of set.results) {
      if (!r.run_id) continue;
      const d = await (await fetch(`${BASE}/api/runs/${r.run_id}`)).json();
      const llm = d.steps.filter((s: any) => s.kind === "llm" && s.status === "ok");
      const models: Record<string, number> = {};
      for (const s of llm) models[s.name] = (models[s.name] ?? 0) + 1;
      const body: string = d.run.context.draft?.body ?? "";
      out.push({
        config: set.config, scenario: r.scenario, run_id: r.run_id, status: r.status,
        topic: d.run.context.selectedTopic?.title ?? null,
        evidence: (d.run.context.selectedTopic?.evidence ?? []).map((e: any) => e.ref),
        llm_ok: llm.length,
        requested_model_share: llm.length ? llm.filter((s: any) => !s.input?.fallback).length / llm.length : null,
        models,
        busy_retries: d.steps.filter((s: any) => s.kind === "system" && /혼잡|분당 한도|건너뜀/.test(s.reason ?? "")).length,
        review_failed: d.steps.filter((s: any) => s.name === "review_failed").length,
        schema_errors: d.steps.filter((s: any) => s.kind === "tool" && s.status === "error" && JSON.stringify(s.output ?? "").includes("스키마")).length,
        rejected_evidence: d.steps.filter((s: any) => s.name === "submit_topics" && s.status === "error").length,
        code_blocks: (body.match(/```/g) ?? []).length / 2,
        chars: body.length,
      });
    }
  }
  await fs.writeFile(path.join(dir, "analysis.json"), JSON.stringify(out, null, 2));
  console.log(`분석 ${out.length}건 저장`);
}
main();
