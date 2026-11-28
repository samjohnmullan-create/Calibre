/** Read every page below the Data API row cap; failures never become empty success. */
export async function readAllPages<T>(read: (offset: number, size: number) => Promise<T[]>, size = 500): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += size) {
    const page = await read(offset, size);
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

/** Enumerate before removing anything so offsets cannot skip files after deletion. */
export async function removeProjectFiles(
  root: string,
  list: (dir: string, offset: number, size: number) => Promise<{ name: string; id: string | null }[]>,
  remove: (paths: string[]) => Promise<void>,
) {
  const paths: string[] = [];
  async function walk(dir: string) {
    const items = await readAllPages((offset, size) => list(dir, offset, size), 100);
    for (const item of items) {
      const path = `${dir}/${item.name}`;
      if (item.id) paths.push(path);
      else await walk(path);
    }
  }
  await walk(root);
  for (let offset = 0; offset < paths.length; offset += 100) await remove(paths.slice(offset, offset + 100));
}