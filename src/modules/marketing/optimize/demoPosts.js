import shirt from "./demoKit.svg?raw";
import { addDays } from "./optimizeAnalysis.js";

// Only the demo workspace imports these illustrations and outcomes.
function poster(index) {
  const palettes=[
    ['#05133e','#174adb','#020b23','#6daaff','#e2ff4b','#438bf9','#083ad9','#00186b','#c9ff36','#022696','#f1f9ff'],
    ['#780d23','#fa4053','#820c22','#ff937e','#fff3ed','#ffffff','#f4f4f1','#b7c3d2','#dd173f','#dbe3ed','#122144'],
    ['#0a3938','#0a8076','#041f2c','#9ff3b9','#c6ffdf','#274345','#121f2b','#080d16','#36e9b1','#225458','#b0ffdf'],
    ['#160e28','#935025','#180f1c','#ffc356','#ffefb9','#373249','#131322','#0e1120','#e8b451','#322840','#ffe69b']
  ]
  const dims=['sky1','sky2','sky3','glow','headline','shirt1','shirt2','shirt3','stripe','edge','mark']
  const [label,number] = [["HOME","07"],["AWAY","19"],["CLUB","12"],["GOLD","26"]][index];
  let svg = shirt.replace(">HOME<",">"+label+"<").replace(">07<",">"+number+"<");
  dims.forEach((name,i) => { svg = svg.replaceAll("var(--"+name+")",palettes[index][i]); });
  return "data:image/svg+xml,"+encodeURIComponent(svg);
}

export function demoPosts(today) {
  const at = today+"T05:00:00Z";
  const time = hours => new Date(Date.parse(at)-hours*3600000).toISOString();
  const base = { account:"demo",brand:"b_td",page:"517" };
  const post = (n,caption,age,organic,art) => ({ ...base, story:"517_"+n, caption, published:time(age),
    sampled:organic==null?null:time(age-30),format:"image",eligible:true,organic,paid:0,
    picture:art==null?null:poster(art), used:false,recent:false });
  return {
    at, pages:[{...base,name:"TEAMDEE",checked:at,state:"ready"}],
    posts:[
      post(1,"ชุดเหย้า 07 · สั่งทำเสื้อทีมพร้อมชื่อ",43,6400,0),
      post(2,"ชุดเยือน 19 · รุ่นขาวแดง",52,1250,1),
      post(3,"ชุดสโมสร 12 · เปิดตัวสีใหม่",3,null,2),
      {...post(4,"รีวิวเสื้อทีมรุ่นพิเศษ · Gold 26",24*43,2900,3),used:true},
      ...Array.from({length:11},(_,i)=>post(10+i,"ผลงานเสื้อทีม",24*(12+i),1000+250*i))],
    sales:[0,1,2].map(i=>({...base,campaign:"demo-gold",story:"517_4",day:addDays(today,-38+i),
      gross:7900,orders:3,refunds:0,costs:3500,spend:500})),
  };
}
