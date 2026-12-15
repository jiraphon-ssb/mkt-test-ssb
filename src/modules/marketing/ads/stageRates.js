import { share } from "../adsOverview.js";

// Rates compare the two counts in each period, never the changes of those counts.
// An unsupported stage is skipped. A missing observation stays in the path.
export function stageRate(from, to) {
  const mixed = from.allSegments;
  const valid = (n) => Number.isFinite(n) && n >= 0;
  // อัตราของวันที่จับคู่ได้ไม่ใช้ตัดสินคอขวดหรือเทียบกับช่วงเต็ม
  if (!mixed && from.key === "inquiries" && to.key === "qualified" && from.partial && !to.partial &&
      valid(from.value) && from.value > 0 && valid(to.value) &&
      valid(from.leadsOnInquiryDays) && from.leadsOnInquiryDays <= to.value) {
    const matched = { leads: from.leadsOnInquiryDays, inquiries: from.value };
    return {
      current: share(matched.leads, matched.inquiries), matched, previous: null, points: null,
      lowBase: matched.inquiries < 10, reason: null, comparisonIssue: "เฉพาะวันที่มีข้อมูล",
    };
  }
  const reason = mixed ? "คนทักรวมทุกกลุ่ม"
    : from.partial || to.partial ? "ข้อมูลไม่ครบช่วง"
    : from.value === 0 ? "ฐานเป็นศูนย์"
    : !valid(from.value) || !valid(to.value) || !valid(to.conv) ? "ข้อมูลไม่ครบ" : null;
  const previous = mixed || from.previousPartial || to.previousPartial || !valid(from.before) || !valid(to.before)
    ? null : share(to.before, from.before);
  const current = reason ? null : to.conv;
  const points = current == null || previous == null ? null : (current - previous) * 100;
  const lowBase = !reason && (from.value < 10 || (previous != null && from.before < 10));
  return { current, previous, points, lowBase, reason,
    comparisonIssue: reason ?? (previous != null ? null
      : from.before === 0 ? "ฐานเดิมเป็นศูนย์" : "เทียบไม่ได้") };
}
