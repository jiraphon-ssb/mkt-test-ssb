import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { CampaignExplorer } from "./CampaignExplorer.jsx";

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
  return <div className="cg-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="cg-dialog" role="dialog" aria-modal="true" aria-labelledby="cg-dialog-title" ref={ref}>
      <header className="cg-dialog-head"><div><h2 id="cg-dialog-title">รายละเอียดและการตั้งค่า</h2><span>แคมเปญ / Ad group / Ad</span></div><button ref={closeRef} type="button" onClick={onClose} aria-label="ปิดรายละเอียด กลับตาราง"><X size={18} aria-hidden="true" /><span>ปิด</span></button></header>
      <div className="cg-dialog-body"><CampaignExplorer {...props} filters={{ ...filters, q: query, status: "all" }} onSelect={onSelect} onSearch={setQuery} onList={() => setShowList(true)} showList={showList} /></div>
    </section>
  </div>;
}
