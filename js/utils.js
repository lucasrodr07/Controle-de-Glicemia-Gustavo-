/* Utilidades puras: DOM curto, números, datas pt-BR. */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const num = (v,f=0)=>{ const n=Number(v); return Number.isFinite(n)?n:f; };
const esc = v => String(v??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const fmt = (v,d=0)=> v===null||v===undefined||!Number.isFinite(Number(v)) ? "—"
  : Number(v).toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d});
const isoDay = (d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const tsOf = (date,time="00:00")=>{ const t=new Date(`${date}T${time||"00:00"}:00`).getTime(); return Number.isFinite(t)?t:Date.now(); };
const dateBR = s => /^\d{4}-\d{2}-\d{2}$/.test(s||"") ? `${s.slice(8,10)}/${s.slice(5,7)}/${s.slice(0,4)}` : "—";
const dateShort = s => /^\d{4}-\d{2}-\d{2}$/.test(s||"") ? `${s.slice(8,10)}/${s.slice(5,7)}` : "—";

const MONTHS_PT = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
function dayGroupLabel(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||"")) return "—";
  const today=isoDay();
  if(iso===today) return "HOJE";
  const y=new Date(); y.setDate(y.getDate()-1);
  if(iso===isoDay(y)) return "ONTEM";
  const m=MONTHS_PT[Number(iso.slice(5,7))-1]||"";
  return `${iso.slice(8,10)} ${m}`;
}

function ago(ts){
  const min = Math.max(0, Math.round((Date.now()-ts)/60000));
  if(min<1) return "agora mesmo";
  if(min<60) return `há ${min} min`;
  const h = Math.floor(min/60);
  if(h<24) return `há ${h}h${min%60?` ${min%60}min`:""}`;
  const d = Math.floor(h/24);
  return d===1 ? "ontem" : `há ${d} dias`;
}

function spanLabel(ms){
  const min=Math.max(1,Math.round(Math.abs(ms)/60000));
  if(min<60) return `${min}m`;
  const h=Math.floor(min/60), r=min%60;
  if(h<24) return r?`${h}h${String(r).padStart(2,"0")}`:`${h}h`;
  return `${Math.floor(h/24)}d`;
}

export { $, $$, num, esc, fmt, isoDay, tsOf, dateBR, dateShort, dayGroupLabel, ago, spanLabel };
