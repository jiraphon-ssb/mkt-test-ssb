import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { OPENAI_ALLOWED } from "../supabase/functions/_shared/openaiAdsReports.js";

const root = join(import.meta.dirname, "..", "supabase", "functions");
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.(js|ts)$/.test(path) ? [path] : [];
});
const allFunctionFiles = walk(root).map((path) => [relative(root, path), readFileSync(path, "utf8")]);
const source = readFileSync(join(root, "_shared", "openaiAdsReports.js"), "utf8");

describe("OpenAI Ads อ่านอย่างเดียว", () => {
  it("อนุญาต 3 endpoint เท่านั้น", () => expect([...OPENAI_ALLOWED]).toEqual(["GET /ad_account", "GET /ad_account/insights", "POST /conversions/insights"]));
  it("โมดูลไม่มีคำสั่งเขียน", () => {
    for (const banned of ['"DELETE"', '"PATCH"', '"PUT"', "/activate", "/pause", "/archive", "/campaigns", "/api_keys", "/ads/", "/ad_groups"]) expect(source).not.toContain(banned);
  });
  it("ไม่มีไฟล์อื่นใต้ supabase/functions ยิง OpenAI Ads เอง", () => {
    expect(allFunctionFiles.filter(([, src]) => src.includes("api.ads.openai.com")).map(([path]) => path)).toEqual(["_shared/openaiAdsReports.js"]);
  });
});
