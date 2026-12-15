/* เชื่อมช่องทางโฆษณาด้วย API key (ChatGPT Ads — spec 2026-12-10-chatgpt-ads-api หัวข้อ ช.)
   key นี้สั่งหยุดแคมเปญได้ จึงมีกติกาเข้ม:
   · ช่องกรอกแบบ uncontrolled — key อยู่ใน DOM property ของ input เท่านั้น ไม่อยู่ใน React state และไม่ถูกเขียนลง
     attribute value (controlled input ทำให้ key โผล่ใน outerHTML ให้ส่วนขยาย/ตัวเก็บ error อ่านได้ · รีวิวรอบ 1 ข้อ I3)
     state เก็บแค่ "มีค่าไหม" ไว้เปิดปุ่ม/ถามก่อนปิด · ไม่ log ไม่เก็บ storage ไม่ใส่ URL ไม่แสดงกลับ
   · เชื่อมสำเร็จ = ล้างช่องทันที → แจ้งหน้าหลักผ่าน onKeyStored (โหลดสถานะใหม่ ไม่ว่าคนจะปิดกล่องทางไหน · I2)
     แล้วโชว์เฉพาะบัญชีที่ OpenAI ตอบ (ชื่อ · สกุลเงิน · timezone) · "ใช้บัญชีนี้" = onConnected (เลือกบัญชีให้แบรนด์)
   · ไม่สำเร็จ = ค่าในช่องยังอยู่ให้แก้ (วางใหม่ทั้งก้อนคือการลงโทษคนใช้)
   โครง popup / Esc / Tab วนในกล่อง มาจาก Sheet ตัวเดียวกับ FileAccountDialog */
import { Button } from "../../../foundation/design/controls.jsx";
import { useEffect, useId, useRef, useState } from "react";
import { ConfirmDialog, Sheet } from "../detail/Sheet.jsx";
import { adsErrorText } from "./adsSyncMessages.js";
import "./apiKeyDialog.css";

const DIRTY_MESSAGE = "key ที่วางไว้ยังไม่ได้ส่งตรวจ — ปิดแล้วต้องวางใหม่";

export function ApiKeyDialog({ providerName = "ChatGPT Ads", onClose, onConnected, onKeyStored, connectFn }) {
  const inputRef = useRef(null);
  const [hasKey, setHasKey] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [account, setAccount] = useState(null);
  const [askCancel, setAskCancel] = useState(false);
  const mounted = useRef(true);
  const acceptButton = useRef(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const ids = { input: useId(), help: useId(), error: useId() };
  const ready = hasKey && !sending;

  /* สำเร็จแล้วช่องกรอกหายไป — โฟกัสต้องไม่ตกไป body (Tab จะหลุดออกหลังฉาก) · ย้ายไปปุ่ม "ใช้บัญชีนี้" (M1) */
  useEffect(() => { if (account) acceptButton.current?.focus(); }, [account]);

  const connect = async () => {
    const value = inputRef.current?.value.trim() ?? "";
    if (!value || sending) return;
    setSending(true); setError(null);
    try {
      const result = await connectFn(value);
      if (inputRef.current) inputRef.current.value = "";   // ล้างทันทีที่ server รับ
      const stored = result?.account ?? {};
      onKeyStored?.(stored);                                 // server เก็บ key แล้ว — แจ้งแม้กล่องถูกปิดไปก่อนคำตอบมา
      if (!mounted.current) return;
      setHasKey(false);
      setAccount(stored);
    } catch (connectError) {
      if (mounted.current) setError(adsErrorText(connectError, "เชื่อมด้วย API key ไม่สำเร็จ ลองใหม่อีกครั้ง"));
    } finally { if (mounted.current) setSending(false); }
  };
  const edit = (value) => { setHasKey(value.trim() !== ""); if (error) setError(null); };
  /* ยกเลิก = ทางเดียวกับ ✕/Esc: มี key ค้างต้องถามก่อน (M2) */
  const cancel = () => { if (hasKey) setAskCancel(true); else onClose?.(); };

  const locale = account ? [account.currency, account.timezone].filter(Boolean).join(" · ") : "";
  return <>
    <Sheet
      compact
      className="akd-sheet"
      title={`เชื่อม ${providerName} ด้วย API key`}
      onClose={onClose}
      /* key บางที่โชว์ครั้งเดียวตอนสร้าง — ปิดพลาดแล้วหายต้องไปสร้างใหม่ จึงถามก่อนปิด */
      dirty={hasKey}
      dirtyMessage={DIRTY_MESSAGE}
      /* ท้ายกล่องเขียนเอง (โครง/คลาสเดียวกับ SheetActions) — ต้องปิดปุ่มยกเลิกระหว่างส่ง และอ้างปุ่ม "ใช้บัญชีนี้" เพื่อย้ายโฟกัส */
      footer={account
        ? <><div className="sheet-actions">
            <Button variant="primary" ref={acceptButton} onClick={() => onConnected?.(account)}>ใช้บัญชีนี้</Button>
          </div><div className="gate-msg">เลือกบัญชีนี้ให้แบรนด์ในตาราง แล้วกดบันทึก</div></>
        : <div className="sheet-actions">
            <Button onClick={cancel} disabled={sending}>ยกเลิก</Button>
            <Button variant="primary" onClick={connect} busy={sending} disabled={!ready}>{sending ? "กำลังตรวจ key…" : "ตรวจและเชื่อม"}</Button>
          </div>}>
      <div className="akd">
        <p className="akd-help" id={ids.help}>สร้าง key ได้ที่ Ads Manager → Settings → General → API Keys · key นี้สั่งหยุดแคมเปญได้ ระบบจึงเก็บแบบเข้ารหัสและใช้อ่านรายงานอย่างเดียว</p>
        {/* status อยู่ตั้งแต่เปิดกล่อง (ว่าง) แล้วค่อยเติม — ตัวอ่านหน้าจอประกาศผลได้แน่นอนกว่าโหนดที่โผล่มาพร้อมข้อความ (M1) */}
        <div className={account ? "akd-account" : "akd-account akd-account--empty"} role="status">
          {account && <>
            <span className="akd-account-label">เชื่อมแล้ว · บัญชีที่ {providerName} ยืนยัน</span>
            <b className="akd-account-name">{account.name || account.id || "ไม่มีชื่อบัญชี"}</b>
            {locale && <small>{locale}</small>}
          </>}
        </div>
        {!account && <div className="akd-field">
          <label htmlFor={ids.input}>API key</label>
          <input id={ids.input} ref={inputRef} type="password" autoComplete="off" spellCheck={false}
            autoCapitalize="off" autoCorrect="off" autoFocus
            aria-describedby={error ? `${ids.help} ${ids.error}` : ids.help} aria-invalid={error ? true : undefined}
            onChange={(event) => edit(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); connect(); } }} />
          {error && <p className="akd-error" id={ids.error} role="alert">{error}</p>}
        </div>}
      </div>
    </Sheet>
    {askCancel && <ConfirmDialog options={{
      title: "ปิดโดยไม่บันทึก?", message: DIRTY_MESSAGE,
      confirmLabel: "ปิดโดยไม่บันทึก", cancelLabel: "กลับไปกรอกต่อ", danger: true,
    }} onResolve={(ok) => { setAskCancel(false); if (ok) onClose?.(); }} />}
  </>;
}
