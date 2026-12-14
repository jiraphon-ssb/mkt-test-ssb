import { useMemo } from "react";
import { ArrowRight, Clock, History } from "lucide-react";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { periodRange, shiftDay } from "../adsScope.js";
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
  const a = plain(c.a), b = plain(c.b);
  const p = a != null && b != null ? pctChange(b, a) : null;
  return p == null ? "" : signedPct(p);
};
const related = (a, b) => a && b && (a === b || a.parent === b || b.parent === a || a.campaign === b || b.campaign === a);
export function CampaignHistory({ events, inventory, route, update, go, onOpen, through }) {
  const scope = (route.ids?.length ? route.ids : (route.item ? [route.item] : [])).map((id) => inventory.index.get(id)).filter(
    Boolean,
  );
  const target = route.observation;
  const match = (e) =>
    (!target || (e.node.connectionId === target.account && String(e.node.campaign.externalId) === target.campaign &&
      e.at === target.at)) &&
    (!scope.length || scope.some((n) => related(e.node, n))) && (!route.field || e.changes.some((c) => c.key === route.field)) &&
    [e.node.name, e.node.brand, e.node.campaign.name, e.node.externalId, e.note, ...e.changes.flatMap((c) => [c.label, c.a, c.b])]
      .join(" ").toLowerCase().includes((route.query ?? "").trim().toLowerCase());
  const list = events.filter(match), event = list.find((e) => e.id === route.event) ?? list[0];
  const choices = useMemo(() => [...new Map(events.flatMap((e) => e.changes.map((c) => [c.key, c.label])))], [events]);
  const days = DAYS.includes(Number(route.days)) ? Number(route.days) : 3;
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
  const subject = event && reportingNode(event.node);
  const ready = event && to <= through;
  const pair = ready && periodPair(subject, periods);
  const clear = () => update({ observation: null, item: "", ids: [], field: "", query: "", event: "", detail: false });
  return (
    <>
      <div className="cw-between cw-toolbar">
        <div className="cw-row">
          <input
            type="search"
            className="cw-input"
            aria-label="ค้นหาประวัติ"
            placeholder="ค้นหาชื่อหรือสิ่งที่เปลี่ยน"
            value={route.query ?? ""}
            onChange={(e) => update({ query: e.target.value, detail: false })}
          />
          {choices.length > 0 && (
            <Dropdown
              ariaLabel="กรองค่าที่เปลี่ยน"
              options={[["", "ทุกการเปลี่ยนแปลง"], ...choices]}
              value={route.field ?? ""}
              onChange={(field) => update({ field, detail: false })}
            />
          )}
          {target && <button className="cw-link" onClick={clear}>ดูประวัติทั้งหมด</button>}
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
      {!event
        ? (
          <Empty title="ยังไม่มีประวัติการเปลี่ยนแปลงในขอบเขตนี้">
            <p>ต้องมีข้อมูลการตั้งค่าต่างกันอย่างน้อยสองครั้ง จึงจะเทียบค่าก่อนและหลังได้</p>
            {!target && events.length > 0 && <button className="cw-link" onClick={clear}>ดูประวัติทั้งหมด</button>}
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
                      <small>{nodeWord(e.node)} · {e.node.platform}</small>
                    </span>
                  </button>
                ))}
              </div>
            </aside>
            <article>
              <NodeHead node={event.node} onOpen={onOpen} back={() => update({ detail: false })} />
              <p className="cw-detected">
                <Clock size={14} aria-hidden="true" />ตรวจพบเมื่อ {settingTime(event.at)}
                {event.note && <> · {event.note}</>}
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
              <h3>ผลงานก่อนและหลัง</h3>
              <p className="cw-caption">เว้นวันที่ตรวจพบ · ผลที่เปลี่ยนไปอาจมาจากหลายปัจจัย</p>
              {ready
                ? (
                  <>
                    <CampaignTrend key={subject.id} node={subject} periods={periods} />
                    <PairTable pair={pair} periods={periods} />
                    <DayTable key={event.id} node={subject} periods={periods} />
                  </>
                )
                : <p className="cw-caption">รอข้อมูลถึง {dayText(to)} เพื่อเทียบช่วงที่ยาวเท่ากัน</p>}
              <NodeLinks node={subject} go={go} page="history" />
            </article>
          </div>
        )}
    </>
  );
}
