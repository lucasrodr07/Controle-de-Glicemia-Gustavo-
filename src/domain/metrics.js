/* Métricas clínicas puras (sem DOM, sem Firebase) com faixa-alvo personalizável.
   Qualquer alteração em targetLow / targetHigh / veryHigh reflete automaticamente
   em cores, Tempo no Alvo (TIR), gráficos, modo hipo, horários críticos e relatório. */
import { isoDay } from "./utils.js";

const DEFAULT_RANGE = Object.freeze({
  low: 70,
  high: 180,
  veryHigh: 250,
  severeLow: 54,
  tirGoal: 70
});

function normalizeRange(r = {}) {
  const low = Math.max(55, Math.min(110, Math.round(Number(r.low ?? DEFAULT_RANGE.low) || 70)));
  const high = Math.max(low + 20, Math.min(260, Math.round(Number(r.high ?? DEFAULT_RANGE.high) || 180)));
  const veryHigh = Math.max(high + 20, Math.min(350, Math.round(Number(r.veryHigh ?? DEFAULT_RANGE.veryHigh) || 250)));
  const severeLow = Math.max(40, Math.min(54, low - 12));
  const tirGoal = Math.max(40, Math.min(95, Math.round(Number(r.tirGoal ?? DEFAULT_RANGE.tirGoal) || 70)));
  return { low, high, veryHigh, severeLow, tirGoal };
}

function statusOf(v, rawRange = DEFAULT_RANGE) {
  const rg = normalizeRange(rawRange);
  if (v < rg.severeLow) {
    return {
      key: "severe",
      label: "Hipo grave",
      calm: "Maré muito baixa",
      short: "Hipo grave",
      table: "Hipo grave",
      color: "var(--state-low)",
      hex: "#D9383A",
      rgb: "217,56,58"
    };
  }
  if (v < rg.low) {
    return {
      key: "low",
      label: "Hipoglicemia",
      calm: "Maré baixa",
      short: "Abaixo do alvo",
      table: "Baixa",
      color: "var(--state-low)",
      hex: "#D9383A",
      rgb: "217,56,58"
    };
  }
  if (v <= rg.high) {
    return {
      key: "target",
      label: "No alvo",
      calm: "Maré calma",
      short: "No alvo",
      table: "Alvo",
      color: "var(--state-ok)",
      hex: "#1C8C73",
      rgb: "28,140,115"
    };
  }
  if (v <= rg.veryHigh) {
    return {
      key: "high",
      label: "Acima do alvo",
      calm: "Maré alta",
      short: "Acima do alvo",
      table: "Alta",
      color: "var(--state-high)",
      hex: "#C9821E",
      rgb: "201,130,30"
    };
  }
  return {
    key: "veryHigh",
    label: "Muito alta",
    calm: "Maré muito alta",
    short: "Muito alta",
    table: "Muito alta",
    color: "var(--state-peak)",
    hex: "#C9522B",
    rgb: "201,82,43"
  };
}

function contextForHour(h) {
  if (h < 5) return "Madrugada";
  if (h < 8) return "Jejum";
  if (h < 10) return "Depois do café";
  if (h < 12) return "Antes do almoço";
  if (h < 15) return "Depois do almoço";
  if (h < 19) return "Antes do jantar";
  if (h < 22) return "Depois do jantar";
  return "Antes de dormir";
}

function since(records, days) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return records.filter(r => r.timestamp >= start.getTime() && r.timestamp <= Date.now() + 60000);
}

function betweenDays(records, daysAgoStart, daysAgoEnd) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - daysAgoStart);
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() - daysAgoEnd);
  return records.filter(r => r.timestamp >= start.getTime() && r.timestamp < end.getTime());
}

function stats(list, rawRange = DEFAULT_RANGE) {
  if (!list.length) return null;
  const rg = normalizeRange(rawRange);
  const vals = list.map(r => r.value);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / vals.length);
  const pct = f => Math.round((100 * vals.filter(f).length) / vals.length);
  const daysSet = new Set(list.map(r => r.date).filter(Boolean));
  return {
    n: vals.length,
    avg,
    sd,
    cv: avg ? (100 * sd) / avg : 0,
    gmi: 3.31 + 0.02392 * avg,
    veryLow: pct(v => v < rg.severeLow),
    low: pct(v => v >= rg.severeLow && v < rg.low),
    tir: pct(v => v >= rg.low && v <= rg.high),
    high: pct(v => v > rg.high && v <= rg.veryHigh),
    veryHigh: pct(v => v > rg.veryHigh),
    severeHypo: vals.filter(v => v < rg.severeLow).length,
    hypo: vals.filter(v => v < rg.low).length,
    peaks: vals.filter(v => v > rg.veryHigh).length,
    min: Math.min(...vals),
    max: Math.max(...vals),
    perDay: daysSet.size ? vals.length / daysSet.size : vals.length,
    range: rg
  };
}

