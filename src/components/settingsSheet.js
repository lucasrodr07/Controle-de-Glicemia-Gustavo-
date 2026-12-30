/* Tela de Ajustes & Personalização do MARÉ:
   Tema, 4 cores do oceano, família e tamanho de fonte, modo discreto,
   nome exibido/relatório, faixa-alvo personalizável, unidade, lembrete suave,
   CRUD completo de tags, parâmetros de dose e "Restaurar padrões". */
import { $, $$, esc, num } from "../domain/utils.js";
import { normalizeRange } from "../domain/metrics.js";
import {
  state,
  persistDoseSettings,
  updatePrefs,
  resetAllPreferences,
  createTag,
  updateTag,
  deleteTag
} from "../state/store.js";
import { OCEAN_PALETTES, TAG_SWATCHES } from "../state/preferences.js";
import { openSheet, closeSheets, askConfirm, vib, toast } from "./uiHelpers.js";

let editingTagId = null;
let selectedTagColor = TAG_SWATCHES[0];

function renderPaletteOptions(onChange) {
  const wrap = $("#set-palettes");
  if (!wrap) return;
  wrap.innerHTML = OCEAN_PALETTES.map(p => `
    <button type="button" class="pal-btn ${state.prefs.palette === p.id ? "active" : ""}" data-pal="${p.id}">
      <span class="pal-swatch" style="background:linear-gradient(135deg, ${p.swatch}, ${p.darkSwatch})"></span>
      <span><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></span>
    </button>
  `).join("");
  $$("#set-palettes button").forEach(b => {
    b.onclick = () => {
      updatePrefs({ palette: b.dataset.pal });
      vib(6);
      renderPaletteOptions(onChange);
      onChange();
    };
  });
}

function renderTagSwatches() {
  const wrap = $("#tag-swatches");
  if (!wrap) return;
  wrap.innerHTML = TAG_SWATCHES.map(c =>
    `<button type="button" class="swatch-dot ${selectedTagColor === c ? "active" : ""}" data-swatch="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`
  ).join("");
  $$("#tag-swatches button").forEach(b => {
    b.onclick = () => {
      selectedTagColor = b.dataset.swatch;
      vib(4);
      renderTagSwatches();
    };
  });
}

function renderTagManager(onChange) {
  const list = $("#set-tags-list");
  if (!list) return;
  if (!state.tags.length) {
    list.innerHTML = `<p class="set-empty">Nenhuma tag criada ainda. Adicione abaixo para marcar refeições, escola, exercícios ou sintomas.</p>`;
  } else {
    list.innerHTML = state.tags.map(t => `
      <div class="tag-mgr-row">
        <span class="tag-pill"><i style="background:${esc(t.color)}"></i>${esc(t.name)}</span>
        <div class="row-acts">
          <button type="button" class="mini-btn" data-tedit="${esc(t.id)}" aria-label="Editar tag"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
          <button type="button" class="mini-btn" data-tdel="${esc(t.id)}" aria-label="Excluir tag"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
        </div>
      </div>
    `).join("");
  }

  $$("#set-tags-list [data-tedit]").forEach(b => {
    b.onclick = () => {
      const tag = state.tags.find(t => t.id === b.dataset.tedit);
      if (!tag) return;
      editingTagId = tag.id;
      selectedTagColor = tag.color;
      $("#tag-name-input").value = tag.name;
      $("#btn-tag-submit").textContent = "Salvar tag";
      $("#btn-tag-cancel").hidden = false;
      renderTagSwatches();
      $("#tag-name-input").focus();
    };
  });

  $$("#set-tags-list [data-tdel]").forEach(b => {
    b.onclick = () => {
      const tag = state.tags.find(t => t.id === b.dataset.tdel);
      if (!tag) return;
      deleteTag(tag.id);
      if (editingTagId === tag.id) resetTagForm();
      vib(8);
      renderTagManager(onChange);
      onChange();
      toast(`Tag "${tag.name}" removida.`);
    };
  });
}

function resetTagForm() {
  editingTagId = null;
  selectedTagColor = TAG_SWATCHES[state.tags.length % TAG_SWATCHES.length];
  const inp = $("#tag-name-input");
  if (inp) inp.value = "";
  const sub = $("#btn-tag-submit");
  if (sub) sub.textContent = "Adicionar tag";
  const can = $("#btn-tag-cancel");
  if (can) can.hidden = true;
  renderTagSwatches();
}

function syncSettingsForm(onChange) {
  const p = state.prefs;
  const s = state.settings;

  $("#set-display-name").value = p.displayName || "Gustavo";
  $("#set-patient-name").value = p.patientName || s.patientName || "Gustavo de Souza Rodrigues";
  $("#set-discreet").checked = !!p.discreet;

  $$("#set-theme-seg button").forEach(b => b.classList.toggle("active", b.dataset.themeOpt === p.theme));
  $$("#set-font-seg button").forEach(b => b.classList.toggle("active", b.dataset.fontOpt === p.fontFamily));
  $$("#set-size-seg button").forEach(b => b.classList.toggle("active", b.dataset.sizeOpt === p.fontSize));
  $$("#set-unit-seg button").forEach(b => b.classList.toggle("active", b.dataset.unitOpt === p.unit));
  $$("#set-rem-seg button").forEach(b => b.classList.toggle("active", Number(b.dataset.remOpt) === Number(p.reminderHours)));

  $("#set-low").value = p.targetLow;
  $("#set-high").value = p.targetHigh;
  $("#set-vhigh").value = p.veryHigh;
  $("#set-tir-goal").value = p.tirGoal;
  $("#set-hypo-min").value = p.hypoMinutes;

  $("#s-target").value = s.target;
  $("#s-sens").value = s.sensitivity;
  $("#s-ratio").value = s.carbRatio;
  $("#s-step").value = s.roundStep;

  renderPaletteOptions(onChange);
  resetTagForm();
  renderTagManager(onChange);
}

