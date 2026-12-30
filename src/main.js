/* Ponto de entrada MARÉ (Vite):
   Estilos modulares, oceano físico em Canvas, personalização persistida,
   tempo real do Firestore, PWA offline (vite-plugin-pwa) e todas as vistas. */
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/report.css";

import { registerSW } from "virtual:pwa-register";
import { db, deleteDoc, doc } from "./services/firebase.js";
import { state, updatePrefs, toggleReveal, subscribe } from "./state/store.js";
import { applyPreferencesToDOM } from "./state/preferences.js";
import { $, $$ } from "./domain/utils.js";
import { createOceanCanvas } from "./components/oceanCanvas.js";
import { renderHome, initHomeControls } from "./components/homeView.js";
import { renderAnalyses, initAnalysesControls } from "./components/analysesView.js";
import { renderReport, initReportControls } from "./components/reportView.js";
import { openRegisterSheet, initRegisterSheet } from "./components/registerSheet.js";
import { initSettingsSheet } from "./components/settingsSheet.js";
import { openGrowthSheet, openA1cSheet, initModalSheets } from "./components/modalSheets.js";
import { initConfirmSheet, askConfirm, setSheetChangeListener, vib, toast } from "./components/uiHelpers.js";

/* 1. Aplica tema, cor do oceano, fonte, tamanho e modo discreto antes do primeiro paint */
applyPreferencesToDOM(state.prefs);

/* 2. Instancia o oceano vivo em Canvas */
const ocean = createOceanCanvas($("#ocean-canvas"));

function updateTodayLabel() {
  const el = $("#today-label");
  if (!el) return;
  const txt = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long", day: "numeric", month: "long"
  }).format(new Date());
  el.textContent = txt.charAt(0).toUpperCase() + txt.slice(1);
}
updateTodayLabel();

function syncOnline() {
  const offline = !navigator.onLine;
  $("#offline-banner").classList.toggle("show", offline);
  const el = $("#sync-state");
  if (el) {
    el.classList.toggle("off", offline);
    el.innerHTML = `<i class="sync-dot"></i><span>${offline ? "Offline" : "Sincronizado"}</span>`;
  }
}
addEventListener("online", syncOnline);
addEventListener("offline", syncOnline);
syncOnline();

/* 3. Render centralizado */
function renderAll() {
  renderHome(ocean, () => openRegisterSheet());
  renderAnalyses();
  renderReport();
}

/* 4. Pausa o oceano quando fora da aba Hoje ou com sheet aberta (economia de bateria no celular) */
let sheetOpen = false;
function syncOceanActive() {
  ocean.setActive(state.activeTab === "hoje" && !sheetOpen);
}
setSheetChangeListener(isOpen => {
  sheetOpen = isOpen;
  syncOceanActive();
});

/* 5. Navegação entre abas */
function showTab(name) {
  state.activeTab = name;
  $$("nav.dock button[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === `tab-${name}`));
  syncOceanActive();
  if (name === "hoje") ocean.resize();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

$$("nav.dock button[data-tab]").forEach(b => {
  b.onclick = e => {
    if (e.detail > 0) b.blur();
    vib(6);
    showTab(b.dataset.tab);
  };
});

$("#fab").onclick = () => {
  vib(8);
  openRegisterSheet();
};

/* Botão rápido de Modo Discreto no topo */
$("#btn-discreet").onclick = () => {
  state.revealedKeys.clear();
  const next = !state.prefs.discreet;
  updatePrefs({ discreet: next });
  vib(8);
  renderAll();
  toast(next ? "Modo discreto ativado. Toque nos valores para revelar." : "Modo discreto desativado.");
};

/* Toque-para-revelar no Hero e nas linhas/resumo quando Modo Discreto está ativo */
$("#hero-reading-tap").onclick = () => {
  if (!state.prefs.discreet) return;
  vib(6);
  toggleReveal("hero", renderAll, 6000);
};

$("#home-curve-chamber").onclick = e => {
  if (!state.prefs.discreet || state.revealedKeys.has("home-curve")) return;
  if (e.target.closest("button")) return;
  vib(6);
  toggleReveal("home-curve", renderAll, 8000);
};

$("#analyses-reveal-zone").onclick = e => {
  if (!state.prefs.discreet) return;
  if (e.target.closest("button")) return;
  vib(6);
  toggleReveal("analyses", renderAll, 8000);
};

/* Delegação de ações nas listas (editar, excluir, revelar linha) */
document.addEventListener("click", e => {
  const act = e.target.closest("[data-edit],[data-del],[data-edit-growth],[data-del-growth],[data-edit-a1c],[data-del-a1c]");
  if (act) {
    const find = (list, id) => list.find(r => r.id === id);
    if (act.dataset.edit) return openRegisterSheet(find(state.records, act.dataset.edit));
    if (act.dataset.editGrowth) return openGrowthSheet(find(state.growth, act.dataset.editGrowth));
    if (act.dataset.editA1c) return openA1cSheet(find(state.a1c, act.dataset.editA1c));

    const del = (col, id, label) => {
      askConfirm("Confirmar exclusão", `Excluir ${label}? Essa ação não pode ser desfeita.`, "Excluir", async () => {
        try {
          await deleteDoc(doc(db, col, id));
          vib(12);
          toast("Registro excluído.");
        } catch (err) {
          console.error(err);
          toast("Não foi possível excluir.");
        }
      }, true);
    };
    if (act.dataset.del) return del("glycemia_records", act.dataset.del, "esta leitura de glicemia");
    if (act.dataset.delGrowth) return del("anthropometrics_records", act.dataset.delGrowth, "esta medida de crescimento");
    if (act.dataset.delA1c) return del("hba1c_records", act.dataset.delA1c, "este exame de HbA1c");
  }

  const rev = e.target.closest("[data-reveal]");
  if (rev && state.prefs.discreet) {
    vib(5);
    toggleReveal(rev.dataset.reveal, renderAll, 6000);
  }
});

/* Acompanha tema do sistema se prefs.theme === "system" */
if (window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.prefs.theme === "system") {
      applyPreferencesToDOM(state.prefs);
      renderAll();
    }
  });
}

/* 6. Inicializa controles de todas as folhas e vistas */
initConfirmSheet();
initHomeControls(() => renderHome(ocean, () => openRegisterSheet()), () => openRegisterSheet());
initAnalysesControls(() => { showTab("relatorio"); setTimeout(() => window.print(), 350); });
initReportControls();
initRegisterSheet(renderAll);
initSettingsSheet(renderAll);
initModalSheets();

/* 7. Service Worker PWA (auto-update + offline) */
registerSW({ immediate: true });

/* Atalho de instalação (?registrar=1) */
if (new URLSearchParams(location.search).has("registrar")) {
  setTimeout(() => openRegisterSheet(), 320);
}

/* 8. Assinatura em tempo real do Firestore + atualização periódica do relógio */
subscribe(renderAll, err => {
  console.error(err);
  toast("Não foi possível carregar os registros.");
});

setInterval(() => {
  updateTodayLabel();
  if (state.records.length && state.activeTab === "hoje") {
    renderHome(ocean, () => openRegisterSheet());
  }
}, 60000);

renderAll();
