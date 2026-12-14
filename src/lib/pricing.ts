// Gemini 모델 단가 (USD / 1M tokens, Standard 유료 등급). 출처: Gemini API 가격표 (2026-12 확인).
// 무료 등급으로 쓰면 실제 청구액은 0이지만, 비용 비교를 위해 유료 등급 기준 환산값을 기록한다.

interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

const PRICES: Record<string, Price> = {
  "gemini-3.8-flash": { input: 0.75, output: 3.75, cacheRead: 0.075 },
  "gemini-3.6-flash": { input: 0.75, output: 3.75, cacheRead: 0.075 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cacheRead: 0.03 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.025 },
  // gemini-3-flash-preview: 가격표 확인 전 → 기본값(3.8 Flash 단가)으로 환산
  "gemini-3.1-pro-preview": { input: 2, output: 12, cacheRead: 0.2 },
};

const DEFAULT_PRICE: Price = PRICES["gemini-3.8-flash"];

export interface UsageLike {
  input: number;
  cachedRead: number;
  output: number;
}

export function costOf(model: string, u: UsageLike): number {
  const p = PRICES[model] ?? DEFAULT_PRICE;
  return (u.input * p.input + u.cachedRead * p.cacheRead + u.output * p.output) / 1_000_000;
}

export const KNOWN_MODELS = Object.keys(PRICES);
