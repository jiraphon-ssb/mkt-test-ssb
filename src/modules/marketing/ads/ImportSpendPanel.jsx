/* นำเข้าค่าแอดจากไฟล์ (ChatGPT ads — OpenAI ยังไม่เปิด API ให้ดึงยอด)
   spec: docs/superpowers/specs/2026-10-08-ads-multi-provider-import-design.md

   กติกาแกนกลางของหน้านี้: **เลือกไฟล์แล้วยังไม่เขียน** — ขึ้นสรุปให้ตรวจก่อนเสมอ
   เพราะไฟล์ผิดบัญชี/ผิดช่วงวัน เขียนทับไปแล้วรู้ตัวทีหลังคือหายนะ */
import { useId, useState } from "react";
import { FileText, TriangleAlert, Upload } from "lucide-react";
import { PlatformIcon } from "./PlatformIcon.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { parseSpendCsv } from "./importCsv.js";
import { buildImportPayload, fileHashOf, importPreview } from "./importModel.js";
import { adsErrorText } from "./adsSyncMessages.js";
import { dayTh, money } from "./billFormat.js";

const PROVIDER_LABEL = { openai: "ChatGPT Ads", google: "Google Ads" };
const ACCOUNT_CARDS_MAX = 4;   // บัญชีเกินนี้กลับไปใช้ dropdown — การ์ดเยอะเกินกินพื้นที่
const HISTORY_MAX = 4;
const rangeTh = (from, to) => (!from ? "—" : from === to ? dayTh(from) : `${dayTh(from)} – ${dayTh(to)}`);
/** ชื่อบัญชีที่ตั้งเหมือนชื่อแบรนด์ (เช่น TEAMDEE) ไม่ต้องขึ้นซ้ำสองครั้ง */
const accountName = (item) => [...new Set([item.brand_name, item.account_name].filter(Boolean))].join(" · ");
const byNewest = (a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));

