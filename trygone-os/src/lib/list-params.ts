// Lists keep their filters and page number in the URL. These read them back on
// the server; anything unexpected in a URL falls back to "no filter".

export type Query = Record<string, string | string[] | undefined>;

export const PAGE_SIZE = 20;
/** Card grids: divides evenly into two or three columns. */
export const CARD_PAGE_SIZE = 12;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export const textParam = (query: Query, name: string) => (one(query[name]) ?? "").trim().slice(0, 100);

export function pageParam(query: Query, name = "page") {
  const page = Math.floor(Number(one(query[name])));
  return page >= 1 && page <= 100_000 ? page : 1;
}

/** The value, only if it is one of the allowed ones. */
export function choiceParam<T extends string>(query: Query, name: string, allowed: readonly T[]): T | undefined {
  const value = one(query[name]);
  return allowed.find((a) => a === value);
}

export function idParam(query: Query, name: string) {
  const value = one(query[name]);
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : undefined;
}

/** Does any of these contain the search text? An empty search matches. */
export function matches(search: string, ...fields: (string | number | null | undefined)[]) {
  const wanted = search.toLowerCase();
  return !wanted || fields.some((f) => String(f ?? "").toLowerCase().includes(wanted));
}

/**
 * Search text made safe to put inside a PostgREST filter: characters that mean
 * something there, or to LIKE, are replaced.
 */
export const likeTerm = (search: string) => search.replace(/[%_,()\\"*:]/g, " ").trim();

export type Paged<T> = { rows: T[]; total: number; page: number; pageSize: number };

const lastPage = (total: number, pageSize: number) => Math.max(1, Math.ceil(total / pageSize));

/** One page of a list that is already in memory. A page past the end shows the last one. */
export function paginate<T>(items: T[], page: number, pageSize = PAGE_SIZE): Paged<T> {
  const current = Math.min(page, lastPage(items.length, pageSize));
  return {
    rows: items.slice((current - 1) * pageSize, current * pageSize),
    total: items.length,
    page: current,
    pageSize,
  };
}

type RangeResult<T> = { data: T[] | null; count: number | null; error: { message: string; code?: string } | null };

/**
 * One page from the database. `run` must build a fresh query with
 * `{ count: "exact" }` and apply `.range(from, to)`.
 */
export async function fetchPage<T>(
  run: (from: number, to: number) => PromiseLike<RangeResult<T>>,
  page: number,
  pageSize = PAGE_SIZE,
): Promise<Paged<T>> {
  const at = (p: number) => run((p - 1) * pageSize, p * pageSize - 1);
  let current = page;
  let result = await at(current);
  // A page past the end (an old link, or the last row was removed): show the last one.
  if (current > 1 && (result.error?.code === "PGRST103" || (!result.error && !result.data?.length))) {
    current = 1;
    result = await at(current);
    const last = lastPage(result.count ?? 0, pageSize);
    if (!result.error && last > 1) {
      current = last;
      result = await at(current);
    }
  }
  if (result.error) throw new Error(result.error.message);
  return { rows: result.data ?? [], total: result.count ?? 0, page: current, pageSize };
}
