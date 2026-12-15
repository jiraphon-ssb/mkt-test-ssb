// Keep this breakpoint in sync with compact.css.
export const compactLayout = "(max-width:1023px), (max-width:1180px) and (pointer:coarse)";

// Preserve the exact characters of names and numbers in the DOM and clipboard.
export function unitParts(text) {
  return text.split(/([0-9][0-9.,]* (?:วัน|เดือน|ปี|ชม\.|น\.|วิ|ราย|คน|ผล|ครั้ง|บาท|จุด|แชท|รายการ|ช่อง|โฆษณา|แบรนด์)(?=\s|$|[·),]))/g);
}