export function ImportSpendPanel({ connections = [], batches = [], importFn, loadExisting, onImported }) {
  const runImport = importFn ?? apiClient.ads.importFacts;
  const fetchExisting = loadExisting ?? (async () => []);
  const [connectionId, setConnectionId] = useState(connections[0]?.id ?? "");
  const [staged, setStaged] = useState(null);   // { fileName, hash, rows, parse, preview, seenBefore }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [over, setOver] = useState(false);   // กำลังลากไฟล์อยู่เหนือช่อง
  const uid = useId();

  const connection = connections.find((item) => item.id === connectionId) ?? connections[0] ?? null;
  const batchesOf = (id) => batches.filter((batch) => batch.connection_id === id).sort(byNewest);

  if (connections.length === 0) {
    return <section className="imp" aria-label="นำเข้าค่าแอดจากไฟล์">
      <p className="imp-empty">ยังไม่มีบัญชีที่ป้อนข้อมูลด้วยไฟล์ — เพิ่มบัญชีก่อน แล้วค่อยอัปไฟล์จาก Ads Manager</p>
    </section>;
  }

  /* อ่านไฟล์ → ขึ้นสรุปให้ตรวจ (ทั้งกดเลือกและลากมาวางใช้ทางเดียวกัน) */
  const readFile = async (file) => {
    if (!file || !connection || busy) return;
    setError(null); setDone(null); setBusy(true);
    try {
      const text = await file.text();
      const parse = parseSpendCsv(text, connection.provider);
      /* สกุลเงินในไฟล์ไม่ตรงกับบัญชี = ปฏิเสธทั้งไฟล์ ไม่แปลงค่าเงินเอง (ไฟล์ที่ไม่บอกสกุลเงิน เช่นของ ChatGPT ตรวจไม่ได้ ยึดตามบัญชี) */
      if (parse.currency && connection.currency && parse.currency !== connection.currency) {
        setStaged({ fileName: file.name, rows: [], hash: null, preview: null, seenBefore: null,
          parse: { ...parse, rows: [], errors: [`ไฟล์นี้เป็นสกุลเงิน ${parse.currency} แต่บัญชีตั้งไว้เป็น ${connection.currency} — ไม่นำเข้า เพราะระบบไม่แปลงค่าเงินเอง`] } });
        return;
      }
      if (parse.rows.length === 0) { setStaged({ fileName: file.name, parse, rows: [], hash: null, preview: null, seenBefore: null }); return; }
      const hash = await fileHashOf(text);
      const existing = await fetchExisting(connection.id, parse.rows[0].fact_date, parse.rows[parse.rows.length - 1].fact_date);
      setStaged({
        fileName: file.name, hash, parse, rows: parse.rows,
        preview: importPreview({ rows: parse.rows, existing }),
        seenBefore: batches.find((batch) => batch.file_hash === hash) ?? null,
      });
    } catch (readError) {
      setError(adsErrorText(readError, "อ่านไฟล์ไม่สำเร็จ"));
    } finally { setBusy(false); }
  };
  const onPick = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";                 // เลือกไฟล์เดิมซ้ำได้
    readFile(file);
  };
  const onDragOver = (event) => { event.preventDefault(); if (!busy) setOver(true); };
  const onDrop = (event) => { event.preventDefault(); setOver(false); readFile(event.dataTransfer?.files?.[0]); };
  const pickAccount = (value) => { setConnectionId(value); setStaged(null); setDone(null); setError(null); };

  const confirm = async () => {
    if (!staged?.rows.length || !connection) return;
    setBusy(true); setError(null);
    try {
      const payload = buildImportPayload({
        provider: connection.provider, connectionId: connection.id,
        fileName: staged.fileName, fileHash: staged.hash, rows: staged.rows,
      });
      const result = await runImport(payload);
      setDone(result); setStaged(null);
      onImported?.(result);
    } catch (importError) {
      setError(adsErrorText(importError, "นำเข้าไม่สำเร็จ — ยอดเดิมยังอยู่ครบ"));
    } finally { setBusy(false); }
  };

  const p = staged?.preview;
  const label = (item) => PROVIDER_LABEL[item?.provider] ?? item?.provider ?? "";
  const history = connection ? batchesOf(connection.id).slice(0, HISTORY_MAX) : [];
  /* รื้อ 9 ธ.ค. 69: ซ้าย = เลือกบัญชี (การ์ดบอกไฟล์ล่าสุดของแต่ละบัญชี) · ขวา = ช่องวางไฟล์ใหญ่ · ล่าง = ไฟล์ที่นำเข้าล่าสุด */
  return <section className="imp" aria-label="นำเข้าค่าแอดจากไฟล์">
    <div className="imp-grid">
      <div className="imp-col">
        <p className="imp-label" aria-hidden="true">บัญชี</p>
        {connections.length <= ACCOUNT_CARDS_MAX
          ? <div className="imp-accts" role="radiogroup" aria-label="บัญชีที่จะนำเข้า">
            {connections.map((item) => {
              const last = batchesOf(item.id)[0];
              const on = item.id === connection?.id;
              return <label key={item.id} className={`imp-acct${on ? " is-on" : ""}`}>
                <input type="radio" name={`${uid}-acct-radio`} value={item.id} checked={on} onChange={() => pickAccount(item.id)} disabled={busy} />
                <span className="imp-acct-plat"><PlatformIcon channel={label(item)} size={16} />{label(item)}</span>
                <b>{accountName(item)}</b>
                <small>{last ? `ไฟล์ล่าสุด ${rangeTh(last.date_from, last.date_to)}` : "ยังไม่เคยนำเข้า"}</small>
              </label>;
            })}
          </div>
          : <Dropdown className="dd--block" ariaLabel="บัญชีที่จะนำเข้า"
            options={connections.map((item) => [item.id, [label(item), accountName(item)].filter(Boolean).join(" · ")])}
            value={connection?.id ?? ""} onChange={pickAccount} />}
      </div>
      <div className={`imp-drop${over ? " is-over" : ""}${busy ? " is-busy" : ""}`}
        onDragOver={onDragOver} onDragEnter={onDragOver} onDragLeave={() => setOver(false)} onDrop={onDrop}>
        <input type="file" accept=".csv,text/csv" onChange={onPick} disabled={busy} aria-label={`เลือกไฟล์ CSV ของ ${connection ? label(connection) : "บัญชีที่เลือก"}`} />
        <span className="imp-drop-ico" aria-hidden="true"><Upload size={20} /></span>
        <b>{busy ? "กำลังอ่านไฟล์…" : over ? "ปล่อยไฟล์ได้เลย" : "ลากไฟล์ CSV มาวาง หรือกดเพื่อเลือกไฟล์"}</b>
        <small><span>ไฟล์รายงานรายวันจาก {connection ? label(connection) : "Ads Manager"}</span><span>ระบบขึ้นสรุปให้ตรวจก่อน ยังไม่บันทึกจนกว่าจะกดยืนยัน</span></small>
      </div>
    </div>

    {staged?.parse?.errors?.length > 0 && <ul className="imp-errors" role="alert">
      {staged.parse.errors.map((message) => <li key={message}>{message}</li>)}
    </ul>}

    {p && <div className="imp-review" role="group" aria-label="ตรวจก่อนนำเข้า">
      <h4><FileText size={15} aria-hidden="true" /><span>ตรวจก่อนนำเข้า</span><span className="imp-file-name" title={staged.fileName}>{staged.fileName}</span></h4>
      <dl className="imp-sum">
        <div><dt>ช่วงวัน</dt><dd>{dayTh(p.from)} – {dayTh(p.to)}</dd></div>
        <div><dt>จำนวนวัน</dt><dd>{p.dayCount} วัน</dd></div>
        <div><dt>ยอดรวม</dt><dd className="imp-total">{money(p.spendTotal)}</dd></div>
        <div><dt>ทับของเดิม</dt><dd>{p.overwrites > 0 ? `${p.overwrites} วัน` : "ไม่มี"}</dd></div>
      </dl>
      {staged.parse.mergedDays > 0 && <p className="imp-note">รวมหลายแคมเปญเป็นยอดรายวันแล้ว {staged.parse.mergedDays} วัน</p>}
      {staged.parse.skipped > 0 && <p className="imp-note">ข้าม {staged.parse.skipped} แถวที่ไม่มีค่าแอด (ไม่นับเป็นศูนย์)</p>}
      {p.missingDays.length > 0 && <p className="imp-warn"><TriangleAlert size={14} /> ช่วงนี้ไม่มีข้อมูล {p.missingDays.length} วัน: {p.missingDays.map(dayTh).join(" · ")}</p>}
      {staged.seenBefore && <p className="imp-warn"><TriangleAlert size={14} /> เคยอัปไฟล์นี้แล้วเมื่อ {dayTh(String(staged.seenBefore.created_at).slice(0, 10))} — อัปซ้ำได้ ยอดไม่บวกซ้ำ</p>}
      <div className="imp-actions">
        <button type="button" className="imp-confirm" onClick={confirm} disabled={busy}>{busy ? "กำลังนำเข้า…" : "ยืนยันนำเข้า"}</button>
        <button type="button" className="imp-cancel" onClick={() => setStaged(null)} disabled={busy}>ยกเลิก</button>
      </div>
    </div>}

    {done && <p className="imp-done" role="status">นำเข้าแล้ว — เพิ่มใหม่ {done.inserted ?? 0} วัน · ทับของเดิม {done.updated ?? 0} วัน</p>}
    {error && <p className="imp-errors" role="alert">{error}</p>}

    {history.length > 0 && <div className="imp-history">
      <p className="imp-label">ไฟล์ที่นำเข้าล่าสุด</p>
      <ul aria-label="ไฟล์ที่นำเข้าล่าสุด">
        {history.map((batch) => <li key={batch.id ?? batch.file_hash}>
          <FileText size={14} aria-hidden="true" />
          <span className="imp-h-name" title={batch.file_name}>{batch.file_name || "ไม่มีชื่อไฟล์"}</span>
          <span className="imp-h-range">{rangeTh(batch.date_from, batch.date_to)}{batch.row_count ? ` · ${batch.row_count} วัน` : ""}</span>
          <span className="imp-h-total">{money(Number(batch.spend_total))}</span>
          <span className="imp-h-when">นำเข้า {batch.created_at ? dayTh(String(batch.created_at).slice(0, 10)) : "—"}</span>
        </li>)}
      </ul>
    </div>}
  </section>;
}
