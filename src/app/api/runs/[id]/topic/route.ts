import { selectTopic } from "@/agent/orchestrator";
import { errorResponse, json, publicRun } from "@/lib/api";
import { getRun } from "@/lib/repo";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const run = await getRun(id);
    if (!run) return json({ error: "실행을 찾을 수 없습니다" }, 404);
    await selectTopic(run, await req.json());
    return json({ run: publicRun(await getRun(id)) });
  } catch (e) {
    return errorResponse(e);
  }
}
