import { errorResponse, json, publicRun } from "@/lib/api";
import { getPost, getRun, listSteps } from "@/lib/repo";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const run = await getRun(id);
    if (!run) return json({ error: "실행을 찾을 수 없습니다" }, 404);
    const [steps, post] = await Promise.all([listSteps(id), getPost(id)]);
    return json({ run: publicRun(run), steps, post });
  } catch (e) {
    return errorResponse(e);
  }
}
