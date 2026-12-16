import { ArrowRight, CheckCircle2, Clock3, ScanSearch, TriangleAlert } from "lucide-react";
import { Button } from "../../../foundation/design/controls.jsx";
import { UnitText } from "../../../foundation/design/UnitText.jsx";
import { BrandMark } from "../ads/BrandMark.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { CampaignName } from "./ComparisonGaps.jsx";
import { channels } from "./optimizeAnalysis.js";
import { gapGuide, jobGuide } from "./reviewGuidance.js";

export function ReviewFocus({ list, selected, report, route, brands, inspect, go, showGaps, onOpen }) {
  const row = selected || list.find(r => !r.done);
  const auto = !route.item && (!route.bucket || route.bucket === "all") && (!route.sort || route.sort === "priority");
  const ending = report?.groups.ending;
  const deadline = auto && ending?.length && row?.group !== "check" && !row?.signals.length;
  let guide;
  if (deadline) guide = gapGuide(ending[0], showGaps, onOpen);
  else if (!row && !list.length && report?.missing) {
    guide = gapGuide(report.groups.check[0] ?? report.groups.wait[0] ?? ending[0], showGaps, onOpen);
  } else if (row && !row.done) guide = jobGuide(row, route.reason, inspect, go, onOpen);
  if (!guide) {
    return <div className="ox-focus-done"><CheckCircle2 size={18} aria-hidden />
      {list.every(r => r.done) ? "ตรวจครบทุกงานในรายการนี้แล้ว" : "ตรวจแคมเปญนี้แล้ว"}</div>;
  }
  const campaign = guide.campaign ?? row;
  const platform = campaign.platform ?? channels[campaign.provider];
  const Icon = guide.tone === "warn" ? TriangleAlert : guide.tone === "wait" ? Clock3 : ScanSearch;
  return <section className="ox-guide" data-tone={guide.tone} aria-label="รายการแนะนำ" aria-live="polite">
    <div className="ox-guide-meta">
      <strong><Icon size={16} aria-hidden />{auto && guide.tone === "warn" && !deadline ? "เริ่มตรวจที่นี่" : guide.label}</strong>
      <span><BrandMark brand={brands.get(campaign.brandId)} size={18} />{campaign.brand}</span>
      <span><PlatformIcon channel={platform} size={15} />{platform}</span>
      {(campaign.accountLabel || campaign.node?.accountLabel) && <span>{campaign.accountLabel || campaign.node.accountLabel}</span>}
    </div>
    <strong className="ox-guide-name"><CampaignName name={campaign.name} /></strong>
    <div className="ox-guide-reason"><UnitText>{guide.why}</UnitText></div>
    <p><UnitText>{guide.next}</UnitText></p>
    <Button className="cw-btn" variant="primary" onClick={guide.run}>{guide.button}<ArrowRight size={16} aria-hidden /></Button>
  </section>;
}
