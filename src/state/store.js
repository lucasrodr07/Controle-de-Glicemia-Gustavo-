/* Estado central reativo do MARÉ + assinaturas em tempo real do Firestore.
   Mantém compatibilidade total com glycemia_app_settings e as 3 coleções intactas. */
import { glycemiaCol, growthCol, a1cCol, onSnapshot } from "../services/firebase.js";
import { num, tsOf } from "../domain/utils.js";
import {
  DEFAULT_PREFS,
  DEFAULT_TAGS,
  loadPrefs,
  savePrefs,
  loadTags,
  saveTags,
  loadRecordTags,
  saveRecordTags,
  applyPreferencesToDOM,
  getRangeFromPrefs
} from "./preferences.js";

const DEFAULT_SETTINGS = Object.freeze({
  target: 100,
  sensitivity: 25,
  carbRatio: 5,
  roundStep: 0.5,
  patientName: "Gustavo de Souza Rodrigues"
});

function loadDoseSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("glycemia_app_settings") || "{}") };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function persistDoseSettings() {
  try { localStorage.setItem("glycemia_app_settings", JSON.stringify(state.settings)); } catch {}
}

function loadHipoEndsAt() {
  try {
    const t = Number(localStorage.getItem("glycemia_hipo_ends_at") || 0);
    return t > Date.now() ? t : 0;
  } catch {
    return 0;
  }
}

function persistHipoEndsAt(ts) {
  try {
    if (ts > Date.now()) localStorage.setItem("glycemia_hipo_ends_at", String(ts));
    else localStorage.removeItem("glycemia_hipo_ends_at");
  } catch {}
}

const state = {
  records: [],
  growth: [],
  a1c: [],
  settings: loadDoseSettings(),
  prefs: loadPrefs(),
  tags: loadTags(),
  recordTags: loadRecordTags(),
  activeTab: "hoje",
  range: 30,
  reportRange: 30,
  homeCurveMode: "auto",
  historyFilter: "all",
  historyTagFilter: "",
  historyLimit: 60,
  editId: null,
  editGrowthId: null,
  editA1cId: null,
  entry: "",
  selectedTagIds: [],
  insulinTouched: false,
  hipoTimer: null,
  hipoEndsAt: loadHipoEndsAt(),
  synced: false,
  revealedKeys: new Set()
};

/* Sincroniza patientName se o usuário já tinha salvo nas settings antigas */
if (!localStorage.getItem("mare_preferences_v1") && state.settings.patientName) {
  state.prefs.patientName = state.settings.patientName;
  state.prefs.displayName = state.settings.patientName.split(/\s+/)[0] || "Gustavo";
}

const normRecord = (id, d) => ({
  id,
  ...d,
  value: num(d.value),
  date: d.date || "",
  time: d.time || "",
  timestamp: Number.isFinite(Number(d.timestamp)) ? Number(d.timestamp) : tsOf(d.date, d.time),
  carbs: d.carbs ?? d.carboidratos ?? null,
  insulin_applied: d.insulin_applied ?? d.insulina ?? null
});

const normGrowth = (id, d) => ({
  id,
  ...d,
  date: d.date || "",
  weight: num(d.weight ?? d.peso),
  height: num(d.height ?? d.altura),
  timestamp: Number(d.timestamp) || tsOf(d.date)
});

const normA1c = (id, d) => ({
  id,
  ...d,
  date: d.date || "",
  value: num(d.value ?? d.hba1c),
  timestamp: Number(d.timestamp) || tsOf(d.date)
});

function currentRange() {
  return getRangeFromPrefs(state.prefs);
}

function updatePrefs(patch) {
  Object.assign(state.prefs, patch);
  if (patch.patientName) {
    state.settings.patientName = patch.patientName;
    persistDoseSettings();
  }
  savePrefs(state.prefs);
  applyPreferencesToDOM(state.prefs);
}

function resetAllPreferences() {
  state.prefs = { ...DEFAULT_PREFS };
  state.settings = { ...DEFAULT_SETTINGS };
  state.tags = DEFAULT_TAGS.map(t => ({ ...t }));
  state.revealedKeys.clear();
  savePrefs(state.prefs);
  persistDoseSettings();
  saveTags(state.tags);
  applyPreferencesToDOM(state.prefs);
}

/* Tags CRUD (apenas localStorage — schema do Firestore 100% intacto) */
function getTagsForRecord(docId) {
  const ids = state.recordTags[docId];
  if (!Array.isArray(ids) || !ids.length) return [];
  const byId = new Map(state.tags.map(t => [t.id, t]));
  return ids.map(id => byId.get(id)).filter(Boolean);
}

function setTagsForRecord(docId, tagIds) {
  if (!docId) return;
  const clean = [...new Set((tagIds || []).filter(Boolean))];
  if (clean.length) state.recordTags[docId] = clean;
  else delete state.recordTags[docId];
  saveRecordTags(state.recordTags);
}

function createTag(name, color) {
  const clean = String(name || "").trim().slice(0, 26);
  if (!clean) return null;
  const tag = { id: `tag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, name: clean, color: color || "#1B7A78" };
  state.tags.push(tag);
  saveTags(state.tags);
  return tag;
}

function updateTag(id, name, color) {
  const tag = state.tags.find(t => t.id === id);
  if (!tag) return null;
  const clean = String(name || "").trim().slice(0, 26);
  if (clean) tag.name = clean;
  if (color) tag.color = color;
  saveTags(state.tags);
  return tag;
}

function deleteTag(id) {
  state.tags = state.tags.filter(t => t.id !== id);
  for (const docId of Object.keys(state.recordTags)) {
    const next = state.recordTags[docId].filter(tid => tid !== id);
    if (next.length) state.recordTags[docId] = next;
    else delete state.recordTags[docId];
  }
  if (state.historyTagFilter === id) state.historyTagFilter = "";
  saveTags(state.tags);
  saveRecordTags(state.recordTags);
}

/* Revelação temporária no Modo Discreto */
const revealTimers = new Map();
function toggleReveal(key, onUpdate, ms = 6000) {
  if (state.revealedKeys.has(key)) {
    state.revealedKeys.delete(key);
    clearTimeout(revealTimers.get(key));
    revealTimers.delete(key);
  } else {
    state.revealedKeys.add(key);
    clearTimeout(revealTimers.get(key));
    revealTimers.set(key, setTimeout(() => {
      state.revealedKeys.delete(key);
      revealTimers.delete(key);
      onUpdate();
    }, ms));
  }
  onUpdate();
}

function isMasked(key) {
  return !!state.prefs.discreet && !state.revealedKeys.has(key);
}

function subscribe(onChange, onError) {
  const sortDesc = list => list.sort((a, b) => b.timestamp - a.timestamp);
  onSnapshot(glycemiaCol, snap => {
    state.records = sortDesc(snap.docs.map(d => normRecord(d.id, d.data())));
    state.synced = true;
    onChange();
  }, onError);
  onSnapshot(growthCol, snap => {
    state.growth = sortDesc(snap.docs.map(d => normGrowth(d.id, d.data())));
    onChange();
  }, onError);
  onSnapshot(a1cCol, snap => {
    state.a1c = sortDesc(snap.docs.map(d => normA1c(d.id, d.data())));
    onChange();
  }, onError);
}

export {
  DEFAULT_SETTINGS,
  state,
  currentRange,
  persistDoseSettings,
  persistHipoEndsAt,
  updatePrefs,
  resetAllPreferences,
  getTagsForRecord,
  setTagsForRecord,
  createTag,
  updateTag,
  deleteTag,
  toggleReveal,
  isMasked,
  subscribe
};
