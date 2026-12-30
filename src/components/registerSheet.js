/* Registro em segundos (zero-scroll no celular):
   Teclado tátil acolhedor, mini-faixa calibrada pela faixa-alvo do usuário,
   seletor rápido de tags personalizáveis (salvas localmente por doc.id),
   carboidratos, insulina e sugestão de dose. Schema glycemia_records 100% intacto! */
import { db, glycemiaCol, addDoc, updateDoc, doc } from "../services/firebase.js";
import { state, currentRange, getTagsForRecord, setTagsForRecord, createTag } from "../state/store.js";
import { TAG_SWATCHES } from "../state/preferences.js";
import { $, $$, num, esc, fmt, formatGlucose, toMgdl, isoDay, tsOf, dateShort } from "../domain/utils.js";
import { statusOf, doseFor } from "../domain/metrics.js";
import { openSheet, closeSheets, vib, toast } from "./uiHelpers.js";

const R_MIN = 40, R_MAX = 300;
const rPos = v => Math.max(0, Math.min(100, ((v - R_MIN) / (R_MAX - R_MIN)) * 100));

const BACKSPACE_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>`;

function updateDtLabel() {
  const d = $("#f-date").value, t = $("#f-time").value || "00:00";
  const prefix = d === isoDay() ? "Hoje" : dateShort(d);
  $("#reg-dt-label").textContent = `${prefix} · ${t}`;
}

function entryToMgdl() {
  if (!state.entry) return null;
  const val = toMgdl(state.entry, state.prefs.unit);
  return val > 0 ? val : null;
}

function refreshDose() {
  const mgdl = entryToMgdl() || 0;
  const carbs = num($("#f-carbs").value);
  const d = doseFor(state.settings, mgdl, carbs);
  $("#dose-sug").textContent = fmt(d.suggested, 1);
  $("#dose-detail").textContent =
    `Correção ${fmt(d.correction, 1)} U + refeição ${fmt(d.food, 1)} U · meta ${fmt(state.settings.target)} mg/dL, sensibilidade ${fmt(state.settings.sensitivity)}, ${fmt(state.settings.carbRatio)} g/U, passo ${fmt(state.settings.roundStep, 1)} U.`;
  if (!state.insulinTouched) $("#f-insulin").value = d.suggested || "";
  return d;
}

function renderTagChips() {
  const rail = $("#reg-tag-rail");
  if (!rail) return;
  const selected = new Set(state.selectedTagIds);
  rail.innerHTML =
    state.tags.map(t =>
      `<button type="button" class="reg-tag-chip ${selected.has(t.id) ? "active" : ""}" data-rtag="${esc(t.id)}"><i style="background:${esc(t.color)}"></i>${esc(t.name)}</button>`
    ).join("") +
    `<button type="button" class="reg-tag-chip add-tag-chip" id="btn-quick-tag">+ Tag</button>`;

  $$("#reg-tag-rail [data-rtag]").forEach(b => {
    b.onclick = () => {
      const id = b.dataset.rtag;
      if (state.selectedTagIds.includes(id)) {
        state.selectedTagIds = state.selectedTagIds.filter(x => x !== id);
      } else {
        state.selectedTagIds.push(id);
      }
      vib(6);
      renderTagChips();
    };
  });

  const addBtn = $("#btn-quick-tag");
  if (addBtn) {
    addBtn.onclick = () => {
      const box = $("#quick-tag-box");
      if (!box) return;
      box.hidden = !box.hidden;
      if (!box.hidden) $("#quick-tag-input").focus();
    };
  }
}

function buildKeypad() {
  const isMmol = state.prefs.unit === "mmol/L";
  const keys = isMmol
    ? ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"]
    : ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"];

  $("#keypad").innerHTML = keys.map(k =>
    `<button type="button" class="${/[0-9]/.test(k) ? "" : "fn"}" data-key="${k}" aria-label="${k === "⌫" ? "Apagar" : k === "C" ? "Limpar" : k === "," ? "Vírgula" : k}">${k === "⌫" ? BACKSPACE_SVG : k}</button>`
  ).join("");

  $$("#keypad button").forEach(b => {
    b.onclick = () => pressKey(b.dataset.key);
  });
}

function renderEntry() {
  const rg = currentRange();
  const unit = state.prefs.unit;
  const mgdl = entryToMgdl();

  $("#reg-unit").textContent = unit;
  $("#reg-num").textContent = state.entry ? state.entry : "—";

  const zone = $("#reg-mini-zone");
  if (zone) {
    zone.style.left = `${rPos(rg.low)}%`;
    zone.style.width = `${Math.max(4, rPos(rg.high) - rPos(rg.low))}%`;
  }

  const stEl = $("#reg-state"), needle = $("#reg-needle");
  if (mgdl === null) {
    stEl.textContent = "Digite o valor";
    stEl.style.color = "var(--ink-3)";
    needle.hidden = true;
  } else {
    const st = statusOf(mgdl, rg);
    stEl.textContent = st.label;
    stEl.style.color = st.color;
    needle.hidden = false;
    needle.style.left = `${rPos(mgdl)}%`;
    needle.style.background = st.hex;
  }

  $("#btn-save").disabled = !(mgdl > 0 && mgdl <= 1000);
  refreshDose();
}

function pressKey(k) {
  const isMmol = state.prefs.unit === "mmol/L";
  if (k === "C") {
    state.entry = "";
  } else if (k === "⌫") {
    state.entry = state.entry.slice(0, -1);
  } else if (k === "," && isMmol) {
    if (!state.entry.includes(",")) state.entry = (state.entry || "0") + ",";
  } else if (/[0-9]/.test(k)) {
    const maxLen = isMmol ? 4 : 4;
    if (state.entry.length < maxLen) {
      state.entry = (state.entry === "0" ? "" : state.entry) + k;
    }
  }
  vib(6);
  renderEntry();
}

export function openRegisterSheet(edit = null) {
  state.editId = edit?.id || null;
  state.insulinTouched = !!edit;
  const now = new Date();
  const unit = state.prefs.unit;

  state.entry = edit ? formatGlucose(edit.value, unit).replace(/\./g, "") : "";
  state.selectedTagIds = edit ? getTagsForRecord(edit.id).map(t => t.id) : [];

  $("#reg-title").textContent = edit ? "Editar leitura" : "Registrar";
  $("#f-carbs").value = edit?.carbs || "";
  $("#f-insulin").value = edit?.insulin_applied || "";
  $("#f-date").value = edit?.date || isoDay(now);
  $("#f-time").value = edit?.time || now.toTimeString().slice(0, 5);
  updateDtLabel();

  const showDt = !!edit;
  $("#reg-dt-drawer").hidden = !showDt;
  $("#btn-reg-dt").setAttribute("aria-expanded", String(showDt));
  $("#dose-drawer").hidden = true;
  $("#btn-dose-info").setAttribute("aria-expanded", "false");
  $("#quick-tag-box").hidden = true;
  $("#quick-tag-input").value = "";

  buildKeypad();
  renderTagChips();
  renderEntry();
  openSheet("#sheet-register");
}

export function initRegisterSheet(onAfterSave) {
  $("#btn-reg-dt").onclick = () => {
    const dr = $("#reg-dt-drawer"), btn = $("#btn-reg-dt");
    const open = dr.hidden;
    dr.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    vib(6);
  };
  $("#f-date").addEventListener("change", updateDtLabel);
  $("#f-time").addEventListener("change", updateDtLabel);

  $("#btn-dose-info").onclick = () => {
    const dr = $("#dose-drawer"), btn = $("#btn-dose-info");
    const open = dr.hidden;
    dr.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    vib(6);
  };

  $("#btn-quick-tag-save").onclick = () => {
    const inp = $("#quick-tag-input");
    const color = TAG_SWATCHES[state.tags.length % TAG_SWATCHES.length];
    const created = createTag(inp.value, color);
    if (!created) return toast("Digite um nome para a tag.");
    state.selectedTagIds.push(created.id);
    inp.value = "";
    $("#quick-tag-box").hidden = true;
    renderTagChips();
    onAfterSave?.();
    toast(`Tag "${created.name}" criada.`);
  };

  $("#f-carbs").addEventListener("input", refreshDose);
  $("#f-insulin").addEventListener("input", () => { state.insulinTouched = true; });
  $("#btn-use-dose").onclick = () => {
    state.insulinTouched = false;
    refreshDose();
    vib(8);
    toast("Sugestão aplicada. Confira antes de salvar.");
  };

  $("#btn-save").onclick = async () => {
    const value = entryToMgdl();
    const date = $("#f-date").value;
    const time = $("#f-time").value;
    const rg = currentRange();

    if (!(value > 0) || !date || !time) return toast("Confira valor, data e hora.");

    /* Schema Firestore glycemia_records 100% intacto (sempre em mg/dL) */
    const payload = {
      value,
      carbs: Math.max(0, num($("#f-carbs").value)),
      insulin_applied: Math.max(0, num($("#f-insulin").value)),
      date,
      time,
      timestamp: tsOf(date, time)
    };

    const btn = $("#btn-save");
    btn.disabled = true;
    btn.textContent = "Salvando…";
    try {
      let savedId = state.editId;
      if (state.editId) {
        await updateDoc(doc(db, "glycemia_records", state.editId), payload);
      } else {
        const ref = await addDoc(glycemiaCol, payload);
        savedId = ref.id;
      }
      /* Tags associadas localmente ao doc.id */
      setTagsForRecord(savedId, state.selectedTagIds);
      closeSheets();
      onAfterSave?.();
      vib(value < rg.low ? [40, 30, 40, 30, 80] : [10, 35, 10]);
      toast(value < rg.low ? "Salvo. Atenção ao protocolo de hipoglicemia." : "Leitura salva.");
    } catch (e) {
      console.error(e);
      toast("Não foi possível salvar. Confira a conexão.");
    }
    btn.disabled = false;
    btn.textContent = "Salvar leitura";
  };

  /* Suporte a teclado físico */
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") return closeSheets();
    if (!$("#sheet-register").classList.contains("open")) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); pressKey(e.key); }
    else if ((e.key === "," || e.key === ".") && state.prefs.unit === "mmol/L") { e.preventDefault(); pressKey(","); }
    else if (e.key === "Backspace") { e.preventDefault(); pressKey("⌫"); }
    else if (e.key === "Delete") { e.preventDefault(); pressKey("C"); }
    else if (e.key === "Enter" && !$("#btn-save").disabled) { e.preventDefault(); $("#btn-save").click(); }
  });
}
