// Supabase caps rows per request, so keep asking until the reported count is reached.
type Page = { data: unknown[] | null; error: Error | null; count: number | null }

export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + 999)
    if (error) throw error
    rows.push(...(data as T[]))
    if (!data?.length || rows.length >= (count ?? 0)) return rows
  }
}
