// 모델별 응답 시간 측정: npx tsx --env-file=.env.local scripts/latency.mts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const models = process.argv.slice(2).length ? process.argv.slice(2) : ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const tool = { name: "github_list_commits", description: "커밋 목록을 가져온다", parametersJsonSchema: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] } };
for (const model of models) {
  for (const level of [ThinkingLevel.LOW]) {
    const t0 = Date.now();
    try {
      const r = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: "저장소의 트러블슈팅 흔적을 찾으려 한다. 첫 도구를 호출해." }] }],
        config: { tools: [{ functionDeclarations: [tool] }], thinkingConfig: { includeThoughts: true, thinkingLevel: level }, httpOptions: { timeout: 60000 } },
      });
      console.log(model, level, `${((Date.now() - t0) / 1000).toFixed(1)}s`, r.functionCalls?.[0]?.name ?? "(no call)", r.usageMetadata?.thoughtsTokenCount ?? 0);
    } catch (e) {
      console.log(model, level, `${((Date.now() - t0) / 1000).toFixed(1)}s`, "ERR", (e as { status?: number }).status ?? (e as Error).name);
    }
  }
}
