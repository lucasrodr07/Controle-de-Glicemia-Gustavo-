/* Utilidades puras: seletores curtos, números pt-BR, datas, unidades e saudações. */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const num = (v, f = 0) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : f;
};
const esc = v => String(v ?? "").replace(/[&<>'"]/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
}[c]));

const fmt = (v, d = 0) =>
  v === null || v === undefined || !Number.isFinite(Number(v))
    ? "—"
    : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

const MMOL_FACTOR = 18.0182;

function formatGlucose(mgdl, unit = "mg/dL") {
  if (mgdl === null || mgdl === undefined || !Number.isFinite(Number(mgdl))) return "—";
  if (unit === "mmol/L") return fmt(Number(mgdl) / MMOL_FACTOR, 1);
  return fmt(Math.round(Number(mgdl)), 0);
}

function toMgdl(inputVal, unit = "mg/dL") {
  const n = num(inputVal, 0);
  if (unit === "mmol/L") return Math.round(n * MMOL_FACTOR);
  return Math.round(n);
}

const isoDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const tsOf = (date, time = "00:00") => {
  const t = new Date(`${date}T${time || "00:00"}:00`).getTime();
  return Number.isFinite(t) ? t : Date.now();
};

const dateBR = s =>
  /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—";

const dateShort = s =>
  /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "—";

const MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function dayGroupLabel(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "—";
  if (iso === isoDay()) return "Hoje";
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === isoDay(y)) return "Ontem";
  const m = MONTHS_PT[Number(iso.slice(5, 7)) - 1] || "";
  return `${Number(iso.slice(8, 10))} de ${m}`;
}

function ago(ts) {
  const min = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h${min % 60 ? ` ${min % 60}min` : ""}`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

function spanLabel(ms) {
  const min = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60), r = min % 60;
  if (h < 24) return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function greetingForHour(h = new Date().getHours()) {
  if (h < 5) return "Boa madrugada";
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

function initialsOf(name = "Gustavo") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "M.";
  return `${parts[0][0].toUpperCase()}.`;
}

export {
  $, $$, num, esc, fmt, MMOL_FACTOR, formatGlucose, toMgdl,
  isoDay, tsOf, dateBR, dateShort, dayGroupLabel, ago, spanLabel,
  greetingForHour, initialsOf
};
