/* ชื่อและโลโก้ของระบบ — ที่เดียว (อาร์ต 10 ธ.ค. 69: "ต่อไปนี้ระบบเราจะชื่อ SSB Marketing/ads optimize")
   เดิมชื่อ "จังหวะ — ระบบการตลาด SSB" และหน้าเข้าสู่ระบบใช้ตัว S บนสี่เหลี่ยม
   โลโก้: public/brand/ — ทำจากไฟล์โลโก้ SSB ต้นฉบับ (พื้นขาว) เป็นพื้นใส
   · ssb-logo-on-dark.png = S สองตัวสีขาว B ส้ม สำหรับธีมมืดของแอป (navy เดิมแทบมองไม่เห็นบนพื้นมืด)
   · ssb-logo.png = สีเดิม เก็บไว้ใช้บนพื้นสว่าง */
export const APP_NAME = "SSB Marketing";
export const APP_TAGLINE = "Ads Optimize";
export const APP_TITLE = `${APP_NAME} / ${APP_TAGLINE}`;

const LOGO_RATIO = 407 / 151;   // ขนาดไฟล์โลโก้ที่ตัดขอบแล้ว

/** โลโก้ SSB สำหรับพื้นมืด — สูงตาม height กว้างตามสัดส่วนจริง (จองที่ไว้ ไม่ให้หน้ากระโดดตอนภาพโหลด) */
export function SsbLogo({ height = 20, className }) {
  return <img src={`${import.meta.env.BASE_URL}brand/ssb-logo-on-dark.png`} alt="SSB" className={className}
    width={Math.round(height * LOGO_RATIO)} height={height} decoding="async" style={{ display: "block", flex: "none" }} />;
}

/** โลโก้ + ชื่อระบบสองบรรทัด — หน้าเข้าสู่ระบบ / หัวแผงเมนู */
export function AppIdentity({ logoHeight = 18, className = "" }) {
  return (
    <div className={`app-id ${className}`.trim()}>
      <SsbLogo height={logoHeight} />
      <span className="app-id-name"><b>{APP_NAME}</b><span>{APP_TAGLINE}</span></span>
    </div>
  );
}
