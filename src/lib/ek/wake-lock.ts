/** Keeps a phone screen awake while long Spark work runs; silently skipped where unsupported. */
export async function withWakeLock<T>(work: () => Promise<T>): Promise<T> {
  let lock: { release(): Promise<void> } | undefined;
  const nav = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } });
  const acquire = async () => { try { lock = await nav?.wakeLock?.request("screen"); } catch { /* denied or unsupported */ } };
  const onVisible = () => { if (document.visibilityState === "visible") void acquire(); };
  await acquire();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  try { return await work(); }
  finally {
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    await lock?.release().catch(() => undefined);
  }
}
