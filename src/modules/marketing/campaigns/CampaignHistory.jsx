import { SearchField } from "../../../foundation/design/controls.jsx";
import { useMemo } from "react";
import { ArrowRight, Clock, History } from "lucide-react";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { periodRange, shiftDay } from "../adsScope.js";
import { changeRestriction, isIntervention } from "../optimize/changeTracking.js";
import { eventOf, staleConnection } from "../optimize/optimizeAnalysis.js";
import { coverageText } from "./comparisonCoverage.js";
import { DAYS, dayText, pctChange, periodPair, reportingNode, signedPct, spanText } from "./campaignInsights.js";
import { CampaignTrend } from "./CampaignTrend.jsx";
import { settingTime } from "./campaignSettingsModel.js";
import { nodeWord } from "./campaignExplorer.js";
import { DayTable, Empty, NodeHead, NodeLinks, PairTable } from "./CampaignAnalysis.jsx";

/* % เปลี่ยน เฉพาะค่าที่เป็นตัวเลขล้วน (เงิน/จำนวน) · ค่าอย่าง "25–54 ปี" ไม่คำนวณ */
const plain = (v) => {
  const s = String(v ?? "").trim();
  return /^[฿$€£]?\s?-?[\d,]+(\.\d+)?\s?%?$/.test(s) ? Number(s.replace(/[^\d.-]/g, "")) : null;
};
const changePct = (c) => {
  if (!["daily_budget", "lifetime_budget", "bid_amount", "cost_goal", "adset_min", "adset_max"].includes(c.key)) return "";
  const a = plain(c.a), b = plain(c.b);
  const p = a != null && b != null ? pctChange(b, a) : null;
  return p == null ? "" : signedPct(p);
};
const related = (a, b) => a && b && (a === b || a.parent === b || b.parent === a || a.campaign === b || b.campaign === a);
export function CampaignHistory({ events, inventory, route, update, go, onOpen, through, today, connections, scoped, team }) {
  const scope = route.scoped
    ? scoped
    : (route.ids?.length ? route.ids : (route.item ? [route.item] : [])).map((id) => inventory.index.get(id)).filter(
      Boolean,
    );
  const target = route.observation;
  const match = (e) =>
    (!target || (e.node.connectionId === target.account && String(e.node.campaign.externalId) === target.campaign &&
      e.at === target.at)) &&
    (!(route.scoped || route.ids?.length || route.item) || scope.some((n) => related(e.node, n))) &&
    (!route.field || e.changes.some((c) => c.key === route.field)) &&
    [
      e.node.name,
      e.node.brand,
      e.node.campaign.name,
      e.node.externalId,
      e.node.accountId,
      e.note,
      ...e.changes.flatMap((c) => [c.label, c.a, c.b]),
    ]
      .join(" ").toLowerCase().includes((route.query ?? "").trim().toLowerCase());
  const targeted = target !== undefined || !!route.event;
  const list = target === null ? [] : events.filter(match);
  const event = route.event ? list.find((e) => e.id === route.event)
    : target ? list.find((e) => e.changes.some(isIntervention)) ?? list[0] : list[0];
  const choices = useMemo(() => [...new Map(events.flatMap((e) => e.changes.map((c) => [c.key, c.label])))], [events]);
  const days = DAYS.includes(Number(route.days)) ? Number(route.days) : 7;
  const prevFrom = event && shiftDay(event.day, -days), prevTo = event && shiftDay(event.day, -1);
  const from = event && shiftDay(event.day, 1), to = event && shiftDay(event.day, days);
  const periods = event &&
    {
      prevFrom,
      prevTo,
      from,
      to,
      previous: spanText(prevFrom, prevTo),
      label: spanText(from, to),
      prevRange: periodRange("custom", prevFrom, prevTo),
      range: periodRange("custom", from, to),
    };
  // Optimize follows the whole campaign even if it was an ad or an ad set that changed.
  const subject = event && (target ? event.node.campaign : reportingNode(event.node));
  const ready = event && to <= through && event.changes.some(isIntervention);
  const pair = ready ? periodPair(subject, periods) : null;
  // A search or a deep link must not hide another intervention in the same account and campaign.
  const nearby = event && events.filter((e) => e !== event && e.node.campaign === event.node.campaign &&
    e.day >= prevFrom && e.day <= to && e.changes.some(isIntervention));
  const link = connections?.find((c) => c.id === subject?.connectionId);
  const restriction = event && changeRestriction({ changes: event.changes, overlap: nearby.length > 0 }, {
    pending: to > through,
    incompatible: nearby.some((e) => e.at === event.at && e.changes.some((c) => c.key === "event")) ||
      (pair && pair.now.count && pair.before.count &&
        ((!pair.now.unverified && !pair.before.unverified && pair.now.event !== pair.before.event) ||
          !pair.now.currency || pair.now.currency !== pair.before.currency)),
    incomplete: pair && (pair.coverage.issue || staleConnection(link, today) ||
      [pair.now, pair.before].some((m) => m.spend == null || m.leads == null || (link && !eventOf(link.provider, m.event)))),
  });
  const clear = () =>
    update({ scoped: false, observation: undefined, item: "", ids: [], field: "", query: "", event: "", detail: false });
  return (
    <>
      <div className="cw-between cw-toolbar">
        <div className="cw-row">
          <SearchField className="cw-search" label="ค้นหาประวัติ" placeholder="ค้นหาชื่อหรือสิ่งที่เปลี่ยน"
            value={route.query} onChange={(query) => update({ query, event: "", detail: false })} />
          {choices.length > 0 && (
            <Dropdown
              ariaLabel="กรองค่าที่เปลี่ยน"
              options={[["", "ทุกการเปลี่ยนแปลง"], ...choices]}
              value={route.field ?? ""}
              onChange={(field) => update({ field, event: "", detail: false })}
            />
          )}
          {target !== undefined && <button className="cw-link" onClick={clear}>ดูประวัติทั้งหมด</button>}
          {!!scope.length && (
            <button className="cw-link" onClick={clear}>
              ล้างขอบเขต · {scope.length === 1 ? scope[0].name : scope.length + " รายการ"}
            </button>
          )}
        </div>
        <Dropdown
          ariaLabel="วันก่อนและหลัง"
          align="end"
          value={days}
          onChange={(days) => update({ days })}
          options={DAYS.map((n) => [n, "ก่อนและหลัง " + n + " วัน"])}
        />
      </div>
      {events.length > 0 && <p className="cw-caption">เปลี่ยนค่าที่ติดตามได้ {list.filter(e => e.changes.some(isIntervention)).length} รายการ · ข้อมูลอ้างอิง {list.filter(e => !e.changes.some(isIntervention)).length} รายการ</p>}
      {!event
        ? (
          <Empty title={targeted ? "ไม่พบเหตุการณ์ที่เลือกในขอบเขตนี้" : "ยังไม่มีประวัติการเปลี่ยนแปลงในขอบเขตนี้"}>
            <p>{targeted
              ? "ตรวจบัญชี แคมเปญ และเวลาที่บันทึก"
              : "บันทึกครั้งแรกเป็นค่าตั้งต้น ประวัติจะแสดงเมื่อค่าเปลี่ยน"}</p>
            {target === undefined && events.length > 0 && <button className="cw-link" onClick={clear}>ดูประวัติทั้งหมด</button>}
          </Empty>
        )
        : (
          <div className={`cw-split ${route.detail ? "is-reading" : ""}`}>
            <aside>
              <h3 className="cw-list-title">
                <History size={16} />ประวัติที่พบ · {list.length}
              </h3>
              <div className="cw-feed">
                {list.map((e) => (
                  <button
                    className="cw-entry"
                    key={e.id}
                    aria-pressed={e.id === event.id}
                    onClick={() => update({ event: e.id, detail: true })}
                  >
                    <span>
                      <span className="cw-entry-top">
                        <b className="cw-entry-what">{e.note ?? e.changes.map((c) => c.label).join(" · ")}</b>
                        <time>{dayText(e.day)}</time>
                      </span>
                      <span className="cw-entry-name">
                        <PlatformIcon channel={e.node.platform} size={14} />
                        {e.node.name}
                      </span>
                      {e.changes.length === 1 && <small>{e.changes[0].a} → {e.changes[0].b}</small>}
                      <small>{nodeWord(e.node)} · {e.node.platform} · {e.node.brand}{e.node.accountLabel && " · " + e.node.accountLabel}</small>
                    </span>
                  </button>
                ))}
              </div>
            </aside>
            <article>
              <NodeHead node={event.node} onOpen={onOpen} back={() => update({ detail: false })} />
              <p className="cw-detected">
                <Clock size={14} aria-hidden="true" />{event.manual ? <>{event.manual.name} · ปรับ {dayText(event.day)}
                  {event.manual.canUndo && <button className="cw-link" disabled={team?.saving} onClick={async () => {
                    if (window.confirm("ยกเลิกบันทึกการปรับนี้ของทีม?") && await team.refresh("void", { id:event.manual.id })) clear();
                  }}>ยกเลิกบันทึก</button>}</> : <>ตรวจพบเมื่อ {settingTime(event.at)}</>}
                {event.note && <>· {event.note}</>}
              </p>
              <dl className="cw-change">
                {event.changes.map((c) => (
                  <div key={c.key}>
                    <dt>{c.label}</dt>
                    <dd>
                      <span>{c.a}</span>
                      <ArrowRight size={16} aria-label="เป็น" />
                      <b>{c.b}</b>
                      {changePct(c) && <em>{changePct(c)}</em>}
                    </dd>
                  </div>
                ))}
              </dl>
              {restriction?.recordOnly ? (
                <p className="cw-caption">{restriction.status} · ไม่มีการประเมินผลงาน</p>
              ) : (
                <>
                  <h3>ผลงานก่อนและหลัง</h3>
                  <p className="cw-caption">
                    {subject !== event.node && <>วัดทั้ง{nodeWord(subject)} {subject.name} · </>}
                    เว้นวันที่ตรวจพบ · ผลต่างยังยืนยันสาเหตุไม่ได้
                  </p>
                  {restriction?.status && (
                    <p className="cw-caption" role="status">
                      {pair?.now.sourceIssue || pair?.before.sourceIssue || restriction.status}
                      {pair?.resultIssue && <> · {pair.resultIssue}</>}
                      {pair && <> · {coverageText(pair.coverage)} · แสดงยอดเฉพาะวันที่มีข้อมูล</>}
                    </p>
                  )}
                  {restriction?.pending && <p className="cw-caption">รอข้อมูลถึง {dayText(to)} เพื่อเทียบช่วงที่ยาวเท่ากัน</p>}
                  {pair && (
                    <>
                      {!restriction && <CampaignTrend key={subject.id} node={subject} periods={periods} />}
                      <PairTable pair={pair} periods={periods} showDifferences={!restriction} />
                      <DayTable key={event.id} node={subject} periods={periods} changeDay={event.day} />
                    </>
                  )}
                </>
              )}
              <NodeLinks node={subject} go={go} page="history" />
            </article>
          </div>
        )}
    </>
  );
}
