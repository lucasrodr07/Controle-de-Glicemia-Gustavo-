/* Métricas clínicas derivadas: faixa, TIR, média, CV, GMI, streak, dose sugerida,
   previsão 30 min, resumo semanal editorial, dia modal e horários críticos.
   Funções puras, sem DOM e sem Firebase. */
import { isoDay } from "./utils.js";

function statusOf(v){
  if(v<54)  return {label:"Hipo grave", short:"HIPO GRAVE", table:"Hipo grave", key:"severe", color:"var(--red)", hex:"#FF3326", rgb:"255,51,38"};
  if(v<70)  return {label:"Hipoglicemia", short:"HIPOGLICEMIA", table:"Hipo", key:"low", color:"var(--red)", hex:"#FF3326", rgb:"255,51,38"};
  if(v<=180)return {label:"No alvo", short:"NO ALVO", table:"Alvo", key:"target", color:"var(--green)", hex:"#18C97E", rgb:"24,201,126"};
  if(v<=250)return {label:"Acima do alvo", short:"ACIMA DO ALVO", table:"Alta", key:"high", color:"var(--amber)", hex:"#F2A81D", rgb:"242,168,29"};
  return {label:"Muito alta", short:"MUITO ALTA", table:"Muito alta", key:"veryHigh", color:"var(--orange)", hex:"#FF4D00", rgb:"255,77,0"};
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

function betweenDays(records, daysAgoStart, daysAgoEnd){
  const start=new Date(); start.setHours(0,0,0,0); start.setDate(start.getDate()-daysAgoStart);
  const end=new Date(); end.setHours(0,0,0,0); end.setDate(end.getDate()-daysAgoEnd);
  return records.filter(r=>r.timestamp>=start.getTime() && r.timestamp<end.getTime());
}

function stats(list){
  if(!list.length) return null;
  const vals=list.map(r=>r.value);
  const avg=vals.reduce((a,b)=>a+b,0)/vals.length;
  const sd=Math.sqrt(vals.reduce((a,b)=>a+(b-avg)**2,0)/vals.length);
  const pct=f=>Math.round(100*vals.filter(f).length/vals.length);
  const daysSet=new Set(list.map(r=>r.date).filter(Boolean));
  return {
    n:vals.length, avg, sd, cv:avg?100*sd/avg:0,
    gmi:3.31+0.02392*avg,
    veryLow:pct(v=>v<54), low:pct(v=>v>=54&&v<70), tir:pct(v=>v>=70&&v<=180),
    high:pct(v=>v>180&&v<=250), veryHigh:pct(v=>v>250),
    severeHypo:vals.filter(v=>v<54).length,
    hypo:vals.filter(v=>v<70).length, peaks:vals.filter(v=>v>250).length,
    min:Math.min(...vals), max:Math.max(...vals),
    perDay:daysSet.size?vals.length/daysSet.size:vals.length
  };
}

function streak(records){
  const days=new Set(records.map(r=>r.date));
  let n=0; const d=new Date();
  if(!days.has(isoDay(d))) d.setDate(d.getDate()-1);
  while(days.has(isoDay(d))){ n++; d.setDate(d.getDate()-1); }
  return n;
}

/* Matriz dos últimos 7 dias (do mais antigo para hoje) */
function last7Days(records){
  const counts=new Map();
  records.forEach(r=>{ if(r.date) counts.set(r.date,(counts.get(r.date)||0)+1); });
  const out=[];
  for(let i=6;i>=0;i--){
    const d=new Date(); d.setDate(d.getDate()-i);
    const key=isoDay(d);
    out.push({ date:key, count:counts.get(key)||0, isToday:i===0 });
  }
  return out;
}

/* Previsão clínica conservadora de tendência (30 min) a partir das 2 últimas leituras */
function forecast30m(records){
  if(records.length < 2) return null;
  const curr = records[0], prev = records[1];
  const dtMin = (curr.timestamp - prev.timestamp) / 60000;
  /* Só projeta se as duas leituras estiverem entre 10 min e 4h entre si */
  if(dtMin < 10 || dtMin > 240) return null;
  /* Taxa amortecida (70% da inclinação linear, limitada a ±3.5 mg/dL/min) */
  const rawSlope = (curr.value - prev.value) / dtMin;
  const slope = Math.max(-3.5, Math.min(3.5, rawSlope * 0.7));
  const projected = Math.round(Math.max(40, Math.min(400, curr.value + slope * 30)));
  const delta = projected - curr.value;
  const dir = delta >= 8 ? "up" : delta <= -8 ? "down" : "flat";
  const arrow = dir === "up" ? "↗" : dir === "down" ? "↘" : "→";
  return { projected, delta, dir, arrow, status: statusOf(projected), stale: (Date.now() - curr.timestamp) > 4 * 3600000 };
}

/* Dia modal 0–24h com média, mínimo, máximo e contagem por hora */
function modalDay(records, days=30){
  const byHour=Array.from({length:24},()=>[]);
  since(records,days).forEach(r=>{
    const h=new Date(r.timestamp).getHours();
    if(h>=0&&h<24) byHour[h].push(r.value);
  });
  return byHour.map((vals,h)=>{
    if(!vals.length) return null;
    const avg=vals.reduce((a,b)=>a+b,0)/vals.length;
    return { x:h, y:avg, min:Math.min(...vals), max:Math.max(...vals), n:vals.length };
  }).filter(Boolean);
}

/* Horários críticos: blocos de 3h com maior % fora do alvo */
function criticalBlocks(records, days=30){
  const blocks=Array.from({length:8},(_,i)=>({from:i*3,vals:[]}));
  since(records,days).forEach(r=>{
    const idx=Math.floor(new Date(r.timestamp).getHours()/3);
    if(blocks[idx]) blocks[idx].vals.push(r.value);
  });
  return blocks.map(b=>{
    if(b.vals.length<3) return null;
    const out=b.vals.filter(v=>v<70||v>180).length;
    if(out===0) return null;
    const avg=b.vals.reduce((a,c)=>a+c,0)/b.vals.length;
    return { ...b, n:b.vals.length, outPct:Math.round(100*out/b.vals.length), avg };
  }).filter(Boolean).sort((a,b)=>b.outPct-a.outPct).slice(0,3);
}

/* Resumo semanal editorial numerado (últimos 7d vs 7d anteriores) */
function weeklyDigest(records){
  const curList = since(records, 7);
  const cur = stats(curList);
  if(!cur) return null;
  const prev = stats(betweenDays(records, 13, 6));
  const tirDelta = prev ? cur.tir - prev.tir : null;
  const crit = criticalBlocks(records, 7)[0] || criticalBlocks(records, 14)[0] || null;
  return { cur, prev, tirDelta, crit, streakDays: streak(records) };
}

function doseFor(s, glucose, carbs){
  const correction=glucose>s.target?(glucose-s.target)/Math.max(.1,s.sensitivity):0;
  const food=Math.max(0,carbs)/Math.max(.1,s.carbRatio);
  const step=s.roundStep>0?s.roundStep:.5;
  const suggested=Math.max(0,Math.round((correction+food)/step)*step);
  return {correction,food,suggested};
}

export { statusOf, contextForHour, since, stats, streak, last7Days, forecast30m, modalDay, criticalBlocks, weeklyDigest, doseFor };
