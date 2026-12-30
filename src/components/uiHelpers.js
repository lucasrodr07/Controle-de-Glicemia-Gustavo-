/* Utilitários de UI compartilhados: toast, háptico, sinal sonoro, sheets,
   confirmação tátil, scrub de gráficos e linhas do diário com tags e modo discreto. */
import { $, $$, esc, fmt, formatGlucose, dateShort } from "../domain/utils.js";
import { statusOf } from "../domain/metrics.js";
import { state, currentRange, getTagsForRecord, isMasked } from "../state/store.js";

const vib = pattern => {
  if (navigator.vibrate) try { navigator.vibrate(pattern); } catch {}
};

function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.2;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.13, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch {}
}

function toast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 3200);
}

let onSheetChangeCb = null;
function setSheetChangeListener(cb) {
  onSheetChangeCb = cb;
}

function openSheet(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add("open");
  el.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  onSheetChangeCb?.(true);
}

function closeSheets() {
  $$(".sheet-wrap").forEach(el => {
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  });
  document.body.style.overflow = "";
  onSheetChangeCb?.(false);
}

let pendingConfirm = null;
function initConfirmSheet() {
  $$("[data-close]").forEach(el => el.addEventListener("click", closeSheets));
  const okBtn = $("#btn-confirm-ok");
  if (okBtn) {
    okBtn.onclick = async () => {
      const fn = pendingConfirm;
      pendingConfirm = null;
      closeSheets();
      if (fn) await fn();
    };
  }
}

function askConfirm(title, message, okLabel, onOk, danger = true) {
  $("#confirm-title").textContent = title || "Confirmar";
  $("#confirm-msg").textContent = message;
  const okBtn = $("#btn-confirm-ok");
  okBtn.textContent = okLabel || "Confirmar";
  okBtn.classList.toggle("danger", !!danger);
  pendingConfirm = onOk;
  openSheet("#sheet-confirm");
}

function tirParts(st) {
  const rg = st.range;
  const unit = state.prefs.unit;
  return [
    [st.veryLow + st.low, "#D9383A", `< ${formatGlucose(rg.low, unit)}`],
    [st.tir, "#1C8C73", `${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)}`],
    [st.high, "#C9821E", `${formatGlucose(rg.high, unit)}–${formatGlucose(rg.veryHigh, unit)}`],
    [st.veryHigh, "#C9522B", `> ${formatGlucose(rg.veryHigh, unit)}`]
  ];
}

function tirBarHTML(st) {
  return tirParts(st)
    .filter(p => p[0] > 0)
    .map(p => `<i style="width:${p[0]}%;background:${p[1]}"></i>`)
    .join("");
}

function tirLegendHTML(st) {
  return tirParts(st)
    .map(p => `<div><i style="background:${p[1]}"></i><b>${p[0]}%</b><span>${p[2]}</span></div>`)
    .join("");
}

