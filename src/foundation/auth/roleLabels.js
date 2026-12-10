/* ชื่อตำแหน่งที่ผู้ใช้เห็น (แถวล่างของเมนู) — รหัส role → คำไทย
   รู้จักเฉพาะตำแหน่งทีมการตลาด · role ของระบบอื่นบนแพลตฟอร์ม (การเงิน ขาย) คงรหัสเดิม ไม่เดาคำแปล */
const ROLE_TH = {
  team_lead: "หัวหน้าทีม",
  content_owner: "ทีมคอนเทนต์",
  performance_marketer: "ทีมยิงแอด",
};

/** @param {string} role */
export const roleLabelOf = (role) => ROLE_TH[role] ?? role;
