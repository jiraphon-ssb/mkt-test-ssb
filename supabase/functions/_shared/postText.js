// PostgreSQL length() counts Unicode code points. Slicing UTF-16 can leave
// half an emoji and invalidate a whole jsonb batch, including other posts.
export function postText(value, limit) {
  const text = String(value ?? "").replaceAll("\u0000", "").trim();
  return Array.from(text).slice(0, limit).join("").replace(/[\uD800-\uDFFF]/gu, "\uFFFD");
}
