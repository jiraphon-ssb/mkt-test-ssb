import { describe, expect, it, vi } from "vitest";
import {
  metaSettingsUrl,
  normalizeMetaSettings,
  settingsFromReports,
  syncAdSettings,
} from "../supabase/functions/_shared/adSettings.js";

const connection = {
  id: "con",
  external_account_id: "123",
  provider: "meta",
  timezone: "Asia/Bangkok",
  config: { currencyOffset: 100 },
};
const campaign = { id: "c", name: "Prospecting", status: "ACTIVE", objective: "OUTCOME_LEADS", daily_budget: "37050" };
const group = {
  id: "g",
  name: "BKK",
  campaign_id: "c",
  daily_budget: "0",
  bid_strategy: "LOWEST_COST_WITHOUT_CAP",
  targeting: {
    age_min: 25,
    age_max: 48,
    geo_locations: { cities: [{ name: "กรุงเทพ" }] },
    instagram_positions: ["story"],
    flexible_spec: [{ interests: [{ name: "เสื้อ" }] }],
    raw: "SHOULD_NOT_LEAK",
  },
  promoted_object: { pixel_id: "p", custom_event_type: "LEAD" },
  attribution_spec: [{ event_type: "CLICK_THROUGH", window_days: 7 }],
};
const ad = {
  id: "a",
  campaign_id: "c",
  adset_id: "g",
  creative: {
    id: "asset",
    title: "เสื้อทีม",
    link_url: "https://example.com/shop?token=SHOULD_NOT_LEAK#fragment",
    url_tags: "utm_source=meta&key=SHOULD_NOT_LEAK",
  },
};
const respond = (data) => Response.json(data);
const options = (provider = "meta") => ({
  connection: { ...connection, provider },
  db: { rpc: vi.fn(async () => ({ data: 1, error: null })) },
  fetch: vi.fn(),
  version: "v25.0",
  token: "test-only",
  sleep: vi.fn(),
  now: new Date("2026-12-11T03:00:00Z"),
  facts: [],
});