export function openSettingsSheet(onChange) {
  syncSettingsForm(onChange);
  openSheet("#sheet-settings");
}

export function initSettingsSheet(onChange) {
  $("#btn-settings").onclick = () => {
    vib(6);
    openSettingsSheet(onChange);
  };

  /* Tema */
  $$("#set-theme-seg button").forEach(b => {
    b.onclick = () => {
      updatePrefs({ theme: b.dataset.themeOpt });
      $$("#set-theme-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      onChange();
    };
  });

  /* Família de fonte */
  $$("#set-font-seg button").forEach(b => {
    b.onclick = () => {
      updatePrefs({ fontFamily: b.dataset.fontOpt });
      $$("#set-font-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      onChange();
    };
  });

  /* Tamanho da fonte */
  $$("#set-size-seg button").forEach(b => {
    b.onclick = () => {
      updatePrefs({ fontSize: b.dataset.sizeOpt });
      $$("#set-size-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      onChange();
    };
  });

  /* Unidade de exibição */
  $$("#set-unit-seg button").forEach(b => {
    b.onclick = () => {
      updatePrefs({ unit: b.dataset.unitOpt });
      $$("#set-unit-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      onChange();
    };
  });

  /* Lembrete suave */
  $$("#set-rem-seg button").forEach(b => {
    b.onclick = () => {
      updatePrefs({ reminderHours: Number(b.dataset.remOpt) || 0 });
      $$("#set-rem-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      onChange();
    };
  });

  /* Modo discreto */
  $("#set-discreet").addEventListener("change", e => {
    state.revealedKeys.clear();
    updatePrefs({ discreet: !!e.target.checked });
    vib(6);
    onChange();
  });

  /* CRUD de tags */
  $("#btn-tag-submit").onclick = () => {
    const name = $("#tag-name-input").value.trim();
    if (!name) return toast("Digite um nome para a tag.");
    if (editingTagId) {
      updateTag(editingTagId, name, selectedTagColor);
      toast("Tag atualizada.");
    } else {
      createTag(name, selectedTagColor);
      toast(`Tag "${name}" criada.`);
    }
    vib(8);
    resetTagForm();
    renderTagManager(onChange);
    onChange();
  };

  $("#btn-tag-cancel").onclick = () => resetTagForm();

  /* Salvar nomes, faixa-alvo e parâmetros de dose */
  $("#btn-save-settings").onclick = () => {
    const displayName = $("#set-display-name").value.trim() || "Gustavo";
    const patientName = $("#set-patient-name").value.trim() || displayName;

    const rawLow = num($("#set-low").value, 70);
    const rawHigh = num($("#set-high").value, 180);
    const rawVHigh = num($("#set-vhigh").value, 250);
    if (rawHigh <= rawLow + 10) {
      return toast("O limite alto precisa ser maior que o limite baixo.");
    }
    const rg = normalizeRange({
      low: rawLow,
      high: rawHigh,
      veryHigh: Math.max(rawVHigh, rawHigh + 20),
      tirGoal: num($("#set-tir-goal").value, 70)
    });
    const hypoMinutes = Math.max(5, Math.min(30, Math.round(num($("#set-hypo-min").value, 15))));

    const nextDose = {
      target: num($("#s-target").value),
      sensitivity: num($("#s-sens").value),
      carbRatio: num($("#s-ratio").value),
      roundStep: num($("#s-step").value)
    };
    if (Object.values(nextDose).some(v => v <= 0)) {
      return toast("Os parâmetros de dose precisam ser maiores que zero.");
    }

    Object.assign(state.settings, nextDose, { patientName });
    persistDoseSettings();

    updatePrefs({
      displayName,
      patientName,
      targetLow: rg.low,
      targetHigh: rg.high,
      veryHigh: rg.veryHigh,
      tirGoal: rg.tirGoal,
      hypoMinutes
    });

    closeSheets();
    onChange();
    vib([10, 30, 10]);
    toast("Personalizações salvas neste aparelho.");
  };

  /* Restaurar padrões */
  $("#btn-reset-prefs").onclick = () => {
    askConfirm(
      "Restaurar padrões",
      "Todas as personalizações (tema, cores, fonte, faixa-alvo 70–180, tags e parâmetros de dose) voltarão ao padrão. Seus dados no Firebase permanecem intactos.",
      "Restaurar",
      () => {
        resetAllPreferences();
        onChange();
        vib(12);
        toast("Padrões restaurados.");
      },
      false
    );
  };
}
