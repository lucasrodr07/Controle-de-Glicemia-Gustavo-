/* Modo Hipo imediato e claro (0ms, sem animação de atraso).
   Respeita targetLow e hypoMinutes personalizáveis + cronômetro persistente. */
import { $, esc, formatGlucose } from "../domain/utils.js";
import { state, currentRange, persistHipoEndsAt } from "../state/store.js";
import { vib, playChime, toast } from "./uiHelpers.js";

export function renderHypoBanner(latest, onMeasureNow) {
  const slot = $("#hipo-slot");
  if (!slot) return;
  const rg = currentRange();
  const unit = state.prefs.unit;
  const mins = state.prefs.hypoMinutes || 15;
  const recent = latest && latest.value < rg.low && (Date.now() - latest.timestamp) < 3 * 3600 * 1000;

  document.body.classList.toggle("is-hipo", !!recent);

  if (!recent) {
    slot.innerHTML = "";
    clearInterval(state.hipoTimer);
    state.hipoTimer = null;
    if (state.hipoEndsAt) {
      state.hipoEndsAt = 0;
      persistHipoEndsAt(0);
    }
    return;
  }

  const severe = latest.value < rg.severeLow;
  const lowTxt = formatGlucose(rg.low, unit);
  const valTxt = formatGlucose(latest.value, unit);

  if (!slot.querySelector(".hipo-card")) {
    slot.innerHTML = `<section class="hipo-card" role="alert" aria-live="assertive">
      <div class="hipo-top">
        <span class="hipo-badge"><i class="hipo-dot"></i>${severe ? "Hipoglicemia grave · Urgência" : "Hipoglicemia · Ação imediata"}</span>
        <span class="hipo-time">${esc(latest.time || "")}</span>
      </div>
      <div class="hipo-val">${valTxt}<small>${esc(unit)}</small></div>
      <div class="hipo-steps">
        <div class="hipo-step"><span>1</span><b>15g de carboidrato rápido</b></div>
        <div class="hipo-step"><span>2</span><b>Aguardar ${mins} minutos</b></div>
        <div class="hipo-step"><span>3</span><b>Medir de novo</b></div>
      </div>
      <p class="hipo-copy">Se continuar abaixo de ${lowTxt} ${esc(unit)}, repetir o protocolo. Seguir sempre a orientação da equipe que acompanha ${esc(state.prefs.displayName || "o Gustavo")}.</p>
      <div class="hipo-chrono">
        <button type="button" class="btn hipo-btn" id="btn-hipo-start">Iniciar cronômetro (${String(mins).padStart(2, "0")}:00)</button>
        <div class="hipo-progress" id="hipo-prog"></div>
      </div>
      <div class="hipo-actions">
        <button type="button" class="btn soft" id="btn-hipo-measure">Medir de novo agora</button>
        <button type="button" class="hipo-reset" id="btn-hipo-reset" hidden>Zerar</button>
      </div>
    </section>`;

    const startTimer = () => {
      state.hipoEndsAt = Date.now() + mins * 60 * 1000;
      persistHipoEndsAt(state.hipoEndsAt);
      clearInterval(state.hipoTimer);
      state.hipoTimer = setInterval(tickHipo, 500);
      tickHipo();
      vib([40, 30, 40]);
      toast(`Cronômetro de ${mins} min iniciado.`);
    };

    $("#btn-hipo-start").onclick = () => {
      if (state.hipoEndsAt > Date.now()) return;
      startTimer();
    };
    $("#btn-hipo-measure").onclick = () => onMeasureNow();
    $("#btn-hipo-reset").onclick = () => {
      clearInterval(state.hipoTimer);
      state.hipoTimer = null;
      state.hipoEndsAt = 0;
      persistHipoEndsAt(0);
      const btn = $("#btn-hipo-start"), prog = $("#hipo-prog"), rst = $("#btn-hipo-reset");
      if (btn) {
        btn.classList.remove("counting");
        btn.textContent = `Iniciar cronômetro (${String(mins).padStart(2, "0")}:00)`;
        btn.onclick = () => startTimer();
      }
      if (prog) prog.style.width = "0%";
      if (rst) rst.hidden = true;
    };

    if (state.hipoEndsAt > Date.now()) {
      clearInterval(state.hipoTimer);
      state.hipoTimer = setInterval(tickHipo, 500);
      tickHipo();
    }
  } else {
    const v = slot.querySelector(".hipo-val");
    if (v) v.innerHTML = `${valTxt}<small>${esc(unit)}</small>`;
  }

  function tickHipo() {
    const btn = $("#btn-hipo-start"), prog = $("#hipo-prog"), rst = $("#btn-hipo-reset");
    if (!btn) { clearInterval(state.hipoTimer); return; }
    const total = mins * 60 * 1000;
    const left = Math.max(0, state.hipoEndsAt - Date.now());
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    btn.classList.add("counting");
    btn.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    if (prog) prog.style.width = `${Math.min(100, ((total - left) / total) * 100).toFixed(1)}%`;
    if (rst) rst.hidden = false;
    if (left <= 0) {
      clearInterval(state.hipoTimer);
      state.hipoTimer = null;
      state.hipoEndsAt = 0;
      persistHipoEndsAt(0);
      btn.classList.remove("counting");
      btn.textContent = "Tempo concluído · Medir agora";
      btn.onclick = () => onMeasureNow();
      if (rst) rst.hidden = true;
      playChime();
      vib([50, 40, 50, 40, 100]);
      toast(`${mins} minutos concluídos. Hora de medir de novo.`);
    }
  }
}
