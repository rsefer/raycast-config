type Page<T> = { items: T[]; total?: number; limit?: number; next?: string | null };

/**
 * Loads every page of an offset-paginated Spotify list. The first page reveals the total, so the
 * remaining pages are requested together instead of one after another following `next`.
 */
export async function fetchAllPages<T>(
  fetchPage: (offset: number) => Promise<Page<T>>,
  pageSize: number,
): Promise<{ items: T[]; total: number }> {
  const first = await fetchPage(0);
  const items = [...first.items];
  const step = first.limit ?? pageSize;
  const total = first.total ?? 0;

  if (first.total === undefined) {
    // No total to plan pages from: walk the list one page at a time until it says it's done.
    let page = first;
    for (let offset = step; page.next; offset += step) {
      page = await fetchPage(offset);
      items.push(...page.items);
    }
    return { items, total: items.length };
  }

  const offsets: number[] = [];
  for (let offset = step; offset < total; offset += step) {
    offsets.push(offset);
  }
  const pages = await Promise.all(offsets.map((offset) => fetchPage(offset)));
  for (const page of pages) {
    items.push(...page.items);
  }

  return { items, total };
}
