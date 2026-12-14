// 키로 쓸 수 있는 Gemini 모델 확인: npx tsx --env-file=.env.local scripts/check-models.ts
import { GoogleGenAI } from "@google/genai";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const want = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite"];
const pager = await ai.models.list();
const names: string[] = [];
for await (const m of pager) names.push((m.name ?? "").replace("models/", ""));
for (const w of want) console.log(w, names.includes(w) ? "있음" : "없음");
console.log("flash 계열:", names.filter((n) => /flash/.test(n) && !/tts|image|live|audio|transcribe/.test(n)).join(", "));
