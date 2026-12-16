import { useState } from "react";
import { CampaignOutcomes } from "./CampaignOutcomes.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { cash, measure, num } from "./optimizeAnalysis.js";

function Breakdown({ r, w, report }) {
  const google = r.provider === "google";
  const data = new Map();
  const facts = google
    ? (report?.keywords?.rows ?? []).filter((k) => String(k.id) === r.id).map((k) => ({ ...k, results: k.conversions }))
    : r.rows.filter((f) => f.day >= w.start && f.ad);
  for (const f of facts) {
    const key = google ? f.name : f.ad;
    if (!data.has(key)) data.set(key, []);
    data.get(key).push(f);
  }
  const rows = [...data].map(([key, list]) => ({ key, name: google ? key : list[0].creative || key, ...measure(list) }))
    .sort((a, b) => b.spend - a.spend).slice(0, 5);
  return (
    <>
      <h3>{google ? "คำหลักที่ซื้อ" : "ชิ้นงานในแคมเปญ"} · เรียงตามค่าแอด</h3>
      {rows.length
        ? (
          <table>
            <thead>
              <tr>
                <th>{google ? "คำหลัก" : "โฆษณา"}</th>
                <th>ค่าแอด</th>
                <th>คลิก</th>
                <th>ผล</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.key}>
                  <td>{x.name}</td>
                  <td>{cash(x.spend, r.currency)}</td>
                  <td>{num(x.clicks)}</td>
                  <td>{num(x.results)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
        : (
          <p>
            {google
              ? report?.keywords?.error ? "ดึงรายงานคำหลักไม่สำเร็จ" : "ไม่พบคำหลักของแคมเปญในรายการที่ดึงได้"
              : "ไม่มีข้อมูลรายโฆษณา"}
          </p>
        )}
      {google && <p>จาก 100 รายการที่ใช้เงินสูงสุดของบัญชี · ตรวจคำค้นจริงก่อนตัดคำหลักออก</p>}
    </>
  );
}
const pathOf = (name) => {
  try {
    return decodeURI(new URL(name, "https://team-dee.com").pathname).replace(/\/$/, "") || "/";
  } catch {
    return null;
  }
};

export function Evidence({ r, w, report, loading }) {
  const google = r.provider === "google";
  const pattern = r.provider === "openai"
    ? /^(chatgpt(\.com)?|openai)\s*\//i
    : /^(facebook|fb|instagram|ig|meta|m\.facebook\.com|l\.facebook\.com|instagram\.com)\s*\//i;
  const sessions = google ? report?.byCampaign : report?.sources;
  const matched = sessions?.rows?.filter((s) => google ? s.name === r.id : pattern.test(s.name)) ?? [];
  const pages = (report?.pages?.rows ?? []).map((p) => ({ ...p, path: pathOf(p.name) }))
    .filter((p) => p.path && p.impressions > 0).sort((a, b) => b.impressions - a.impressions);
  return (
    <div className="ox-body">
      {google && r.liveOnly && report && <p className="cw-callout">เฉพาะรายงาน Google · ยังไม่มีข้อมูลซิงก์สำหรับตรวจเทียบ</p>}
      {google && (!report || !r.liveOnly && (r.sourceIssue || r.now.count !== w.days)) ? (
        <p className="cw-callout">งดเทียบคำหลักกับค่าแอด · {r.sourceIssue || "ข้อมูลรายวันยังไม่ครบทั้งช่วง"}<br/>
          {r.liveOnly ? "มีเฉพาะรายงาน Google" : `ยอดซิงก์ครอบคลุม ${r.now.count}/${w.days} วัน`} · เลือกช่วงที่ตรงกันก่อนตรวจคำหลัก
        </p>
      ) : <Breakdown r={r} w={w} report={report} />}
      {r.brandId === "b_td" && (loading ? <p role="status">กำลังตรวจข้อมูลเว็บ…</p> : report
        ? (
          <>
            <h3>GA4 · {google ? "จับคู่ด้วยรหัสแคมเปญ" : "แหล่งที่มาใน 10 อันดับแรกของเว็บ"}</h3>
            {matched.length
              ? matched.map((s) => (
                <p key={s.name}>
                  <strong>{google ? r.name : s.name}</strong> · {num(s.sessions)} เซสชัน · {num(s.keyEvents)} Key events
                </p>
              ))
              : (
                <p>
                  {sessions?.error
                    ? "ดึง GA4 ไม่สำเร็จ"
                    : google
                    ? "ไม่พบรหัสแคมเปญที่ตรงกันใน GA4 ตรวจการลิงก์บัญชีและแท็ก"
                    : "ไม่มีแหล่งที่ตรงกันในรายการนี้ ตรวจ UTM และการติดแท็ก"}
                </p>
              )}
            <p>
              {!google && "อาจรวมการเข้าชมธรรมชาติและแคมเปญอื่น "}GA4 นับตามการตั้งค่าเว็บ จึงเทียบกับผลโฆษณาโดยตรงไม่ได้
            </p>
            <h3>โอกาสบนเว็บ TEAMDEE · ทุกช่องทาง</h3>
            {pages.length
              ? (
                <table>
                  <thead>
                    <tr>
                      <th>หน้าเว็บ</th>
                      <th>
                        แสดงใน<br />Google
                      </th>
                      <th>
                        คลิก<br />ธรรมชาติ
                      </th>
                      <th>
                        GA4<br />เซสชัน
                      </th>
                      <th>
                        Key<br />events
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pages.slice(0, 5).map((p) => {
                      const ga = report.landing?.rows?.find((g) =>
                        g.name?.startsWith("/") && pathOf(g.name) === p.path
                      );
                      return (
                        <tr key={p.name}>
                          <td>{p.path}</td>
                          <td>{num(p.impressions)}</td>
                          <td>{num(p.clicks)}</td>
                          <td>{num(ga?.sessions)}</td>
                          <td>{num(ga?.keyEvents)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
              : <p>{report.pages?.error ? "ดึง Search Console ไม่สำเร็จ" : "ยังไม่มีข้อมูล Search Console"}</p>}
            <p>
              10 อันดับตามคลิกของ Search Console (ข้อมูลสิ้นสุดแล้ว อาจล่าช้า) เทียบ 10 หน้าแรกของ GA4 ทุกแหล่ง{" "}
              {report.landing?.error ? "ดึงหน้าแรก GA4 ไม่สำเร็จ" : "ช่องว่างคือจับคู่ไม่ได้"} · ใช้เลือกหน้าที่ควรตรวจ CTA เท่านั้น
            </p>
            <Link to="/mkt/web/google">
              ดูรายงาน Google <ArrowUpRight size={14} />
            </Link>
          </>
        )
        : <p>ไม่มีข้อมูลเว็บที่ยืนยันได้สำหรับบัญชีนี้</p>)}
    </div>
  );
}

export function Economics({ r, w, sales, failed, rows, team }) {
  const [value, setValue] = useState(""), [rate, setRate] = useState(""), [peer, setPeer] = useState("");
  const choices = rows.filter((x) =>
    x.key !== r.key && x.account === r.account && x.provider === r.provider &&
    x.brandId === r.brandId && x.event === r.event && x.currency === r.currency && x.complete && x.now.cost > 0
  );
  const other = choices.find((x) => x.key === peer) ?? choices[0];
  const actual = (sales ?? []).filter((s) =>
    s.brand_id === r.brandId && ["crm","tmk"].includes(s.source) && s.fact_date >= w.start && s.fact_date <= w.end
  );
  const haveRevenue = actual.length > 0 && new Set(actual.map(s => s.fact_date)).size === actual.length &&
    actual.every((s) => s.gross_revenue != null && Number.isFinite(+s.gross_revenue));
  const split = !failed && haveRevenue && actual.every(s => s.orders_split_known === true &&
    [s.orders, s.orders_new, s.revenue_new].every(v => v != null && Number.isFinite(+v)) &&
    +s.orders_new <= +s.orders && +s.revenue_new <= +s.gross_revenue);
  const total = name => actual.reduce((sum, s) => sum + Number(s[name]), 0);
  const valid = +value > 0 && Number.isFinite(+value) && +rate >= 0 && +rate <= 100 && rate !== "";
  const target = valid ? +value * +rate / 100 : null;
  const cost = r.complete ? r.now.cost : null;
  return (
    <div className="ox-body">
      <CampaignOutcomes {...{ r, w, team }} />
      <h3>ยอดขายทั้งแบรนด์ · {r.brand}</h3>
      <p>
        {failed
          ? "โหลดยอดขายไม่สำเร็จ"
          : haveRevenue
          ? `${cash(actual.reduce((n, s) => n + Number(s.gross_revenue), 0))} จาก ${
            new Set(actual.map((s) => s.fact_date)).size
          }/${w.days} วัน`
          : "ยังไม่มียอดขายที่ยืนยันได้ในช่วงนี้"} · แยกจากผลแคมเปญ
      </p>
      {split && <p>ใหม่ {num(total("orders_new"))} ออเดอร์ {cash(total("revenue_new"))}
        {" · "}เก่า {num(total("orders") - total("orders_new"))} ออเดอร์ {cash(total("gross_revenue") - total("revenue_new"))}</p>}
      {haveRevenue && !failed && !split && <p>ยังแยกลูกค้าใหม่และเก่าไม่ได้ครบ</p>}
      {other && cost > 0 && (
        <>
          <h3>เทียบผลชนิดเดียวกันในบัญชี</h3>
          <Dropdown
            className="cw-campaign-pick"
            ariaLabel="แคมเปญที่ใช้เทียบ"
            value={other.key}
            onChange={setPeer}
            options={choices.map((x) => [x.key, x.name + " · " + cash(x.now.cost, r.currency) + "/ผล"])}
          />
          <p>
            เพื่อให้ได้กำไรขั้นต้นต่อค่าแอดเท่ากัน แคมเปญนี้ต้องได้กำไรขั้นต้นต่อผล <strong>{num(cost / other.now.cost)} เท่า</strong>{" "}
            ของอีกแคมเปญ ลองตรวจมูลค่างานและอัตราปิดกับทีมขาย
          </p>
        </>
      )}
      <h3>ลองหาจุดคุ้มค่าแอด</h3>
      <p>ใช้ผลชนิดเดียวกัน หักต้นทุนผันแปรก่อนค่าแอด</p>
      <div className="ox-inputs">
        <label>
          กำไรต่อออเดอร์ ({r.currency})<input
            type="number"
            min="0"
            placeholder="ระบุจำนวน"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <label>
          ปิดได้กี่งานต่อ 100 ผล<input
            type="number"
            min="0"
            max="100"
            placeholder="0 – 100"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
          />
        </label>
      </div>
      {rate !== "" && value !== "" && !valid && <p role="alert">กรอกกำไรที่มากกว่า 0 และจำนวนงานระหว่าง 0 ถึง 100</p>}
      <p className="cw-callout" aria-live="polite">
        เพดานต้นทุนต่อผลตามสมมติฐาน <strong>{cash(target, r.currency)}</strong>
        <br />
        {cost != null
          ? (
            <>
              ต้นทุนที่วัดได้ {cash(cost, r.currency)}
              {+value > 0 && <>· ต้องปิดให้ได้อย่างน้อย {num(Math.ceil(cost / +value * 10000) / 100)} งานต่อ 100 ผล</>}
            </>
          )
          : "ยังไม่มีต้นทุนต่อผลที่ใช้เทียบได้"}
      </p>
    </div>
  );
}
