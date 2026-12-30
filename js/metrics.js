/* Métricas clínicas derivadas: faixa, TIR, média, CV, GMI, streak, dose sugerida.
   Funções puras, sem DOM e sem Firebase. */
import { isoDay } from "./utils.js";
function statusOf(v){
  if(v<54)  return {label:"Hipo grave", color:"var(--red)", hex:"#ff453a"};
  if(v<70)  return {label:"Hipoglicemia", color:"var(--red)", hex:"#ff453a"};
  if(v<=180)return {label:"No alvo", color:"var(--green)", hex:"#30d158"};
  if(v<=250)return {label:"Acima do alvo", color:"var(--amber)", hex:"#ffb340"};
  return {label:"Muito alta", color:"var(--orange)", hex:"#ff8a3d"};
}
function contextForHour(h){
  if(h<5) return "Madrugada"; if(h<8) return "Jejum"; if(h<10) return "Depois do café";
  if(h<12) return "Antes do almoço"; if(h<15) return "Depois do almoço";
  if(h<19) return "Antes do jantar"; if(h<22) return "Depois do jantar";
  return "Antes de dormir";
}

/* ---------- estatísticas ---------- */
function since(records, days){
  const start=new Date(); start.setHours(0,0,0,0); start.setDate(start.getDate()-(days-1));
  return records.filter(r=>r.timestamp>=start.getTime() && r.timestamp<=Date.now()+60000);
}
function stats(list){
  if(!list.length) return null;
  const vals=list.map(r=>r.value);
  const avg=vals.reduce((a,b)=>a+b,0)/vals.length;
  const sd=Math.sqrt(vals.reduce((a,b)=>a+(b-avg)**2,0)/vals.length);
  const pct=f=>Math.round(100*vals.filter(f).length/vals.length);
  return { n:vals.length, avg, sd, cv:avg?100*sd/avg:0,
    gmi:3.31+0.02392*avg,
    veryLow:pct(v=>v<54), low:pct(v=>v>=54&&v<70), tir:pct(v=>v>=70&&v<=180),
    high:pct(v=>v>180&&v<=250), veryHigh:pct(v=>v>250),
    hypo:vals.filter(v=>v<70).length, peaks:vals.filter(v=>v>250).length,
    min:Math.min(...vals), max:Math.max(...vals) };
}
function streak(records){
  const days=new Set(records.map(r=>r.date));
  let n=0; const d=new Date();
  if(!days.has(isoDay(d))) d.setDate(d.getDate()-1);
  while(days.has(isoDay(d))){ n++; d.setDate(d.getDate()-1); }
  return n;
}

function doseFor(s, glucose, carbs){
  const correction=glucose>s.target?(glucose-s.target)/Math.max(.1,s.sensitivity):0;
  const food=Math.max(0,carbs)/Math.max(.1,s.carbRatio);
  const step=s.roundStep>0?s.roundStep:.5;
  const suggested=Math.max(0,Math.round((correction+food)/step)*step);
  return {correction,food,suggested};
}

export { statusOf, contextForHour, since, stats, streak, doseFor };
