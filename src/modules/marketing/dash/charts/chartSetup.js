/* ลงทะเบียน Chart.js เฉพาะที่ใช้จริง (ตรวจการโหลด 10 ธ.ค. 69) — แทน "chart.js/auto" ที่ลากกราฟทุกชนิดมาด้วย
   ใช้: แท่ง (ค่าแอด/งบ) · เส้น (แนวโน้ม/CPL/ไหลงบ) · โดนัท (สัดส่วน pillar) · แกน category + linear
   เพิ่มกราฟชนิดใหม่ → ลงทะเบียนที่นี่ แล้วเพิ่มใน tests/chartSetup.test.js */
import {
  Chart, BarController, LineController, DoughnutController,
  BarElement, LineElement, PointElement, ArcElement,
  CategoryScale, LinearScale, Tooltip, Legend, Filler,
} from "chart.js";

Chart.register(
  BarController, LineController, DoughnutController,
  BarElement, LineElement, PointElement, ArcElement,
  CategoryScale, LinearScale, Tooltip, Legend, Filler,
);

export { Chart };
