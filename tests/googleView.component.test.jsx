// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GoogleView from "../src/modules/marketing/web/GoogleView.jsx";
const role={role:"team_lead"};
const fetchReport=vi.fn();
vi.mock("../src/foundation/auth/AuthContext.jsx",()=>({useAuth:()=>({user:role,demo:false})}));
vi.mock("../src/foundation/data/apiClient.js",()=>({apiClient:{ads:{googleReports:(days)=>fetchReport(days)}}}));
afterEach(()=>{cleanup();fetchReport.mockReset();role.role="team_lead";});
const show=()=>render(<MemoryRouter><GoogleView/></MemoryRouter>);
it("only a lead can start linking from the report", async()=>{
  fetchReport.mockResolvedValue({connected:false});
  show();
  expect(await screen.findByRole("button",{name:/เชื่อม Google ทั้ง 3/})).toBeTruthy();
  cleanup();
  role.role="member";show();
  expect(await screen.findByText(/ให้หัวหน้าทีม/)).toBeTruthy();
  expect(screen.queryByRole("button",{name:/เชื่อม Google ทั้ง 3/})).toBeNull();
});
it("switches date ranges without hiding GA4 or organic reports when Ads fails", async()=>{
  const blank={rows:[]};
  fetchReport.mockResolvedValue({connected:true,range:{startDate:"2026-11-16",endDate:"2026-12-13"},result:{
    ads:{error:"DENIED"},campaigns:blank,keywords:blank,ga:{rows:[{sessions:745}]},sources:blank,landing:blank,
    search:blank,queries:{rows:[{name:"เสื้อทีม",clicks:21}]},pages:blank}});
  show();
  expect(await screen.findByText("เสื้อทีม")).toBeTruthy();
  expect(screen.getByText("745")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("สิทธิ์");
  fireEvent.click(screen.getByRole("button",{name:"7 วัน"}));
  await screen.findByText("เสื้อทีม");
  expect(fetchReport.mock.calls.map(([days])=>days)).toEqual([28,7]);
});
