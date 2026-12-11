import { shiftDay } from "../adsScope.js";

// Examples use the demo brand only. Keep them separate from facts and account totals.
export function exampleSettings(today) {
  const connections = [
    { id: "sample-openai", brand_id: "b_jk", provider: "openai", currency: "USD" },
    { id: "sample-pmax", brand_id: "b_jk", provider: "google", currency: "THB" },
  ];
  const rows = [];
  const add = (index, campaign, group, ad, name, settings, prior) => {
    const base = {
      connection_id: connections[index].id,
      level: ad ? "ad" : group ? "adset" : "campaign",
      campaign_id: campaign,
      ad_group_id: group || "",
      object_id: ad || group || campaign,
      object_name: name,
      example: true,
    };
    const current = { status: "ACTIVE", ...settings };
    rows.push({ ...base, settings: current, observed_at: shiftDay(today, -5) + "T03:00:00Z" });
    if (prior) rows.push({ ...base, settings: { ...current, ...prior }, observed_at: shiftDay(today, -12) + "T03:00:00Z" });
  };
  add(0, "C3103", null, null, "ปรึกษาแต่งคอนโดในไทย", {
    campaign_type: "Conversions",
    objective: "นัดหมาย",
    event: "กด LINE",
    daily_budget: 40,
    bid_strategy: "เพิ่มจำนวน Conversion สูงสุด",
    timezone: "Asia/Bangkok",
  }, { daily_budget: 35 });
  add(0, "C3103", "G31", null, "เจ้าของคอนโดในไทย", {
    context: "วางแผนรีโนเวตคอนโดจากต่างประเทศ",
    hints: ["เตรียมห้องก่อนกลับกรุงเทพฯ", "คุยกับทีมออกแบบทางไกล"],
    location: "สหรัฐอเมริกา",
    languages: "อังกฤษ",
  });
  add(0, "C3103", "G31", "A31", "Design from abroad", {
    headline: "Plan your condo in Bangkok",
    text: "Work remotely with a local interior team. Share your floor plan to start.",
    cta: "Remote planning",
    identity: "JK Design",
    format: "ภาพและข้อความ",
  });
  add(0, "C3103", "G32", null, "เตรียมปล่อยเช่า", {
    context: "หาไอเดียแต่งห้องเพื่อปล่อยเช่าระยะยาว",
    hints: ["เลือกเฟอร์นิเจอร์ที่ดูแลง่าย"],
    location: "สหรัฐอเมริกา",
    languages: "อังกฤษ",
  });
  add(0, "C3103", "G32", "A32", "Rental-ready interiors", {
    headline: "Furnish your Bangkok rental",
    text: "Find practical finishes and plan a durable interior with our local team.",
    cta: "Request a quote",
    identity: "JK Design",
    format: "ภาพและข้อความ",
  });
  add(1, "P2105", null, null, "นัดชมงานออกแบบ", {
    campaign_type: "Performance Max",
    objective: "ลูกค้าเป้าหมาย",
    event: "นัดหมาย",
    daily_budget: 970,
    bid_strategy: "เพิ่มจำนวน Conversion สูงสุด",
  }, { daily_budget: 1200 });
  add(1, "P2105", "P21", null, "บ้านเดี่ยว", { themes: ["แต่งบ้าน", "ออกแบบภายใน"], audience: "สนใจงานออกแบบบ้าน" });
  add(1, "P2105", "P21", "AS1", "ภาพบ้านโทนอุ่น", { format: "ภาพแนวนอน", asset_type: "ภาพการตลาด" });
  add(1, "P2105", "P21", "AS2", "หัวข้อหลัก", { format: "ข้อความ", asset_type: "พาดหัว", text: "ชมผลงานบ้านเดี่ยว" });
  return { connections, rows };
}
