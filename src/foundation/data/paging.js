// Each query must use a stable, unique order for offset-based pagination.
export function pageOffsets(total, pageSize) {
  if (!Number.isFinite(total) || total <= pageSize) return [];
  const out = [];
  for (let offset = pageSize; offset < total; offset += pageSize) out.push(offset);
  return out;
}

// Limit concurrent requests and keep page order even if responses arrive out
// of order. Missing counts require walking to the last page, not truncation.
export async function allPages(query, { page = 1000, cap = Infinity, prefetch = true, concurrency = 6 } = {}) {
  if (!(Number.isInteger(page) && page > 0 && Number.isInteger(concurrency) && concurrency > 0)) {
    throw new RangeError("INVALID_PAGE_SIZE");
  }
  if (cap <= 0) return [];
  const limit = Math.ceil(cap / page) * page;
  const read = async (offset) => {
    const result = await query(offset, offset === 0 ? { count: "exact" } : {});
    if (result.error) throw result.error;
    if (!Array.isArray(result.data)) throw new Error("INVALID_PAGE");
    return result;
  };
  const firstTwo = prefetch && concurrency > 1 && limit > page;
  const [first, second] = await Promise.all([read(0), firstTwo ? read(page) : null]);
  const rows = [...first.data, ...(second?.data ?? [])];
  let offset = second ? 2 * page : page;
  if (!Number.isFinite(first.count)) {
    let length = (second ?? first).data.length;
    while (length === page && offset < limit) {
      const { data } = await read(offset);
      rows.push(...data);
      length = data.length;
      offset += page;
    }
    return rows;
  }
  const total = Math.min(first.count, limit);
  // Do not present a partial response as a complete report.
  if (rows.length !== Math.min(total, offset)) throw new Error("INCOMPLETE_PAGE");
  while (offset < total) {
    const batch = [];
    for (let n = 0; n < concurrency && offset < total; n++, offset += page) batch.push(read(offset));
    for (const { data } of await Promise.all(batch)) {
      if (data.length !== Math.min(page, total - rows.length)) throw new Error("INCOMPLETE_PAGE");
      rows.push(...data);
    }
  }
  return rows;
}

export function reportPages(buildQuery) {
  return allPages((offset, opts) => buildQuery(opts).range(offset, offset + 999), { prefetch: false });
}
