import { decide, type Decision } from "@/agent/orchestrator";
import { errorResponse, json, publicRun } from "@/lib/api";
import { getRun } from "@/lib/repo";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const run = await getRun(id);
    if (!run) return json({ error: "실행을 찾을 수 없습니다" }, 404);
    const d = (await req.json()) as Decision;
    if (!["approve", "revise", "reject"].includes(d.action)) return json({ error: "action은 approve, revise, reject 중 하나" }, 400);
    await decide(run, d.action === "approve" ? { action: "approve", title: d.title, body: d.body } : d);
    return json({ run: publicRun(await getRun(id)) });
  } catch (e) {
    return errorResponse(e);
  }
}
