// Reconcile the exact spend shown on screen with the full campaign day from SSB.
// A filtered set of ads or a stale day cannot support campaign contribution.
export function campaignDays(result, rows) {
  const spend = new Map();
  for (const f of rows) {
    const amount = Number.isFinite(f.spend) && !f.provisional && !f.syncHeld && !f.sourceIssue ? f.spend : NaN;
    spend.set(f.day, (spend.get(f.day) ?? 0) + amount);
  }
  return result.map(d => ({ ...d, matched:Number.isFinite(d.spend) &&
    Math.round(d.spend * 100) === Math.round(spend.get(d.day) * 100) }));
}

export function confirmedOutcomes(days) {
  const confirmed = days.filter(d => d.valid && d.matched && d.record);
  if (!confirmed.length) return null;
  const amount = name => confirmed.reduce((n,d) => n + Math.round(d.record[name] * 100),0) / 100;
  const spend = Math.round(confirmed.reduce((n,d) => n + d.spend,0) * 100) / 100;
  const gross = amount("gross"), net = Math.round((gross - amount("refunds")) * 100) / 100;
  const separate = confirmed.every(d => d.split && d.record.new_orders != null && d.record.new_gross != null);
  return { days:confirmed.length, spend, orders:amount("orders"), gross, net,
    newOrders:separate ? amount("new_orders") : null, newGross:separate ? amount("new_gross") : null,
    qualified:confirmed.every(d => d.quality && d.record.qualified != null) ? amount("qualified") : null,
    contribution:Math.round((net - amount("costs") - spend) * 100) / 100,
    roas:spend > 0 ? net / spend : null };
}

export function outcomeFields(day) {
  return [
    ["orders","ออเดอร์",true], ["gross","ยอดขายก่อนคืนเงิน (บาท)"],
    ...(day.split ? [["new_orders","ออเดอร์ลูกค้าใหม่",true],["new_gross","ยอดลูกค้าใหม่ (บาท)"]] : []),
    ["refunds","คืนเงิน (บาท)"],["costs","ต้นทุนผันแปร ไม่รวมแอด (บาท)"],
    ...(day.quality ? [["qualified","Lead ที่ผ่านเกณฑ์",true]] : []),
  ];
}

export function outcomeInput(day, draft) {
  if (!day.matched || !day.source || !/^[A-Za-z0-9][A-Za-z0-9_./-]{2,63}$/.test(draft.reference?.trim() || "")) return null;
  const input = { day:day.day, version:day.record?.version ?? null, action:"confirm", reference:draft.reference.trim() };
  for (const [name,,whole] of outcomeFields(day)) {
    const raw = draft[name];
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(String(raw)) || (whole && (!Number.isInteger(+raw) || +raw > 2147483647))) return null;
    input[name] = +raw;
  }
  if ((!input.orders && input.gross) || input.refunds > input.gross || input.new_orders > input.orders ||
    input.new_gross > input.gross || (!input.new_orders && input.new_gross) ||
    (input.new_orders === input.orders && input.new_gross !== input.gross)) return null;
  return input;
}
