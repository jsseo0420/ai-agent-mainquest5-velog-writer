import { DEFAULT_SETTINGS, LIMITS, type RunSettings } from "@/lib/config";
import { errorResponse, json, publicRun } from "@/lib/api";
import { parseRepoUrl } from "@/lib/github";
import { countRunsToday, createRun, listRuns } from "@/lib/repo";

export async function GET() {
  try {
    return json({ runs: (await listRuns(100)).map(publicRun) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { repoUrl?: string; topicHint?: string; settings?: Partial<RunSettings>; evalTag?: string };
    const parsed = parseRepoUrl(body.repoUrl ?? "");
    if (!parsed) return json({ error: "GitHub 저장소 URL 형식이 아닙니다. 예: https://github.com/owner/repo" }, 400);
    // 평가 실행(evalTag)은 EVAL_SECRET이 맞을 때만 허용하고 하루 한도에서 뺀다
    const isEval = !!body.evalTag && !!process.env.EVAL_SECRET && req.headers.get("x-eval-secret") === process.env.EVAL_SECRET;
    if (!isEval && (await countRunsToday()) >= LIMITS.dailyRuns) {
      return json({ error: `오늘 실행 한도(${LIMITS.dailyRuns}회)를 모두 썼습니다. 내일 다시 시도하세요.` }, 429);
    }
    const settings: RunSettings = { ...DEFAULT_SETTINGS, ...(isEval ? body.settings : {}) };
    const run = await createRun({
      repoUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
      owner: parsed.owner,
      repo: parsed.repo,
      topicHint: body.topicHint?.slice(0, 300),
      settings,
      evalTag: isEval ? body.evalTag : null,
    });
    return json({ run: publicRun(run) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