describe("campaign settings sync", () => {
  it("reads independent Meta pages together and never writes during verification", async () => {
    const o = options();
    let release, started = false;
    const groupPage = new Promise((resolve) => { release = resolve; });
    o.fetch.mockImplementation(async (url) => {
      const path = new URL(url).pathname.split("/").at(-1);
      if (path === "campaigns") return respond({ data: [campaign] });
      if (path === "adsets") { started = true; return groupPage; }
      expect(started).toBe(true);
      release(respond({ data: [group] }));
      return respond({ data: [ad] });
    });
    expect(await syncAdSettings({ ...o, checkOnly: true, requireInventory: true })).toEqual({ read: 3, written: 0, error: null });
    expect(o.db.rpc).not.toHaveBeenCalled();
  });
  it("rejects missing levels for active accounts and does not write past the worker deadline", async () => {
    const o = options();
    o.fetch.mockImplementation(async () => respond({ data: [] }));
    expect((await syncAdSettings({ ...o, requireInventory: true })).error).toBe("SETTINGS_INCOMPLETE");
    expect((await syncAdSettings({ ...o, deadline: Date.now() - 1 })).error).toBe("SETTINGS_TIMEOUT");
    expect(o.db.rpc).not.toHaveBeenCalled();
  });
  it("allows a complete 35s Meta read but rejects a slow page after its time limit", async () => {
    vi.useFakeTimers();
    try {
      const o = options();
      o.fetch.mockImplementation(async (url) => {
        const name = new URL(url).pathname.split("/").at(-1);
        if (name === "ads") await new Promise((resolve) => setTimeout(resolve, 35_000));
        return respond({ data: [{ campaigns: campaign, adsets: group, ads: ad }[name]] });
      });
      const fast = syncAdSettings(o);
      await vi.advanceTimersByTimeAsync(35_001);
      expect((await fast).read).toBe(3);
      const late = syncAdSettings({ ...o, deadline: Date.now() + 10_000 });
      await vi.advanceTimersByTimeAsync(35_001);
      expect((await late).error).toBe("SETTINGS_TIMEOUT");
      expect(o.db.rpc).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  it("reads all Graph pages with the token in the header and writes a sanitized snapshot batch only once", async () => {
    const o = options();
    for (
      const page of [
        { data: [campaign], paging: { next: "https://graph.facebook.com/v25.0/act_123/campaigns?after=cursor" } },
        { data: [] },
        { data: [group] },
        { data: [ad] },
      ]
    ) o.fetch.mockResolvedValueOnce(respond(page));
    expect(await syncAdSettings(o)).toEqual({ read: 3, written: 1, error: null });
    expect(o.fetch).toHaveBeenCalledTimes(4);
    for (const [url, init] of o.fetch.mock.calls) {
      expect(new URL(url).hostname).toBe("graph.facebook.com");
      expect(url).not.toContain(o.token);
      expect(init.headers.Authorization).toBe("Bearer " + o.token);
      expect(init.method ?? "GET").toBe("GET");
      expect(init.redirect).toBe("error");
    }
    expect(o.db.rpc).toHaveBeenCalledTimes(1);
    const [rpc, input] = o.db.rpc.mock.calls[0];
    expect(rpc).toBe("record_ad_settings");
    expect(input.p_connection_id).toBe("con");
    expect(JSON.stringify(input)).not.toContain("SHOULD_NOT_LEAK");
    expect(input.p_rows.map((r) => r.level)).toEqual(["campaign", "adset", "ad"]);
    expect(input.p_rows[0].settings.daily_budget).toBe(370.5);
    expect(input.p_rows[1].settings).toMatchObject({
      age: "25–48",
      location: ["กรุงเทพ"],
      interests: ["เสื้อ"],
      daily_budget: 0,
      event: "LEAD",
      placements: ["instagram · story"],
      pixel: "p",
    });
    expect(input.p_rows[2].settings).toMatchObject({
      headline: "เสื้อทีม",
      destination: "https://example.com/shop",
      url_tags: "utm_source=meta",
    });
  });
  it("rejects invalid graph targets, preserves missing budgets and removes unsafe destinations", () => {
    expect(() => metaSettingsUrl("ads", "v25.0", "../../x")).toThrow();
    expect(() => metaSettingsUrl("insights", "v25.0", "123")).toThrow();
    const [c, a] = normalizeMetaSettings({
      campaigns: [{ id: "1" }],
      adsets: [],
      ads: [{ ...ad, creative: { link_url: "javascript:prompt(1)" } }],
    }, connection);
    expect(c.settings.daily_budget).toBeUndefined();
    expect(a.settings.destination).toBeUndefined();
  });
  it("rejects partial reads and host changes without leaking provider error bodies", async () => {
    const o = options();
    o.fetch.mockResolvedValueOnce(respond({ data: [campaign], paging: { next: "https://evil.example/secret" } }));
    expect(await syncAdSettings(o)).toEqual({ read: 0, written: 0, error: "SETTINGS_READ_FAILED" });
    expect(o.fetch).toHaveBeenCalledTimes(1);
    expect(o.db.rpc).not.toHaveBeenCalled();
    o.fetch.mockResolvedValueOnce(respond({ data: [campaign] })).mockResolvedValueOnce(
      Response.json({ error: { message: "secret" } }, { status: 400 }),
    );
    expect((await syncAdSettings(o)).error).toBe("SETTINGS_READ_FAILED");
    expect(o.db.rpc).not.toHaveBeenCalled();
  });
  it("reads Google Search and Performance Max, separates shared asset placements and converts micros", async () => {
    const o = options("google");
    o.loginCustomerId = "123-456-7890";
    const googleCampaign = { id: "10", name: "Search", advertisingChannelType: "SEARCH", status: "ENABLED" };
    const adGroup = { id: "20", name: "หลัก", cpcBidMicros: "2000000" };
    const assetGroup = { id: "30", name: "กลุ่มชิ้นงาน" };
    const replies = {
      campaign: [{ campaign: googleCampaign, campaignBudget: { amountMicros: "220500000" } }],
      ad_group: [{ campaign: googleCampaign, adGroup }],
      ad_group_criterion: [false, true].map((negative) => ({
        adGroup,
        adGroupCriterion: { negative, keyword: { text: negative ? "ฟรี" : "ชุด", matchType: "EXACT" } },
      })),
      ad_group_ad: [{
        campaign: googleCampaign,
        adGroup,
        adGroupAd: {
          ad: {
            id: "40",
            responsiveSearchAd: { headlines: [{ text: "สั่งทำเสื้อ" }] },
            finalUrls: ["https://example.com/?utm_id=secret"],
          },
        },
      }],
      asset_group: [{ campaign: { id: "11" }, assetGroup }],
      asset_group_signal: [{
        assetGroupSignal: { resourceName: "customers/123/assetGroupSignals/30~1", searchTheme: { text: "home" } },
      }],
      asset_group_asset: ["HEADLINE", "DESCRIPTION"].map((fieldType) => ({
        assetGroup,
        asset: { id: "90", type: "TEXT" },
        assetGroupAsset: { fieldType },
      })),
    };
    o.fetch.mockImplementation(async (url, init) => {
      const q = JSON.parse(init.body).query;
      const table = q.match(/ FROM (\w+)/)[1];
      return respond([{ results: replies[table] }]);
    });
    expect(await syncAdSettings(o)).toMatchObject({ read: 6, error: null });
    for (const [url, init] of o.fetch.mock.calls) {
      expect(url).toMatch(/\/customers\/123\/googleAds:searchStream$/);
      expect(init.headers["login-customer-id"]).toBe("1234567890");
      expect(JSON.parse(init.body).query).toMatch(/^SELECT /);
    }
    const rows = o.db.rpc.mock.calls[0][1].p_rows;
    expect(rows[0].settings.daily_budget).toBe(220.5);
    expect(rows[1].settings).toMatchObject({ keywords: ["ชุด · EXACT"], negatives: ["ฟรี · EXACT"], bid_amount: 2 });
    expect(rows[2].settings.headline).toEqual(["สั่งทำเสื้อ"]);
    expect(rows[3].settings.themes).toEqual(["home"]);
    expect(rows[4].object_id).not.toEqual(rows[5].object_id);
    expect(rows[5].campaign_id).toBe("11");
  });
  it("uses existing OpenAI facts only and never fabricates delivery settings", async () => {
    const o = options("openai");
    o.facts = ["2026-12-09", "2026-12-08"].map((fact_date) => ({
      fact_date,
      campaign_id: "c",
      campaign_name: fact_date,
      ad_group_id: "g",
      ad_id: "a",
      spend: 400,
    }));
    const rows = settingsFromReports(o.facts, o.connection);
    expect(rows.map((r) => r.level)).toEqual(["campaign", "adset", "ad"]);
    expect(rows[0].object_name).toBe("2026-12-09");
    expect(rows[1].settings).toEqual({ event: "lead_created", timezone: "Asia/Bangkok" });
    o.db.rpc.mockResolvedValueOnce({ error: { message: "secret" } });
    expect(await syncAdSettings(o)).toEqual({ read: 3, written: 0, error: "SETTINGS_WRITE_FAILED" });
    expect(o.fetch).not.toHaveBeenCalled();
  });
  it("skips empty and duplicate batches without touching previous versions", async () => {
    const o = options();
    o.fetch.mockImplementation(async () => respond({ data: [] }));
    expect(await syncAdSettings(o)).toMatchObject({ read: 0, error: null });
    o.fetch.mockResolvedValueOnce(respond({ data: [campaign, campaign] }));
    expect((await syncAdSettings(o)).error).toBe("SETTINGS_READ_FAILED");
    expect(o.db.rpc).not.toHaveBeenCalled();
  });
});
