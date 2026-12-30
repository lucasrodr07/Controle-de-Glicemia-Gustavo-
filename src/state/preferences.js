/* Preferências do MARÉ e Tags personalizáveis — 100% persistidos no aparelho (localStorage).
   Nunca altera schema do Firebase: associações de tags ficam vinculadas ao doc.id localmente. */
import { DEFAULT_RANGE, normalizeRange } from "../domain/metrics.js";

const PREFS_KEY = "mare_preferences_v1";
const TAGS_KEY = "mare_custom_tags_v1";
const RECORD_TAGS_KEY = "mare_record_tags_v1";

const OCEAN_PALETTES = Object.freeze([
  { id: "atlantic", name: "Atlântico", swatch: "#1B7A78", darkSwatch: "#4BB8B2", desc: "Verde-mar profundo" },
  { id: "lagoon", name: "Lagoa", swatch: "#1D7FA3", darkSwatch: "#5CC2E0", desc: "Água clara e luz" },
  { id: "coral", name: "Areia & Coral", swatch: "#B56A4D", darkSwatch: "#DFA082", desc: "Costa quente" },
  { id: "abyss", name: "Abismo", swatch: "#315884", darkSwatch: "#75A6DC", desc: "Azul pelágico" }
]);

const TAG_SWATCHES = Object.freeze([
  "#1B7A78", "#2B6EA3", "#4F8A6B", "#C07A28",
  "#C45B47", "#7D6499", "#4E7D8C", "#8C735B"
]);

const DEFAULT_PREFS = Object.freeze({
  theme: "light",           /* "light" | "dark" | "system" */
  palette: "atlantic",      /* "atlantic" | "lagoon" | "coral" | "abyss" */
  fontFamily: "organic",    /* "organic" | "editorial" | "clean" */
  fontSize: "md",           /* "sm" | "md" | "lg" */
  discreet: false,
  displayName: "Gustavo",
  patientName: "Gustavo de Souza Rodrigues",
  unit: "mg/dL",            /* "mg/dL" | "mmol/L" */
  targetLow: DEFAULT_RANGE.low,
  targetHigh: DEFAULT_RANGE.high,
  veryHigh: DEFAULT_RANGE.veryHigh,
  tirGoal: DEFAULT_RANGE.tirGoal,
  hypoMinutes: 15,
  reminderHours: 0          /* 0 = desligado, 2 | 3 | 4 horas */
});

const DEFAULT_TAGS = Object.freeze([
  { id: "tag-jejum", name: "Jejum", color: "#1B7A78" },
  { id: "tag-refeicao", name: "Refeição", color: "#C07A28" },
  { id: "tag-exercicio", name: "Exercício", color: "#4F8A6B" },
  { id: "tag-escola", name: "Escola", color: "#2B6EA3" },
  { id: "tag-noite", name: "Antes de dormir", color: "#7D6499" }
]);

function safeJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function loadPrefs() {
  const saved = safeJSON(PREFS_KEY, {});
  const merged = { ...DEFAULT_PREFS, ...saved };
  const rg = normalizeRange({
    low: merged.targetLow,
    high: merged.targetHigh,
    veryHigh: merged.veryHigh,
    tirGoal: merged.tirGoal
  });
  return {
    ...merged,
    targetLow: rg.low,
    targetHigh: rg.high,
    veryHigh: rg.veryHigh,
    tirGoal: rg.tirGoal,
    hypoMinutes: Math.max(5, Math.min(30, Math.round(Number(merged.hypoMinutes) || 15))),
    reminderHours: [0, 2, 3, 4].includes(Number(merged.reminderHours)) ? Number(merged.reminderHours) : 0
  };
}

function savePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
}

function loadTags() {
  const saved = safeJSON(TAGS_KEY, null);
  if (Array.isArray(saved)) return saved.filter(t => t && t.id && t.name);
  return DEFAULT_TAGS.map(t => ({ ...t }));
}

function saveTags(tags) {
  try { localStorage.setItem(TAGS_KEY, JSON.stringify(tags)); } catch {}
}

function loadRecordTags() {
  const saved = safeJSON(RECORD_TAGS_KEY, {});
  return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
}

function saveRecordTags(map) {
  try { localStorage.setItem(RECORD_TAGS_KEY, JSON.stringify(map)); } catch {}
}

function resolveThemeMode(theme) {
  if (theme === "dark" || theme === "light") return theme;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyPreferencesToDOM(prefs) {
  const root = document.documentElement;
  const resolved = resolveThemeMode(prefs.theme);
  root.dataset.theme = resolved;
  root.dataset.palette = prefs.palette || "atlantic";
  root.dataset.font = prefs.fontFamily || "organic";
  root.dataset.size = prefs.fontSize || "md";
  root.classList.toggle("discreet-on", !!prefs.discreet);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", resolved === "dark" ? "#0B141A" : "#F4F6F4");
  }
}

function getRangeFromPrefs(prefs) {
  return normalizeRange({
    low: prefs.targetLow,
    high: prefs.targetHigh,
    veryHigh: prefs.veryHigh,
    tirGoal: prefs.tirGoal
  });
}

export {
  OCEAN_PALETTES,
  TAG_SWATCHES,
  DEFAULT_PREFS,
  DEFAULT_TAGS,
  loadPrefs,
  savePrefs,
  loadTags,
  saveTags,
  loadRecordTags,
  saveRecordTags,
  resolveThemeMode,
  applyPreferencesToDOM,
  getRangeFromPrefs
};
