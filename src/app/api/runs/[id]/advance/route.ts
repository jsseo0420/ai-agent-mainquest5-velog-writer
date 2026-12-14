import { advanceRun } from "@/agent/orchestrator";
import { errorResponse, json, publicRun } from "@/lib/api";

// 요청 1번은 LIMITS.requestBudgetMs 동안만 루프를 돌고 저장한 뒤 응답한다. 화면이 다시 호출해 이어서 진행한다.
export const maxDuration = 300;

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const run = await advanceRun(id);
    if (!run) return json({ error: "실행을 찾을 수 없습니다" }, 404);
    return json({ run: publicRun(run) });
  } catch (e) {
    return errorResponse(e);
  }
}
