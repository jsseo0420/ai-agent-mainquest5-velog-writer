// API 응답 도우미
import { ActionError } from "@/agent/orchestrator";
import type { Run } from "./types";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

export function errorResponse(e: unknown) {
  if (e instanceof ActionError) return json({ error: e.message }, 409);
  console.error(e);
  return json({ error: (e as Error)?.message ?? "서버 오류" }, 500);
}

/** 화면에 보낼 실행 정보: 대화 원문(messages)은 크고 내부용이라 뺀다 */
export function publicRun(run: Run | Omit<Run, "messages"> | null) {
  if (!run) return null;
  const { messages, ...rest } = run as Run;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { savedWriterMessages, ...context } = rest.context ?? {};
  return { ...rest, context, message_count: Array.isArray(messages) ? messages.length : undefined };
}