function streak(records) {
  const days = new Set(records.map(r => r.date));
  let n = 0;
  const d = new Date();
  if (!days.has(isoDay(d))) d.setDate(d.getDate() - 1);
  while (days.has(isoDay(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

function last7Days(records) {
  const counts = new Map();
  records.forEach(r => {
    if (r.date) counts.set(r.date, (counts.get(r.date) || 0) + 1);
  });
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = isoDay(d);
    out.push({ date: key, count: counts.get(key) || 0, isToday: i === 0 });
  }
  return out;
}

function forecast30m(records, rawRange = DEFAULT_RANGE) {
  if (records.length < 2) return null;
  const curr = records[0], prev = records[1];
  const dtMin = (curr.timestamp - prev.timestamp) / 60000;
  if (dtMin < 10 || dtMin > 240) return null;
  const rawSlope = (curr.value - prev.value) / dtMin;
  const slope = Math.max(-3.5, Math.min(3.5, rawSlope * 0.7));
  const projected = Math.round(Math.max(40, Math.min(400, curr.value + slope * 30)));
  const delta = projected - curr.value;
  const dir = delta >= 8 ? "up" : delta <= -8 ? "down" : "flat";
  const arrow = dir === "up" ? "↗" : dir === "down" ? "↘" : "→";
  return {
    projected,
    delta,
    dir,
    arrow,
    status: statusOf(projected, rawRange),
    stale: Date.now() - curr.timestamp > 4 * 3600000
  };
}

function modalDay(records, days = 30) {
  const byHour = Array.from({ length: 24 }, () => []);
  since(records, days).forEach(r => {
    const h = new Date(r.timestamp).getHours();
    if (h >= 0 && h < 24) byHour[h].push(r.value);
  });
  return byHour
    .map((vals, h) => {
      if (!vals.length) return null;
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      return { x: h, y: avg, min: Math.min(...vals), max: Math.max(...vals), n: vals.length };
    })
    .filter(Boolean);
}

function criticalBlocks(records, days = 30, rawRange = DEFAULT_RANGE) {
  const rg = normalizeRange(rawRange);
  const blocks = Array.from({ length: 8 }, (_, i) => ({ from: i * 3, vals: [] }));
  since(records, days).forEach(r => {
    const idx = Math.floor(new Date(r.timestamp).getHours() / 3);
    if (blocks[idx]) blocks[idx].vals.push(r.value);
  });
  return blocks
    .map(b => {
      if (b.vals.length < 3) return null;
      const out = b.vals.filter(v => v < rg.low || v > rg.high).length;
      if (out === 0) return null;
      const avg = b.vals.reduce((a, c) => a + c, 0) / b.vals.length;
      return { ...b, n: b.vals.length, outPct: Math.round((100 * out) / b.vals.length), avg };
    })
    .filter(Boolean)
    .sort((a, b) => b.outPct - a.outPct)
    .slice(0, 3);
}

function weeklyDigest(records, rawRange = DEFAULT_RANGE) {
  const curList = since(records, 7);
  const cur = stats(curList, rawRange);
  if (!cur) return null;
  const prev = stats(betweenDays(records, 13, 6), rawRange);
  const tirDelta = prev ? cur.tir - prev.tir : null;
  const crit = criticalBlocks(records, 7, rawRange)[0] || criticalBlocks(records, 14, rawRange)[0] || null;
  return { cur, prev, tirDelta, crit, streakDays: streak(records) };
}

function doseFor(s, glucose, carbs) {
  const correction = glucose > s.target ? (glucose - s.target) / Math.max(0.1, s.sensitivity) : 0;
  const food = Math.max(0, carbs) / Math.max(0.1, s.carbRatio);
  const step = s.roundStep > 0 ? s.roundStep : 0.5;
  const suggested = Math.max(0, Math.round((correction + food) / step) * step);
  return { correction, food, suggested };
}

/* Mapeamento físico de glicemia -> nível da maré (0.14 = maré rasa .. 0.86 = maré cheia) */
function tideLevelFor(value, rawRange = DEFAULT_RANGE) {
  if (value == null || !Number.isFinite(Number(value))) return 0.48;
  const rg = normalizeRange(rawRange);
  if (value <= rg.low) {
    const t = Math.max(0, (value - 40) / Math.max(10, rg.low - 40));
    return 0.16 + t * 0.14;
  }
  if (value <= rg.high) {
    const t = (value - rg.low) / Math.max(10, rg.high - rg.low);
    return 0.34 + t * 0.28;
  }
  const t = Math.min(1, (value - rg.high) / Math.max(20, rg.veryHigh + 50 - rg.high));
  return 0.64 + t * 0.22;
}

export {
  DEFAULT_RANGE,
  normalizeRange,
  statusOf,
  contextForHour,
  since,
  stats,
  streak,
  last7Days,
  forecast30m,
  modalDay,
  criticalBlocks,
  weeklyDigest,
  doseFor,
  tideLevelFor
};
