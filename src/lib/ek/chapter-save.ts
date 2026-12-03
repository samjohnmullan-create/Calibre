/**
 * Keep chapter writes ordered even when an editor is unmounted and reopened.
 * A failed write must never poison subsequent saves. Keys are canonical chapter
 * IDs; callers capture an immutable snapshot before submitting a write.
 */
const tails = new Map<string, Promise<void>>();

export function serializeChapterWrite<T>(chapterId: string, write: () => Promise<T>): Promise<T> {
  const result = (tails.get(chapterId) ?? Promise.resolve()).then(write);
  const tail = result.then(() => undefined, () => undefined);
  tails.set(chapterId, tail);
  void tail.then(() => {
    if (tails.get(chapterId) === tail) tails.delete(chapterId);
  });
  return result;
}

/** Wait for already submitted local writes before loading a reopened chapter. */
export async function waitForChapterWrites(chapterId: string): Promise<void> {
  let tail: Promise<void> | undefined;
  while ((tail = tails.get(chapterId))) {
    await tail;
    if (tails.get(chapterId) === tail) return;
  }
}
