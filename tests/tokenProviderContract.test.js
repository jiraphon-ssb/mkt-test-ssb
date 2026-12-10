/* สัญญา: ไม่มีที่ไหนถอดรหัส token โดยไม่ระบุ provider (spec 2026-12-10 "ปิดรูเดิมก่อน") */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "supabase", "functions");
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : path.endsWith(".ts") ? [path] : [];
});
const files = walk(root).map((path) => [path, readFileSync(path, "utf8")]);

describe("สัญญา decryptToken", () => {
  it("ไม่มีไฟล์ไหนนอก adsOAuth.ts ถอดรหัส token โดยไม่ระบุ provider", () => {
    const offenders = files.filter(([path]) => !path.endsWith("_shared/adsOAuth.ts")).filter(([, src]) => /\bdecryptToken\b/.test(src)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });
  it("จุดถอดรหัสทั้ง 8 ไฟล์ใช้ decryptTokenFor (กันผ่านเพราะหาไม่เจอ)", () => {
    expect(files.filter(([path, src]) => !path.endsWith("_shared/adsOAuth.ts") && /\bdecryptTokenFor\(/.test(src)).length).toBeGreaterThanOrEqual(8);
  });
});
