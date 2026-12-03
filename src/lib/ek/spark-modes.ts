/** Spark Lite / Thinking: same prompts, different model, reasoning depth and coin price. Server and buttons share this table. */
export type SparkMode = "lite" | "thinking";
export const SPARK_MODES: readonly SparkMode[] = ["lite", "thinking"];
export const isSparkMode = (v: unknown): v is SparkMode => v === "lite" || v === "thinking";

/** What a Spark button asks for; resolves to a priced coin_prices action per mode. */
export type SparkBase = "quick" | "assist" | "text" | "write" | "import" | "token" | "image" | "cover" | "map" | "map_hd" | "music_pro";
export const SPARK_ACTIONS = {
  music_pro: { lite: "music_pro", thinking: "music_pro" },
  quick: { lite: "quick", thinking: "quick_thinking" },
  assist: { lite: "assist", thinking: "assist_thinking" },
  text: { lite: "text", thinking: "text_thinking" },
  write: { lite: "write", thinking: "text_thinking" },
  import: { lite: "write", thinking: "text" },
  token: { lite: "token", thinking: "token_thinking" },
  image: { lite: "image_lite", thinking: "image" },
  cover: { lite: "image", thinking: "image" },
  map: { lite: "map_lite", thinking: "map" },
  map_hd: { lite: "map_hd_lite", thinking: "map_hd" },
} as const satisfies Record<SparkBase, Record<SparkMode, string>>;
export type CoinAction = (typeof SPARK_ACTIONS)[SparkBase][SparkMode];
export const ALL_COIN_ACTIONS = [...new Set(Object.values(SPARK_ACTIONS).flatMap((a) => [a.lite, a.thinking]))] as CoinAction[];
export const resolveAction = (base: SparkBase, mode: SparkMode): CoinAction => SPARK_ACTIONS[base][mode];

/** Text model per task. Lite keeps the cheaper capable model; Thinking uses the strongest for that job. */
const FLASH = "google/gemini-3.8-flash", ASTRA = "openai/gpt-6-astra", SOL = "openai/gpt-6.1-sol", LUNA = "openai/gpt-6-luna";
export type SparkTask = "tags" | "continents" | "fill" | "vision" | "write" | "import" | "outline" | "beats" | "draft";
export const TASK_MODELS: Record<SparkTask, Record<SparkMode, string>> = {
  tags: { lite: LUNA, thinking: SOL },
  continents: { lite: FLASH, thinking: SOL },
  fill: { lite: FLASH, thinking: ASTRA },
  vision: { lite: FLASH, thinking: ASTRA },
  write: { lite: FLASH, thinking: ASTRA },
  import: { lite: FLASH, thinking: SOL },
  outline: { lite: FLASH, thinking: ASTRA },
  beats: { lite: LUNA, thinking: ASTRA },
  draft: { lite: FLASH, thinking: ASTRA },
};
export const modelFor = (task: SparkTask, mode: SparkMode) => TASK_MODELS[task][mode];
export const effortFor = (mode: SparkMode): "low" | "medium" => (mode === "thinking" ? "medium" : "low");
/** Image quality: Lite renders at medium, Thinking at today's high quality. */
export const imageQuality = (mode: SparkMode): "medium" | "high" => (mode === "thinking" ? "high" : "medium");
export const SPARK_MODE_LABEL: Record<SparkMode, string> = { lite: "Lite", thinking: "Thinking" };
