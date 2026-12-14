import { errorResponse, json, publicRun } from "@/lib/api";
import { listRuns, phaseStats, runCallCounts } from "@/lib/repo";

export async function GET() {
  try {
    const [phases, runs, counts] = await Promise.all([phaseStats(), listRuns(300), runCallCounts()]);
    const byRun = new Map(counts.map((c) => [c.run_id, c]));
    return json({
      phases,
      runs: runs.map((r) => ({ ...publicRun(r), calls: byRun.get(r.id) ?? { tools: 0, llm: 0, errors: 0 } })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
