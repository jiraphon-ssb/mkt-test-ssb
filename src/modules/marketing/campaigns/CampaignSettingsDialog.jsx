import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { CampaignExplorer } from "./CampaignExplorer.jsx";
import { nodeWord } from "./campaignExplorer.js";
import { PAGES } from "./campaignPreferences.js";

/* ป๊อปอัปตั้งค่าตามแบบหลายช่องทาง (อาร์ตเลือก 11 ธ.ค.) — หัวบอกช่องทาง · ชั้น · เลื่อนไปรายการข้างเคียงในชั้นเดียวกัน */
export function CampaignSettingsDialog({ onClose, filters, ...props }) {
  const ref = useRef(null);
  const closeRef = useRef(null);
  const [query, setQuery] = useState("");
  const [showList, setShowList] = useState(false);
  useDialogFocus(true, ref, onClose, closeRef);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);
  const onSelect = node => { setShowList(false); props.onSelect(node); };
  const node = props.selected;
  const siblings = node ? node.parent?.children ?? props.inventory.roots : [];
  const at = node ? siblings.indexOf(node) : -1;
  const word = node ? nodeWord(node) : "";
  const backTo = filters.panel === "table" ? "ตาราง" : PAGES[filters.panel];
  const step = (to) => { const next = siblings[at + to]; if (next) onSelect(next); };
  return <div className="cg-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="cg-dialog" role="dialog" aria-modal="true" aria-labelledby={node ? "cx-entity cg-dialog-title" : "cg-dialog-title"} ref={ref}>
      <header className="cg-dialog-head">
        <p className="cg-dialog-kind" id="cg-dialog-title">{node ? <><PlatformIcon channel={node.platform} size={15} /><b>{node.platform}</b><i aria-hidden="true" /><span>{word}</span></> : "การตั้งค่า"}</p>
        <div className="cg-dialog-tools">
          {at >= 0 && siblings.length > 1 && <>
            <span className="cg-dialog-count">{at + 1} / {siblings.length}</span>
            <button type="button" className="cg-icon" aria-label={`${word}ก่อนหน้า`} disabled={at === 0} onClick={() => step(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
            <button type="button" className="cg-icon" aria-label={`${word}ถัดไป`} disabled={at === siblings.length - 1} onClick={() => step(1)}><ChevronRight size={16} aria-hidden="true" /></button>
            <i aria-hidden="true" />
          </>}
          <button ref={closeRef} type="button" className="cg-icon" onClick={onClose} aria-label={`ปิดรายละเอียด กลับ${filters.panel === "optimize" ? " " : ""}${backTo}`} title="ปิด (Esc)"><X size={17} aria-hidden="true" /></button>
        </div>
      </header>
      <div className="cg-dialog-body"><CampaignExplorer {...props} filters={{ ...filters, q: query, status: "all" }} onSelect={onSelect} onSearch={setQuery} onList={() => setShowList(true)} showList={showList} /></div>
    </section>
  </div>;
}
