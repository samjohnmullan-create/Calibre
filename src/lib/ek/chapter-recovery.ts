/** Browser-local safety copy only; the database remains canonical. */
export const CHAPTER_RECOVERY_LIMIT = 2_000_000;
export type RecoveryCopy<T> = { version: 1; id: string; savedAt: number; draft: T };
type RecoveryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function chapterRecoveryKey(userId: string, projectId: string, chapterId: string): string {
  return ["fi-chapter-recovery-v1", userId, projectId, chapterId].map(encodeURIComponent).join(":");
}

export function readRecovery<T>(storage: RecoveryStorage, key: string, isDraft: (value: unknown) => value is T): RecoveryCopy<T> | null {
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > CHAPTER_RECOVERY_LIMIT) return null;
    const copy = JSON.parse(raw) as Partial<RecoveryCopy<unknown>>;
    if (!copy || copy.version !== 1 || typeof copy.id !== "string" || !copy.id ||
        typeof copy.savedAt !== "number" || !Number.isFinite(copy.savedAt) || !isDraft(copy.draft)) return null;
    return copy as RecoveryCopy<T>;
  } catch { return null; }
}

export function writeRecovery<T>(storage: RecoveryStorage, key: string, copy: RecoveryCopy<T>): boolean {
  try {
    const raw = JSON.stringify(copy);
    if (raw.length > CHAPTER_RECOVERY_LIMIT) return false;
    storage.setItem(key, raw);
    return true;
  } catch { return false; }
}

/** Never erase a newer edit (or another tab's copy) when an older save finishes. */
export function clearRecovery(storage: RecoveryStorage, key: string, id: string): boolean {
  try {
    const raw = storage.getItem(key);
    if (!raw) return true;
    if (JSON.parse(raw)?.id !== id) return false;
    storage.removeItem(key);
    return true;
  } catch { return false; }
}
