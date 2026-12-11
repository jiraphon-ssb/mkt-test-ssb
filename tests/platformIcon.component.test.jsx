// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PlatformIcon, platformMeta } from "../src/modules/marketing/ads/PlatformIcon.jsx";

afterEach(cleanup);

/* ตรวจ 10 พ.ย.: การ์ด ChatGPT Ads ขึ้นสี่เหลี่ยมเทาเปล่า ขณะที่ Google มีตัว G
   10 ธ.ค. 69 อาร์ตสั่ง: Meta · Google Ads · ChatGPT ใช้โลโก้ของจริง ไม่ใช่ตัวอักษรบนสี่เหลี่ยม / ตัว f ของ Facebook */
describe("platformMeta", () => {
  it("ChatGPT Ads มีสีของตัวเอง ไม่ตกไปเป็นช่องทางที่ไม่รู้จัก", () => {
    expect(platformMeta("ChatGPT Ads").color).not.toBe("var(--ink-soft)");
  });
});

describe("PlatformIcon — โลโก้จริง", () => {
  const svgOf = (channel) => render(<PlatformIcon channel={channel} size={16} />).container.querySelector("svg");

  it("Meta Ads = โลโก้ Meta (อินฟินิตี้) ไม่ใช่ตัว f ของ Facebook", () => {
    const meta = svgOf("Meta Ads");
    const facebook = svgOf("Facebook");
    expect(meta).not.toBeNull();
    expect(meta.getAttribute("aria-label")).toBe("Meta Ads");
    expect(meta.querySelector("path").getAttribute("d")).not.toBe(facebook.querySelector("path").getAttribute("d"));
  });

  it("Google Ads = โลโก้ 3 สี (เหลือง · น้ำเงิน · เขียว) ไม่ใช่ตัว G", () => {
    const svg = svgOf("Google Ads");
    expect(svg).not.toBeNull();
    const fills = [...svg.querySelectorAll("path")].map((p) => p.getAttribute("fill"));
    expect(new Set(fills).size).toBe(3);
  });

  it("ChatGPT Ads = โลโก้ OpenAI สีตัวหนังสือ (อ่านได้บนธีมมืด) ไม่ใช่ตัว C", () => {
    const svg = svgOf("ChatGPT Ads");
    expect(svg).not.toBeNull();
    expect(svg.querySelector("path").getAttribute("fill")).toBe("currentColor");
    expect(svg.textContent).not.toContain("C");
  });

  it("ช่องทางที่ยังไม่มีโลโก้ (Shopee) ยังเป็นตัวอักษร · ไม่รู้จัก = ไม่พัง", () => {
    expect(render(<PlatformIcon channel="Shopee Ads" />).container.textContent).toBe("S");
    expect(() => render(<PlatformIcon channel="อะไรก็ไม่รู้" />)).not.toThrow();
  });
});
