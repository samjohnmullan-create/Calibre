import type { SparkMode } from "./spark-modes";
import { sceneLengths } from "./story";
// Safest sold coin value, after card fees and the largest pack bonus; top-up credits, not subscription credits.
export const WRITING_ECONOMICS = { dollarsPerCoin: (25 * .971 - .3) / 935, dollarsPerCredit: .3, margin: 1.3, hostingCredits: .05 } as const;
export const WRITING_RATES = { lite: { input: .000003, output: .000015, reasoning: 0 }, thinking: { input: .00004, output: .0002, reasoning: 4096 } } as const;
export const coinsForCredits = (credits: number) => Math.ceil((credits * WRITING_ECONOMICS.margin + WRITING_ECONOMICS.hostingCredits) * WRITING_ECONOMICS.dollarsPerCredit / WRITING_ECONOMICS.dollarsPerCoin);
export const sceneTokenBudget = (words: number, mode: SparkMode) => Math.ceil(words * 3) + WRITING_RATES[mode].reasoning;
export function writingQuote(words: number, mode: SparkMode) {
  const lengths = sceneLengths(words), rate = WRITING_RATES[mode];
  // One token per UTF-8 byte is a conservative input ceiling. The server enforces 24KB per scene.
  const maxCredits = lengths.reduce((n, w) => n + 24000 * rate.input + sceneTokenBudget(w, mode) * rate.output, 0);
  const expectedCredits = lengths.length * 6000 * rate.input + words * 2 * rate.output;
  return { estimate: coinsForCredits(expectedCredits), maximum: coinsForCredits(maxCredits), words, mode };
}
export function writingSettlement(input: { inputTokens: number; outputTokens: number; mode: SparkMode; maximum: number; failed?: boolean; words: number }) {
  if (input.failed || input.words <= 0) return 0;
  const rate = WRITING_RATES[input.mode];
  return Math.min(input.maximum, coinsForCredits(input.inputTokens * rate.input + input.outputTokens * rate.output));
}