/* Scrub tátil nos gráficos de ondas SVG */
function bindChartScrub(boxId, hudId, points, defaultText, formatPoint) {
  const box = $(boxId), hud = $(hudId);
  if (!box || !hud) return;
  const svg = box.querySelector("svg.mare-svg");
  hud.textContent = defaultText;
  hud.classList.remove("inspecting");
  if (!svg || points.length < 2) return;

  const cross = svg.querySelector(".ch-crosshair");
  const vx = svg.querySelector(".ch-vx");
  const ring = svg.querySelector(".ch-ring");
  const dot = svg.querySelector(".ch-dot");
  const circles = [...svg.querySelectorAll("circle[data-idx]")];
  if (!cross || !circles.length) return;

  const W = Number(svg.dataset.w), PL = Number(svg.dataset.pl), PR = Number(svg.dataset.pr);
  const coords = circles.map(c => ({ cx: Number(c.getAttribute("cx")), cy: Number(c.getAttribute("cy")) }));
  const rg = currentRange();
  let active = false, lastIdx = -1;

  function pick(clientX) {
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(PL, Math.min(W - PR, sx));
    let best = 0, bestD = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].cx - clamped);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best === lastIdx) return;
    lastIdx = best;
    const { cx, cy } = coords[best];
    const p = points[best];
    const st = statusOf(p.y, rg);
    cross.style.display = "";
    vx.setAttribute("x1", cx);
    vx.setAttribute("x2", cx);
    vx.setAttribute("stroke", st.hex);
    ring.setAttribute("cx", cx);
    ring.setAttribute("cy", cy);
    ring.setAttribute("stroke", st.hex);
    dot.setAttribute("cx", cx);
    dot.setAttribute("cy", cy);
    dot.setAttribute("fill", st.hex);
    hud.classList.add("inspecting");
    hud.innerHTML = formatPoint(p, st);
    vib(4);
  }

  function clear() {
    if (!active) return;
    active = false;
    lastIdx = -1;
    cross.style.display = "none";
    hud.classList.remove("inspecting");
    hud.textContent = defaultText;
  }

  svg.addEventListener("pointerdown", e => {
    active = true;
    svg.setPointerCapture?.(e.pointerId);
    pick(e.clientX);
  });
  svg.addEventListener("pointermove", e => {
    if (active || e.pointerType === "mouse") {
      if (e.pointerType === "mouse") active = true;
      pick(e.clientX);
    }
  });
  svg.addEventListener("pointerup", clear);
  svg.addEventListener("pointercancel", clear);
  svg.addEventListener("pointerleave", clear);
}

/* Linha orgânica do diário com suporte a tags coloridas e toque-para-revelar (modo discreto) */
function recordRowHTML(r, withActs = true, showDate = false) {
  const rg = currentRange();
  const unit = state.prefs.unit;
  const st = statusOf(r.value, rg);
  const masked = isMasked(`rec-${r.id}`);
  const tags = getTagsForRecord(r.id);

  const metaParts = [];
  if (!masked) {
    if (r.carbs) metaParts.push(`${fmt(r.carbs)}g carb`);
    if (r.insulin_applied) metaParts.push(`${fmt(r.insulin_applied, 1)} U`);
  }

  const tagPills = tags.map(t =>
    `<span class="tag-pill"><i style="background:${esc(t.color)}"></i>${esc(t.name)}</span>`
  ).join("");

  const valText = masked ? "•••" : formatGlucose(r.value, unit);
  const dotColor = masked ? "var(--ink-3)" : st.hex;
  const valColor = masked ? "var(--ink-2)" : (r.value < rg.low ? "var(--state-low)" : r.value > rg.veryHigh ? "var(--state-peak)" : "var(--ink)");

  return `<div class="log-row ${masked ? "is-masked" : ""}" ${state.prefs.discreet ? `data-reveal="rec-${r.id}"` : ""}>
    <span class="log-dot" style="background:${dotColor}"></span>
    <span class="log-time">${esc(r.time || "—")}${showDate ? `<small>${dateShort(r.date)}</small>` : ""}</span>
    <div class="log-main">
      <span class="log-state">${masked ? "Toque para ver" : esc(st.label)}${metaParts.length ? ` · ${metaParts.join(" · ")}` : ""}</span>
      ${tagPills ? `<div class="log-tags">${tagPills}</div>` : ""}
    </div>
    <div class="log-val" style="color:${valColor}">
      <span>${valText}</span>
      <small>${esc(unit)}</small>
    </div>
    ${withActs ? `<div class="row-acts">
      <button type="button" class="mini-btn" data-edit="${r.id}" aria-label="Editar leitura"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
      <button type="button" class="mini-btn" data-del="${r.id}" aria-label="Excluir leitura"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
    </div>` : ""}
  </div>`;
}

export {
  vib,
  playChime,
  toast,
  setSheetChangeListener,
  openSheet,
  closeSheets,
  initConfirmSheet,
  askConfirm,
  tirBarHTML,
  tirLegendHTML,
  bindChartScrub,
  recordRowHTML
};
