// Supabase returns at most 1,000 rows per request. This reads a query page by page
// until everything is fetched, so long lists (a big collection) aren't cut off.
// `buildQuery` must apply a stable order (end with a unique column such as id),
// otherwise rows can be skipped or repeated between pages.
const PAGE = 1000;

export async function fetchAll<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<{ data: T[]; error: unknown }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await buildQuery(from, from + PAGE - 1);
    if (error) return { data: all, error };
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE) return { data: all, error: null };
  }
}
