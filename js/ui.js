/* Interface CALIBRE II — Telemetria Viva com Alma Editorial:
   Anel Tempo no Alvo + valor gigante centro, chips orbitais (insulina/refeição/previsão),
   régua faixa-alvo 40–300 tátil, mini-curva 3h/dia com scrub e tags de evento,
   resumo semanal editorial quente numerado, feed mono de eventos do corpo,
   modo hipo 0ms, teclado Braun ET66 e relatório A4 com número serifado monumental. */
import { db, glycemiaCol, growthCol, a1cCol, addDoc, updateDoc, deleteDoc, doc } from "./firebase.js";
import { state, CONTEXTS, persistSettings, persistHipoEndsAt } from "./store.js";
import { $, $$, num, esc, fmt, isoDay, tsOf, dateBR, dateShort, dayGroupLabel, ago, spanLabel } from "./utils.js";
import { statusOf, contextForHour, since, stats, streak, last7Days, forecast30m, modalDay, criticalBlocks, weeklyDigest, doseFor } from "./metrics.js";
import { tirRingSVG, lineChart } from "./charts.js";

const vib = pattern => { if (navigator.vibrate) try { navigator.vibrate(pattern); } catch {} };

function playChime(){
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    const ctx = new Ctx();
    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.36);
    });
  }catch{}
}

function toast(msg){
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 3200);
}

/* Odômetro mecânico curto (sem bounce) */
const counted = new WeakMap();
const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function countUp(el, target, suffix="", dec=0){
  if(!el || target == null || isNaN(target)) return;
  const from = counted.get(el) ?? target;
  counted.set(el, target);
  if(from === target || reduceMotion()){
    el.textContent = fmt(target, dec) + suffix;
    return;
  }
  const t0 = performance.now(), dur = 240;
  (function step(now){
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k, 4);
    const val = dec ? (from + (target - from) * e) : Math.round(from + (target - from) * e);
    el.textContent = fmt(val, dec) + suffix;
    if(k < 1 && counted.get(el) === target) requestAnimationFrame(step);
    else el.textContent = fmt(target, dec) + suffix;
  })(t0);
}

/* ==========================================================================
   RÉGUA FAIXA-ALVO 40–300 mg/dL (INTERATIVA COM RASTRO E SCRUB)
   ========================================================================== */
const R_MIN = 40, R_MAX = 300;
const rPos = v => Math.max(0, Math.min(100, (v - R_MIN) / (R_MAX - R_MIN) * 100));
const posToVal = pct => Math.round(R_MIN + Math.max(0, Math.min(1, pct)) * (R_MAX - R_MIN));

let recentTrailRecords = [];

(function buildRuler(){
  const ruler = $("#ruler"); if(!ruler) return;
  let html = `<div class="zone" style="left:${rPos(70)}%;width:${rPos(180)-rPos(70)}%"><span class="zone-tag">ALVO</span></div>`;
  for(let v = R_MIN; v <= R_MAX; v += 5){
    const edge = v === 70 || v === 180;
    const major = v % 50 === 0;
    const minor = v % 10 === 0;
    const cls = edge ? "major zone-edge" : major ? "major" : minor ? "minor" : "micro";
    html += `<i class="tick ${cls}" style="left:${rPos(v)}%"></i>`;
  }
  html += `<div class="trail-layer" id="ruler-trail"></div>`;
  html += `<div class="needle" id="ruler-needle" hidden></div>`;
  html += `<div class="probe-cursor" id="ruler-cursor"></div>`;
  ruler.innerHTML = html;

  const marks = [40, 70, 100, 150, 180, 250, 300];
  $$(".ruler-scale span").forEach((s, i) => { s.style.left = rPos(marks[i]) + "%"; });

  const probe = $("#ruler-probe"), cursor = $("#ruler-cursor");
  let dragging = false, lastDetent = null;

  function inspectAt(clientX){
    const rect = ruler.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const rawVal = posToVal(ratio);
    let snapRec = null, bestDist = 8;
    for(const r of recentTrailRecords){
      const d = Math.abs(r.value - rawVal);
      if(d < bestDist){ bestDist = d; snapRec = r; }
    }
    const v = snapRec ? snapRec.value : rawVal;
    const st = statusOf(v);
    cursor.classList.add("show");
    cursor.style.left = rPos(v) + "%";
    probe.classList.add("active");
    probe.textContent = snapRec
      ? `${fmt(snapRec.value)} mg/dL · ${snapRec.time || "—"} (${st.short})`
      : `${fmt(v)} mg/dL · ${st.short}`;
    const detent = snapRec ? `r-${snapRec.id}` : Math.floor(v / 10);
    if(detent !== lastDetent){ lastDetent = detent; vib(4); }
  }
  function stopInspect(){
    if(!dragging) return;
    dragging = false; lastDetent = null;
    cursor.classList.remove("show");
    probe.classList.remove("active");
    probe.textContent = "ALVO 70–180 mg/dL";
  }
  ruler.addEventListener("pointerdown", e => { dragging = true; ruler.setPointerCapture?.(e.pointerId); inspectAt(e.clientX); });
  ruler.addEventListener("pointermove", e => { if(dragging) inspectAt(e.clientX); });
  ruler.addEventListener("pointerup", stopInspect);
  ruler.addEventListener("pointercancel", stopInspect);
})();

function setNeedle(value, trail=[]){
  const n = $("#ruler-needle"), trailEl = $("#ruler-trail");
  recentTrailRecords = trail;
  if(trailEl){
    if(trail.length > 1){
      const prev = trail[1], curr = trail[0];
      const p1 = rPos(prev.value), p2 = rPos(curr.value);
      const left = Math.min(p1, p2), width = Math.abs(p2 - p1);
      const span = width > 0.5 ? `<div class="trail-span" style="left:${left}%;width:${width}%"></div>` : "";
      const pips = trail.slice(1).map((r, idx) => {
        const op = Math.max(0.24, 0.72 - idx * 0.14);
        return `<i class="ghost-pip" style="left:${rPos(r.value)}%;background:${statusOf(r.value).hex};opacity:${op}"></i>`;
      }).join("");
      trailEl.innerHTML = span + pips;
    } else {
      trailEl.innerHTML = "";
    }
  }
  if(!n) return;
  if(value == null){ n.hidden = true; return; }
  const st = statusOf(value);
  n.hidden = false;
  n.style.left = rPos(value) + "%";
  n.style.background = st.hex;
  n.style.color = st.hex;
}

/* ==========================================================================
   SCRUB TÁTIL PARA GRÁFICOS SVG (MINI-CURVA, TENDÊNCIA E DIA MODAL)
   ========================================================================== */
function bindChartScrub(boxId, hudId, points, defaultText, formatPoint){
  const box = $(boxId), hud = $(hudId);
  if(!box || !hud) return;
  const svg = box.querySelector("svg.calibre-svg");
  hud.textContent = defaultText;
  hud.classList.remove("inspecting");
  if(!svg || points.length < 2) return;

  const cross = svg.querySelector(".ch-crosshair");
  const vx = svg.querySelector(".ch-vx");
  const ring = svg.querySelector(".ch-ring");
  const dot = svg.querySelector(".ch-dot");
  const circles = [...svg.querySelectorAll("circle[data-idx]")];
  if(!cross || !circles.length) return;

  const W = Number(svg.dataset.w), PL = Number(svg.dataset.pl), PR = Number(svg.dataset.pr);
  const coords = circles.map(c => ({ cx: Number(c.getAttribute("cx")), cy: Number(c.getAttribute("cy")) }));
  let active = false, lastIdx = -1;

  function pick(clientX){
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(PL, Math.min(W - PR, sx));
    let best = 0, bestD = Infinity;
    for(let i = 0; i < coords.length; i++){
      const d = Math.abs(coords[i].cx - clamped);
      if(d < bestD){ bestD = d; best = i; }
    }
    if(best === lastIdx) return;
    lastIdx = best;
    const { cx, cy } = coords[best];
    const p = points[best];
    const st = statusOf(p.y);
    cross.style.display = "";
    vx.setAttribute("x1", cx); vx.setAttribute("x2", cx);
    vx.setAttribute("stroke", st.hex);
    ring.setAttribute("cx", cx); ring.setAttribute("cy", cy);
    ring.setAttribute("stroke", st.hex);
    dot.setAttribute("cx", cx); dot.setAttribute("cy", cy);
    dot.setAttribute("fill", st.hex);
    hud.classList.add("inspecting");
    hud.innerHTML = formatPoint(p, st);
    vib(4);
  }
  function clear(){
    if(!active) return;
    active = false; lastIdx = -1;
    cross.style.display = "none";
    hud.classList.remove("inspecting");
    hud.textContent = defaultText;
  }
  svg.addEventListener("pointerdown", e => { active = true; svg.setPointerCapture?.(e.pointerId); pick(e.clientX); });
  svg.addEventListener("pointermove", e => {
    if(active || e.pointerType === "mouse"){
      if(e.pointerType === "mouse") active = true;
      pick(e.clientX);
    }
  });
  svg.addEventListener("pointerup", clear);
  svg.addEventListener("pointercancel", clear);
  svg.addEventListener("pointerleave", clear);
}

/* ==========================================================================
   COMPONENTES DE RENDERIZAÇÃO (FEED MONO + TIR)
   ========================================================================== */
function monoRowHTML(r, withActs=true, showDate=false){
  const st = statusOf(r.value);
  const meta = [
    r.carbs ? `+${fmt(r.carbs)}g` : "",
    r.insulin_applied ? `${fmt(r.insulin_applied, 1)}U` : ""
  ].filter(Boolean);
  /* Cor só estado: vermelho em hipo, laranja em muito alta, branco no restante */
  const valColor = r.value < 70 ? "var(--red)" : r.value > 250 ? "var(--orange)" : "var(--ink)";
  return `<div class="mono-row">
    <span class="bar" style="background:${st.hex}"></span>
    <span class="m-time">${esc(r.time || "—")}${showDate ? `<small>${dateShort(r.date)}</small>` : ""}</span>
    <div class="m-body">
      <span class="m-state">${st.short}</span>
      ${meta.length ? `<div class="m-tags"><span>${meta.join(" · ")}</span></div>` : ""}
    </div>
    <div class="m-val" style="color:${valColor}">${fmt(r.value)}<small>mg/dL</small></div>
    ${withActs ? `<div class="acts">
      <button type="button" class="mini-btn" data-edit="${r.id}" aria-label="Editar registro"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
      <button type="button" class="mini-btn" data-del="${r.id}" aria-label="Excluir registro"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
    </div>` : ""}
  </div>`;
}

const TIR_PARTS = st => [
  [st.veryLow + st.low, "#FF3326", "<70"],
  [st.tir, "#18C97E", "70–180"],
  [st.high, "#F2A81D", "181–250"],
  [st.veryHigh, "#FF4D00", ">250"]
];

function tirBarHTML(st){
  return TIR_PARTS(st).filter(p => p[0] > 0)
    .map(p => `<i style="width:${p[0]}%;background:${p[1]}"></i>`).join("");
}

function tirLegendHTML(st){
  return TIR_PARTS(st).map(p =>
    `<div><i style="background:${p[1]}"></i><b>${p[0]}%</b><span>${p[2]}</span></div>`).join("");
}

function setDot(id, level){
  const el = $(id); if(!el) return;
  el.className = `dot ${level || ""}`;
}

/* ==========================================================================
   HOME: ANEL TIR + VALOR CENTRO + CHIPS ORBITAIS + RÉGUA + MINI-CURVA + FOLIO + FEED
   ========================================================================== */
function renderHomeCurve(){
  const segBtns = $$("#home-curve-seg button");
  const latest = state.records[0];
  if(!latest){
    $("#home-curve-chart").innerHTML = `<div class="empty"><b>Sem curva ainda</b>Registre leituras ao longo do dia para acompanhar a trajetória aqui.</div>`;
    $("#home-curve-hud").textContent = "ARRASTE NA CURVA PARA INSPECIONAR";
    return;
  }

  /* Define janela efetiva: 3h (últimas 3h da última leitura) ou DIA (últimas 24h / dia mais recente) */
  const in3h = state.records.filter(r => (latest.timestamp - r.timestamp) <= 3 * 3600 * 1000);
  let mode = state.homeCurveMode;
  if(mode === "auto") mode = in3h.length >= 2 ? "3h" : "dia";

  segBtns.forEach(b => b.classList.toggle("active", b.dataset.hmode === mode));

  let slice = [];
  if(mode === "3h"){
    slice = [...in3h].reverse();
  } else {
    const in24h = state.records.filter(r => (latest.timestamp - r.timestamp) <= 24 * 3600 * 1000);
    slice = (in24h.length >= 2 ? in24h : state.records.slice(0, 12)).slice().reverse();
  }

  const pts = slice.map(r => {
    let tag = "", tagColor = "";
    if(r.value < 70){ tag = "HIPO"; tagColor = "#FF3326"; }
    else if(r.value > 250){ tag = "PICO"; tagColor = "#FF4D00"; }
    else if(r.insulin_applied && r.carbs){ tag = `${fmt(r.carbs)}g·${fmt(r.insulin_applied,1)}U`; tagColor = "rgba(245,244,240,0.28)"; }
    else if(r.insulin_applied){ tag = `${fmt(r.insulin_applied, 1)}U`; tagColor = "rgba(245,244,240,0.28)"; }
    else if(r.carbs){ tag = `+${fmt(r.carbs)}g`; tagColor = "rgba(245,244,240,0.24)"; }
    return { x: r.timestamp, y: r.value, rec: r, tag, tagColor };
  });

  const ticks = [];
  if(pts.length >= 2){
    const step = Math.max(1, Math.floor((pts.length - 1) / 3));
    for(let i = 0; i < pts.length; i += step){
      const r = pts[i].rec;
      ticks.push({ x: r.timestamp, label: r.time || dateShort(r.date) });
    }
    const last = pts[pts.length - 1].rec;
    if(!ticks.length || ticks[ticks.length - 1].x !== last.timestamp){
      ticks.push({ x: last.timestamp, label: last.time || dateShort(last.date) });
    }
  }

  const defaultHud = mode === "3h"
    ? `JANELA 3H · ${pts.length} LEITURAS · ARRASTE PARA INSPECIONAR`
    : `ÚLTIMAS LEITURAS DO DIA · ARRASTE PARA INSPECIONAR`;

  $("#home-curve-chart").innerHTML = lineChart(pts, {
    compact: true, showTags: true, ticks,
    emptyText: mode === "3h" ? "Menos de 2 leituras nas últimas 3h. Alterne para DIA." : "Com 2 ou mais leituras, a curva do dia aparece aqui.",
    ariaLabel: "Mini-curva glicêmica recente"
  });

  bindChartScrub("#home-curve-chart", "#home-curve-hud", pts, defaultHud, (p, pst) => {
    const r = p.rec;
    const extra = [r.carbs ? `+${fmt(r.carbs)}g` : "", r.insulin_applied ? `${fmt(r.insulin_applied, 1)}U` : ""].filter(Boolean).join(" · ");
    return `<span><b style="color:${pst.hex}">${fmt(r.value)} mg/dL</b> · ${esc(r.time || "—")} (${dateShort(r.date)})</span><span>${extra || pst.short}</span>`;
  });
}

function renderWeeklyFolio(){
  const el = $("#weekly-folio");
  if(!el) return;
  const wd = weeklyDigest(state.records);
  if(!wd){ el.innerHTML = ""; return; }

  const dots = last7Days(state.records)
    .map(d => `<i class="${d.count > 0 ? "on" : ""}${d.isToday ? " today" : ""}" title="${dateShort(d.date)}: ${d.count}"></i>`)
    .join("");

  const deltaTxt = wd.tirDelta != null
    ? `<span class="folio-badge" style="color:${wd.tirDelta >= 0 ? "#0B8754" : "#C93B00"}">${wd.tirDelta >= 0 ? "+" : ""}${wd.tirDelta} PP</span>`
    : "";

  const cvStable = wd.cur.cv <= 36;
  const item3Title = wd.crit
    ? `Atenção entre ${String(wd.crit.from).padStart(2, "0")}h e ${String(wd.crit.from + 3).padStart(2, "0")}h`
    : `${wd.streakDays} ${wd.streakDays === 1 ? "dia seguido" : "dias seguidos"} registrando`;
  const item3Body = wd.crit
    ? `${wd.crit.outPct}% fora do alvo (${wd.crit.n} leituras, média ${fmt(wd.crit.avg)} mg/dL). Vale observar refeição e dose dessa janela.`
    : `Constância ativa nos últimos 7 dias — ${wd.cur.hypo === 0 ? "nenhuma hipoglicemia registrada na semana." : `${wd.cur.hypo} episódio(s) de hipo na semana.`}`;

  el.innerHTML = `
    <div class="folio-head">
      <span class="folio-kicker">RESUMO SEMANAL · 7 DIAS</span>
      <div class="folio-dots" aria-label="Frequência dos últimos 7 dias">${dots}</div>
    </div>
    <ol class="folio-list">
      <li class="folio-item">
        <span class="folio-num">01</span>
        <div class="folio-copy">
          <b>${wd.cur.tir}% no alvo ${deltaTxt}</b>
          <p>${wd.cur.n} leituras na semana (${fmt(wd.cur.perDay, 1)}/dia) entre 70 e 180 mg/dL.</p>
        </div>
      </li>
      <li class="folio-item">
        <span class="folio-num">02</span>
        <div class="folio-copy">
          <b>Média ${fmt(wd.cur.avg)} mg/dL · CV ${fmt(wd.cur.cv)}%</b>
          <p>${cvStable ? "Variabilidade estável dentro da meta clínica (≤ 36%)." : "Oscilação acima de 36% — revisar picos e correções com a equipe."} GMI estimada ${fmt(wd.cur.gmi, 1)}%.</p>
        </div>
      </li>
      <li class="folio-item">
        <span class="folio-num">03</span>
        <div class="folio-copy">
          <b>${item3Title}</b>
          <p>${item3Body}</p>
        </div>
      </li>
    </ol>
  `;
}

function renderToday(){
  const latest = state.records[0];
  const cockpit = $("#cockpit");
  const led = $("#hero-led");
  const hs = $("#hero-state");
  const st14 = stats(since(state.records, 14));

  /* Anel Tempo no Alvo 14D */
  $("#tir-ring").innerHTML = tirRingSVG(st14);
  if(st14){
    countUp($("#tir-pct"), st14.tir, "%");
    $("#tir-pct").style.color = st14.tir >= 70 ? "var(--green)" : st14.tir >= 50 ? "var(--ink)" : "var(--amber)";
  } else {
    $("#tir-pct").textContent = "—";
    $("#tir-pct").style.color = "";
  }

  if(latest){
    const st = statusOf(latest.value);
    cockpit.style.setProperty("--status-rgb", st.rgb);
    countUp($("#hero-value"), latest.value);

    const recent24 = state.records.filter(r => (latest.timestamp - r.timestamp) <= 24 * 3600 * 1000).slice(0, 5);
    setNeedle(latest.value, recent24);

    hs.textContent = st.short;
    hs.style.color = st.color;
    led.style.background = st.hex;
    led.style.boxShadow = `0 0 8px rgba(${st.rgb}, 0.65)`;
    $("#hero-when").textContent = `${latest.time || "—"} · ${ago(latest.timestamp).toUpperCase()}`;

    const prev = state.records[1], d = $("#hero-delta");
    if(prev){
      const diff = latest.value - prev.value;
      const arrow = diff > 0 ? "↗" : diff < 0 ? "↘" : "→";
      const span = spanLabel(latest.timestamp - prev.timestamp);
      d.hidden = false;
      d.textContent = diff === 0 ? `→ 0 · ${span}` : `${arrow} ${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))} · ${span}`;
    } else {
      d.hidden = true;
    }
  } else {
    cockpit.style.setProperty("--status-rgb", "245,244,240");
    $("#hero-value").textContent = "—";
    setNeedle(null, []);
    hs.textContent = state.synced ? "SEM LEITURA" : "CONECTANDO";
    hs.style.color = "var(--ink-2)";
    led.style.background = "var(--ink-3)";
    led.style.boxShadow = "none";
    $("#hero-when").textContent = state.synced ? "TOQUE EM + MEDIR" : "SINCRONIZANDO…";
    $("#hero-delta").hidden = true;
  }

  /* Chips orbitais contidos: INSULINA · REFEIÇÃO · PREVISÃO */
  const todayStr = isoDay();
  const todayRecs = state.records.filter(r => r.date === todayStr);
  const lastIns = state.records.find(r => num(r.insulin_applied) > 0);
  const insToday = todayRecs.reduce((acc, r) => acc + Math.max(0, num(r.insulin_applied)), 0);
  if(insToday > 0){
    $("#orb-ins-val").textContent = `${fmt(insToday, 1)} U`;
    $("#orb-ins-sub").textContent = lastIns && lastIns.date === todayStr ? `hoje · últ ${lastIns.time || "—"}` : "total hoje";
  } else if(lastIns){
    $("#orb-ins-val").textContent = `${fmt(lastIns.insulin_applied, 1)} U`;
    $("#orb-ins-sub").textContent = `${dateShort(lastIns.date)} ${lastIns.time || ""}`;
  } else {
    $("#orb-ins-val").textContent = "—";
    $("#orb-ins-sub").textContent = "sem dose";
  }

  const lastCarb = state.records.find(r => num(r.carbs) > 0);
  const carbToday = todayRecs.reduce((acc, r) => acc + Math.max(0, num(r.carbs)), 0);
  if(carbToday > 0){
    $("#orb-carb-val").textContent = `${fmt(carbToday)} g`;
    $("#orb-carb-sub").textContent = lastCarb && lastCarb.date === todayStr ? `hoje · últ ${lastCarb.time || "—"}` : "total hoje";
  } else if(lastCarb){
    $("#orb-carb-val").textContent = `${fmt(lastCarb.carbs)} g`;
    $("#orb-carb-sub").textContent = `${dateShort(lastCarb.date)} ${lastCarb.time || ""}`;
  } else {
    $("#orb-carb-val").textContent = "—";
    $("#orb-carb-sub").textContent = "sem carb";
  }

  const fc = forecast30m(state.records);
  const fcValEl = $("#orb-fc-val"), fcSubEl = $("#orb-fc-sub");
  if(fc && !fc.stale){
    fcValEl.textContent = fc.dir === "flat" ? `→ ~${fmt(fc.projected)}` : `${fc.arrow} ~${fmt(fc.projected)}`;
    fcValEl.style.color = fc.projected < 70 || fc.projected > 250 ? fc.status.color : "var(--ink)";
    fcSubEl.textContent = fc.dir === "flat" ? "estável · 30m" : "projeção 30m";
  } else if(fc){
    fcValEl.textContent = `${fc.arrow} ${fc.dir === "up" ? "Subia" : fc.dir === "down" ? "Caía" : "Estável"}`;
    fcValEl.style.color = "var(--ink-2)";
    fcSubEl.textContent = "último par";
  } else {
    fcValEl.textContent = "—";
    fcValEl.style.color = "";
    fcSubEl.textContent = "2 leituras";
  }

  renderHipo(latest);
  renderHomeCurve();
  renderWeeklyFolio();

  /* Feed mono de eventos do corpo (hoje; se vazio, mostra CTA + últimas 4 do histórico recente com data) */
  $("#today-count").textContent = todayRecs.length
    ? `${todayRecs.length} HOJE`
    : (state.records.length ? "RECENTES" : "");

  if(todayRecs.length){
    $("#today-list").innerHTML = todayRecs.map(r => monoRowHTML(r, true, false)).join("");
  } else if(state.records.length){
    const recent = state.records.slice(0, 4);
    $("#today-list").innerHTML = `
      <div class="empty"><b>Nenhuma leitura hoje ainda</b>Registre a primeira medição do dia em segundos.
        <div><button type="button" class="empty-cta" id="btn-empty-register">+ REGISTRAR LEITURA</button></div>
      </div>
      <div class="day-sep">ÚLTIMOS REGISTROS</div>
      ${recent.map(r => monoRowHTML(r, true, true)).join("")}
    `;
  } else {
    $("#today-list").innerHTML = `<div class="empty"><b>Nenhuma leitura registrada</b>Toque em + MEDIR para começar o registro.<div><button type="button" class="empty-cta" id="btn-empty-register">+ REGISTRAR LEITURA</button></div></div>`;
  }
  const cta = $("#btn-empty-register");
  if(cta) cta.onclick = () => openRegister();
}

/* ==========================================================================
   MODO HIPO (0ms IMEDIATO + CRONÔMETRO PERSISTENTE REGRA DOS 15)
   ========================================================================== */
function renderHipo(latest){
  const slot = $("#hipo-slot");
  const recent = latest && latest.value < 70 && (Date.now() - latest.timestamp) < 3 * 3600 * 1000;
  document.body.classList.toggle("is-hipo", !!recent);

  if(!recent){
    slot.innerHTML = "";
    clearInterval(state.hipoTimer);
    state.hipoTimer = null;
    if(state.hipoEndsAt){ state.hipoEndsAt = 0; persistHipoEndsAt(0); }
    return;
  }

  const severe = latest.value < 54;
  if(!slot.querySelector(".hipo")){
    slot.innerHTML = `<div class="hipo" role="alert">
      <div class="hipo-head">
        <span class="hipo-badge"><i class="led"></i>${severe ? "HIPO GRAVE (< 54) · URGÊNCIA" : "HIPOGLICEMIA · AÇÃO IMEDIATA"}</span>
        <span class="hint">${esc(latest.time || "")}</span>
      </div>
      <div class="hipo-val-row">
        <div class="val">${fmt(latest.value)}<small>mg/dL</small></div>
      </div>
      <div class="hipo-steps">
        <div class="hipo-step"><span>PASSO 01</span><b>15g carb ação rápida</b></div>
        <div class="hipo-step"><span>PASSO 02</span><b>Aguardar 15 minutos</b></div>
        <div class="hipo-step"><span>PASSO 03</span><b>Medir novamente</b></div>
      </div>
      <p class="hipo-note">Se continuar abaixo de 70 mg/dL, repetir o protocolo. Seguir sempre a orientação da equipe que acompanha o Gustavo.</p>
      <div class="hipo-chrono">
        <button type="button" class="btn btn-hipo" id="btn-hipo-start">INICIAR CRONÔMETRO 15:00</button>
        <div class="hipo-progress" id="hipo-prog"></div>
      </div>
      <div class="hipo-actions">
        <button type="button" class="btn ghost" id="btn-hipo-measure">MEDIR DE NOVO AGORA</button>
        <button type="button" class="hipo-reset" id="btn-hipo-reset" hidden>ZERAR</button>
      </div>
    </div>`;

    const startTimer = () => {
      state.hipoEndsAt = Date.now() + 15 * 60 * 1000;
      persistHipoEndsAt(state.hipoEndsAt);
      clearInterval(state.hipoTimer);
      state.hipoTimer = setInterval(tickHipo, 500);
      tickHipo();
      vib([40, 30, 40]);
      toast("Cronômetro de 15 min iniciado.");
    };

    $("#btn-hipo-start").onclick = () => { if(state.hipoEndsAt > Date.now()) return; startTimer(); };
    $("#btn-hipo-measure").onclick = () => openRegister();
    $("#btn-hipo-reset").onclick = () => {
      clearInterval(state.hipoTimer); state.hipoTimer = null;
      state.hipoEndsAt = 0; persistHipoEndsAt(0);
      const btn = $("#btn-hipo-start"), prog = $("#hipo-prog"), rst = $("#btn-hipo-reset");
      if(btn){ btn.classList.remove("counting"); btn.textContent = "INICIAR CRONÔMETRO 15:00"; btn.onclick = () => startTimer(); }
      if(prog) prog.style.width = "0%";
      if(rst) rst.hidden = true;
    };

    if(state.hipoEndsAt > Date.now()){
      clearInterval(state.hipoTimer);
      state.hipoTimer = setInterval(tickHipo, 500);
      tickHipo();
    }
  } else {
    const v = slot.querySelector(".hipo .val");
    if(v) v.innerHTML = `${fmt(latest.value)}<small>mg/dL</small>`;
  }

  function tickHipo(){
    const btn = $("#btn-hipo-start"), prog = $("#hipo-prog"), rst = $("#btn-hipo-reset");
    if(!btn){ clearInterval(state.hipoTimer); return; }
    const total = 15 * 60 * 1000;
    const left = Math.max(0, state.hipoEndsAt - Date.now());
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    btn.classList.add("counting");
    btn.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    if(prog) prog.style.width = `${Math.min(100, ((total - left) / total) * 100).toFixed(1)}%`;
    if(rst) rst.hidden = false;
    if(left <= 0){
      clearInterval(state.hipoTimer); state.hipoTimer = null;
      state.hipoEndsAt = 0; persistHipoEndsAt(0);
      btn.classList.remove("counting");
      btn.textContent = "TEMPO ZERADO · MEDIR AGORA";
      btn.onclick = () => openRegister();
      if(rst) rst.hidden = true;
      playChime();
      vib([50, 40, 50, 40, 100]);
      toast("15 minutos concluídos. Hora de medir de novo.");
    }
  }
}

/* ==========================================================================
   ABA 2: ANÁLISES & HISTÓRICO
   ========================================================================== */
function renderAnalyses(){
  const list = [...since(state.records, state.range)].reverse();
  const st = stats(list);

  $("#a-tir-hint").textContent = st ? `${st.n} LEITURAS · ${state.range}D` : "";
  $("#a-tir-hero").textContent = st ? `${st.tir}%` : "—";
  $("#a-tir-hero").style.color = st ? (st.tir >= 70 ? "var(--green)" : st.tir >= 50 ? "var(--ink)" : "var(--amber)") : "var(--ink)";
  $("#a-tir-meta").textContent = st ? `${fmt(st.perDay, 1)} leituras/dia · meta ≥ 70%` : "70–180 mg/dL · meta ≥ 70%";
  $("#a-tir-bar").innerHTML = st ? tirBarHTML(st) : "";
  $("#a-tir-legend").innerHTML = st ? tirLegendHTML(st) : "";

  $("#trend-hint").textContent = st ? `${dateShort(list[0].date)} – ${dateShort(list[list.length - 1].date)}` : "";
  const ticks = [];
  if(list.length){
    const step = Math.max(1, Math.floor(list.length / 4));
    for(let i = 0; i < list.length; i += step) ticks.push({ x: list[i].timestamp, label: dateShort(list[i].date) });
  }
  const trendPts = list.map(r => ({ x: r.timestamp, y: r.value, rec: r }));
  $("#trend-chart").innerHTML = lineChart(trendPts, { ticks, avg: st?.avg, ariaLabel: `Tendência glicêmica ${state.range} dias` });
  bindChartScrub("#trend-chart", "#trend-hud", trendPts, "TOQUE OU ARRASTE PARA INSPECIONAR", (p, pst) => {
    const r = p.rec;
    const extra = [r.carbs ? `+${fmt(r.carbs)}g` : "", r.insulin_applied ? `${fmt(r.insulin_applied, 1)}U` : ""].filter(Boolean).join(" · ");
    return `<span><b style="color:${pst.hex}">${fmt(r.value)} mg/dL</b> · ${dateShort(r.date)} ${esc(r.time || "")}</span><span>${extra || pst.short}</span>`;
  });

  $("#ind-hint").textContent = st ? `${state.range} DIAS` : "";
  $("#a-avg").textContent = st ? fmt(st.avg) : "—";
  $("#a-sd").textContent = st ? `± ${fmt(st.sd)} mg/dL` : "mg/dL";
  $("#a-cv").textContent = st ? `${fmt(st.cv)}%` : "—";
  $("#a-gmi").textContent = st ? `${fmt(st.gmi, 1)}%` : "—";
  $("#a-hypo").textContent = st ? st.hypo : "—";
  $("#a-high").textContent = st ? st.peaks : "—";

  setDot("#dot-cv", !st ? "" : st.cv <= 36 ? "ok" : "warn");
  setDot("#dot-gmi", !st ? "" : st.gmi < 7 ? "ok" : st.gmi < 8 ? "warn" : "bad");
  setDot("#dot-hypo", !st ? "" : st.hypo === 0 ? "ok" : st.severeHypo > 0 ? "bad" : "warn");
  setDot("#dot-high", !st ? "" : st.peaks === 0 ? "ok" : st.peaks <= 3 ? "warn" : "bad");

  const modalPts = modalDay(state.records, 30);
  $("#modal-chart").innerHTML = lineChart(modalPts, {
    xMin: 0, xMax: 23, envelope: true,
    ticks: [0, 6, 12, 18, 23].map(h => ({ x: h, label: `${h}h` })),
    ariaLabel: "Dia modal 0 a 24 horas"
  });
  bindChartScrub("#modal-chart", "#modal-hud", modalPts, "TOQUE PARA VER MÉDIA E FAIXA POR HORA", (p, pst) =>
    `<span><b>${String(p.x).padStart(2, "0")}h</b> · MÉDIA <b style="color:${pst.hex}">${fmt(p.y)}</b></span><span>${fmt(p.min)}–${fmt(p.max)} · ${p.n}L</span>`
  );

  const crit = criticalBlocks(state.records, 30);
  $("#critical-list").innerHTML = crit.length ? crit.map(c => {
    const barColor = c.avg < 100 ? "var(--red)" : c.avg > 220 ? "var(--orange)" : "var(--amber)";
    const advice = c.avg < 100
      ? "Tendência de queda nesse horário: vale conversar com a equipe sobre lanche ou dose anterior."
      : c.avg > 180
        ? "Tendência de alta nesse horário: vale revisar refeição e dose anterior com a equipe."
        : "Oscilação nesse horário: mais registros aqui ajudam a enxergar o padrão.";
    return `<div class="crit">
      <div class="crit-top">
        <span class="hr">${String(c.from).padStart(2, "0")}h – ${String(c.from + 3).padStart(2, "0")}h</span>
        <span class="pct" style="color:${barColor}">${c.outPct}% FORA DO ALVO</span>
      </div>
      <div class="crit-bar"><i style="width:${c.outPct}%;background:${barColor}"></i></div>
      <p><b>Média ${fmt(c.avg)} mg/dL</b> em ${c.n} leituras. ${advice}</p>
    </div>`;
  }).join("") : `<div class="empty"><b>Sem padrão crítico ainda</b>Com mais registros nos próximos dias, os blocos de 3h com maior variação aparecem aqui.</div>`;

  const g = state.growth[0], gPrev = state.growth[1];
  if(g){
    $("#g-weight").textContent = fmt(g.weight, 1);
    const dw = gPrev ? g.weight - gPrev.weight : null;
    $("#g-weight-sub").textContent = dw != null && Math.abs(dw) >= 0.05
      ? `kg · ${dw > 0 ? "+" : ""}${fmt(dw, 1)} kg`
      : `kg · ${dateShort(g.date)}`;
    $("#g-height").textContent = fmt(g.height);
    const dh = gPrev ? g.height - gPrev.height : null;
    $("#g-height-sub").textContent = dh != null && Math.abs(dh) >= 0.1
      ? `cm · ${dh > 0 ? "+" : ""}${fmt(dh, 1)} cm`
      : `cm · ${dateShort(g.date)}`;
    $("#g-bmi").textContent = g.height > 0 ? fmt(g.weight / ((g.height / 100) ** 2), 1) : "—";
    $("#g-bmi-sub").textContent = `kg/m² · ${dateShort(g.date)}`;
  } else {
    $("#g-weight").textContent = "—"; $("#g-weight-sub").textContent = "kg";
    $("#g-height").textContent = "—"; $("#g-height-sub").textContent = "cm";
    $("#g-bmi").textContent = "—"; $("#g-bmi-sub").textContent = "kg/m²";
  }

  const a = state.a1c[0];
  if(a){
    $("#a-a1c").textContent = `${fmt(a.value, 1)}%`;
    $("#a-a1c-sub").textContent = dateBR(a.date);
  } else {
    $("#a-a1c").textContent = "—";
    $("#a-a1c-sub").textContent = "último exame";
  }

  $("#growth-list").innerHTML = state.growth.length ? state.growth.slice(0, 8).map(r => `
    <div class="row"><span class="bar" style="background:var(--ink-2)"></span>
      <div class="main"><b>${dateBR(r.date)}</b><div class="row-sub">IMC ${r.height > 0 ? fmt(r.weight / ((r.height / 100) ** 2), 1) : "—"} kg/m²</div></div>
      <div class="v">${fmt(r.weight, 1)} kg<small>${fmt(r.height)} cm</small></div>
      <div class="acts">
        <button type="button" class="mini-btn" data-edit-growth="${r.id}" aria-label="Editar medida"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
        <button type="button" class="mini-btn" data-del-growth="${r.id}" aria-label="Excluir medida"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div></div>`).join("")
    : `<div class="empty"><b>Nenhuma medida ainda</b>Registre peso e altura para acompanhar o crescimento do Gustavo.</div>`;

  $("#a1c-list").innerHTML = state.a1c.length ? state.a1c.slice(0, 8).map(r => `
    <div class="row"><span class="bar" style="background:var(--amber)"></span>
      <div class="main"><b>HbA1c Laboratorial</b><div class="row-sub">${dateBR(r.date)}</div></div>
      <div class="v">${fmt(r.value, 1)}%</div>
      <div class="acts">
        <button type="button" class="mini-btn" data-edit-a1c="${r.id}" aria-label="Editar exame"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
        <button type="button" class="mini-btn" data-del-a1c="${r.id}" aria-label="Excluir exame"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div></div>`).join("")
    : `<div class="empty"><b>Nenhum exame registrado</b>Adicione o resultado da HbA1c quando sair do laboratório.</div>`;

  renderHistory();
}

function renderHistory(){
  const f = state.historyFilter;
  const filtered = state.records.filter(r => {
    if(f === "low") return r.value < 70;
    if(f === "target") return r.value >= 70 && r.value <= 180;
    if(f === "high") return r.value > 180;
    return true;
  });
  $("#history-count").textContent = filtered.length ? `${filtered.length} ${filtered.length === 1 ? "REGISTRO" : "REGISTROS"}` : "";

  if(!filtered.length){
    $("#history-list").innerHTML = `<div class="empty"><b>Nenhum registro neste filtro</b>${state.records.length ? "Tente selecionar outro filtro acima." : "Os registros aparecem aqui em tempo real."}</div>`;
    $("#btn-history-more").hidden = true;
    return;
  }

  const slice = filtered.slice(0, state.historyLimit);
  let html = "", lastDay = null;
  for(const r of slice){
    if(r.date !== lastDay){
      lastDay = r.date;
      html += `<div class="day-sep">${dayGroupLabel(r.date)} · ${dateBR(r.date)}</div>`;
    }
    html += monoRowHTML(r, true);
  }
  $("#history-list").innerHTML = html;

  const moreBtn = $("#btn-history-more");
  const remain = filtered.length - slice.length;
  moreBtn.hidden = remain <= 0;
  if(remain > 0) moreBtn.textContent = `CARREGAR MAIS (${remain} RESTANTES)`;
}

/* ==========================================================================
   ABA 3: RELATÓRIO MENSAL EDITORIAL A4 (NÚMERO SERIFADO MONUMENTAL)
   ========================================================================== */
function renderReport(){
  const days = state.reportRange || 30;
  $("#report-period-hint").textContent = `${days} DIAS`;
  const listDesc = since(state.records, days);
  const listAsc = [...listDesc].reverse();
  const st = stats(listDesc);
  const g = state.growth[0], a = state.a1c[0];

  const trendTicks = [];
  if(listAsc.length){
    const step = Math.max(1, Math.floor(listAsc.length / 4));
    for(let i = 0; i < listAsc.length; i += step) trendTicks.push({ x: listAsc[i].timestamp, label: dateShort(listAsc[i].date) });
  }
  const trendSVG = lineChart(listAsc.map(r => ({ x: r.timestamp, y: r.value })), {
    ticks: trendTicks, avg: st?.avg, theme: "print", height: 200
  });
  const modalSVG = lineChart(modalDay(state.records, days), {
    xMin: 0, xMax: 23, envelope: true, theme: "print", height: 185,
    ticks: [0, 6, 12, 18, 23].map(h => ({ x: h, label: `${h}h` }))
  });

  const crit = criticalBlocks(state.records, days);
  const rows = listDesc.slice(0, 60).map(r => {
    const rst = statusOf(r.value);
    return `<tr>
      <td class="nowrap">${dateShort(r.date)}</td>
      <td class="nowrap">${esc(r.time || "—")}</td>
      <td><b>${fmt(r.value)}</b></td>
      <td class="nowrap">${r.carbs ? fmt(r.carbs) + " g" : "—"}</td>
      <td class="nowrap">${r.insulin_applied ? fmt(r.insulin_applied, 1) + " U" : "—"}</td>
      <td class="nowrap"><span class="st-dot" style="background:${rst.hex}"></span>${rst.table}</td>
    </tr>`;
  }).join("");

  $("#report-sheet").innerHTML = `
    <div class="report-head">
      <div class="report-kicker">CALIBRE · RELATÓRIO MENSAL DE TELEMETRIA</div>
      <h2>${esc(state.settings.patientName)}</h2>
      <div class="report-meta">
        PERÍODO: ÚLTIMOS ${days} DIAS · GERADO EM ${new Date().toLocaleDateString("pt-BR")}
        ${st ? ` · ${st.n} LEITURAS (${fmt(st.perDay, 1)}/DIA)` : ""}
      </div>
    </div>

    ${st ? `
      <div class="report-monument">
        <div class="monument-figure">${st.tir}%</div>
        <div class="monument-side">
          <div class="monument-label">TEMPO NO ALVO (70–180)</div>
          <p class="monument-caption">Média de <b>${fmt(st.avg)} mg/dL</b> (± ${fmt(st.sd)}), GMI estimada <b>${fmt(st.gmi, 1)}%</b> e variabilidade CV <b>${fmt(st.cv)}%</b> em ${st.n} leituras.</p>
        </div>
      </div>

      <div class="report-tir-strip">${tirBarHTML(st)}</div>
      <div class="report-tir-leg">
        <span><b>${st.veryLow + st.low}%</b> &lt;70</span>
        <span><b>${st.tir}%</b> NO ALVO</span>
        <span><b>${st.high}%</b> 181–250</span>
        <span><b>${st.veryHigh}%</b> &gt;250</span>
      </div>

      <div class="rgrid">
        <div><b>${st.tir}%</b><span>tempo no alvo</span></div>
        <div><b>${fmt(st.avg)} mg/dL</b><span>média (± ${fmt(st.sd)})</span></div>
        <div><b>${fmt(st.gmi, 1)}%</b><span>GMI estimada</span></div>
        <div><b>${fmt(st.cv)}%</b><span>CV (meta ≤36%)</span></div>
        <div><b>${st.hypo}</b><span>hipos (${st.severeHypo} &lt;54)</span></div>
        <div><b>${st.peaks}</b><span>picos &gt;250</span></div>
      </div>
    ` : `<p style="margin-top:16px">Sem registros nos últimos ${days} dias.</p>`}

    ${trendSVG ? `<div class="report-sec-label">CURVA DE TENDÊNCIA · ${days} DIAS</div><div class="report-chart-wrap">${trendSVG}</div>` : ""}
    ${modalSVG ? `<div class="report-sec-label">PERFIL DIÁRIO MODAL (0–24H · MÉDIA E FAIXA MIN–MAX)</div><div class="report-chart-wrap">${modalSVG}</div>` : ""}

    ${(g || a || crit.length) ? `
      <div class="report-sec-label">DADOS COMPLEMENTARES E OBSERVAÇÕES</div>
      <div class="report-facts">
        ${g ? `<p><b>Antropometria (${dateBR(g.date)}):</b> ${fmt(g.weight, 1)} kg · ${fmt(g.height)} cm · IMC ${g.height > 0 ? fmt(g.weight / ((g.height / 100) ** 2), 1) : "—"} kg/m²</p>` : ""}
        ${a ? `<p><b>Última HbA1c laboratorial:</b> ${fmt(a.value, 1)}% (${dateBR(a.date)})</p>` : ""}
        ${crit.length ? `<p><b>Horários com maior variação:</b> ${crit.map(c => `${String(c.from).padStart(2, "0")}–${String(c.from + 3).padStart(2, "0")}h (${c.outPct}% fora do alvo, média ${fmt(c.avg)} mg/dL)`).join("; ")}.</p>` : ""}
      </div>
    ` : ""}

    ${rows ? `
      <div class="report-sec-label">REGISTROS RECENTES (${Math.min(60, listDesc.length)} DE ${listDesc.length})</div>
      <table>
        <thead><tr><th>Data</th><th>Hora</th><th>mg/dL</th><th>Carb.</th><th>Insul.</th><th>Faixa</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    ` : ""}

    <div class="foot">Relatório gerado pelo app CALIBRE da família do Gustavo · Parâmetros locais: meta ${fmt(state.settings.target)} mg/dL, sensibilidade ${fmt(state.settings.sensitivity)}, ${fmt(state.settings.carbRatio)} g/U. Este resumo não substitui avaliação médica.</div>
  `;
}

function renderAll(){ renderToday(); renderAnalyses(); renderReport(); }

/* ==========================================================================
   FOLHAS (SHEETS) + CONFIRMAÇÃO TÁTIL
   ========================================================================== */
function openSheet(id){
  const el = $(id);
  el.classList.add("open");
  el.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}
function closeSheets(){
  $$(".sheet-wrap").forEach(el => {
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  });
  document.body.style.overflow = "";
}
$$("[data-close]").forEach(el => el.addEventListener("click", closeSheets));

let pendingConfirm = null;
function askConfirm(message, onOk){
  $("#confirm-msg").textContent = message;
  pendingConfirm = onOk;
  openSheet("#sheet-confirm");
}
$("#btn-confirm-ok").onclick = async () => {
  const fn = pendingConfirm;
  pendingConfirm = null;
  closeSheets();
  if(fn) await fn();
};

/* ==========================================================================
   REGISTRO EM SEGUNDOS (ZERO-SCROLL + TECLADO BRAUN ET66)
   ========================================================================== */
function updateDtLabel(){
  const d = $("#f-date").value, t = $("#f-time").value || "00:00";
  const prefix = d === isoDay() ? "HOJE" : dateShort(d);
  $("#reg-dt-label").textContent = `${prefix} · ${t}`;
}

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

function refreshDose(){
  const v = num(state.entry), carbs = num($("#f-carbs").value);
  const d = doseFor(state.settings, v, carbs);
  $("#dose-sug").textContent = fmt(d.suggested, 1);
  $("#dose-detail").textContent =
    `Correção ${fmt(d.correction, 1)} U + refeição ${fmt(d.food, 1)} U · meta ${fmt(state.settings.target)} mg/dL, sensibilidade ${fmt(state.settings.sensitivity)}, ${fmt(state.settings.carbRatio)} g/U, passo ${fmt(state.settings.roundStep, 1)} U.`;
  if(!state.insulinTouched) $("#f-insulin").value = d.suggested || "";
  return d;
}

function renderChips(){
  const rail = $("#ctx-chips");
  rail.innerHTML = CONTEXTS.map(c =>
    `<button type="button" class="chip ${c === state.context ? "active" : ""}" data-ctx="${esc(c)}">${esc(c)}</button>`
  ).join("");
  $$("#ctx-chips .chip").forEach(b => b.onclick = () => {
    state.context = b.dataset.ctx;
    vib(6);
    renderChips();
  });
  const active = rail.querySelector(".chip.active");
  if(active) active.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
}

function renderEntry(){
  const v = state.entry ? num(state.entry) : null;
  $("#reg-num").textContent = v === null ? "—" : fmt(v);
  const stEl = $("#reg-state"), needle = $("#reg-needle");
  if(v === null){
    stEl.textContent = "DIGITE O VALOR";
    stEl.style.color = "var(--ink-3)";
    needle.hidden = true;
  } else {
    const st = statusOf(v);
    stEl.textContent = st.short;
    stEl.style.color = st.color;
    needle.hidden = false;
    needle.style.left = rPos(v) + "%";
    needle.style.background = st.hex;
  }
  $("#btn-save").disabled = !(v > 0 && v <= 1000);
  refreshDose();
}

function openRegister(edit=null){
  state.editId = edit?.id || null;
  state.insulinTouched = !!edit;
  const now = new Date();
  state.context = contextForHour(now.getHours());
  state.entry = edit ? String(edit.value) : "";
  $("#reg-title").textContent = edit ? "EDITAR" : "MEDIR";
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

  renderChips();
  renderEntry();
  openSheet("#sheet-register");
}

function pressKey(k){
  if(k === "C") state.entry = "";
  else if(k === "⌫") state.entry = state.entry.slice(0, -1);
  else if(state.entry.length < 4) state.entry = (state.entry === "0" ? "" : state.entry) + k;
  vib(6);
  renderEntry();
}

const BACKSPACE_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>`;

$("#keypad").innerHTML = ["1","2","3","4","5","6","7","8","9","C","0","⌫"].map(k =>
  `<button type="button" class="${/[0-9]/.test(k) ? "" : "fn"}" data-key="${k}" aria-label="${k === "⌫" ? "Apagar" : k === "C" ? "Limpar" : k}">${k === "⌫" ? BACKSPACE_SVG : k}</button>`
).join("");

$$("#keypad button").forEach(b => b.onclick = () => pressKey(b.dataset.key));

document.addEventListener("keydown", e => {
  if(e.key === "Escape") return closeSheets();
  if(!$("#sheet-register").classList.contains("open")) return;
  const tag = document.activeElement?.tagName;
  if(tag === "INPUT" || tag === "TEXTAREA") return;
  if(/^[0-9]$/.test(e.key)){ e.preventDefault(); pressKey(e.key); }
  else if(e.key === "Backspace"){ e.preventDefault(); pressKey("⌫"); }
  else if(e.key === "Delete"){ e.preventDefault(); pressKey("C"); }
  else if(e.key === "Enter" && !$("#btn-save").disabled){ e.preventDefault(); $("#btn-save").click(); }
});

$("#f-carbs").addEventListener("input", refreshDose);
$("#f-insulin").addEventListener("input", () => { state.insulinTouched = true; });
$("#btn-use-dose").onclick = () => {
  state.insulinTouched = false;
  refreshDose();
  vib(8);
  toast("Sugestão aplicada. Confira antes de salvar.");
};

$("#btn-save").onclick = async () => {
  const value = num(state.entry), date = $("#f-date").value, time = $("#f-time").value;
  if(!(value > 0) || !date || !time) return toast("Confira valor, data e hora.");
  const payload = {
    value,
    carbs: Math.max(0, num($("#f-carbs").value)),
    insulin_applied: Math.max(0, num($("#f-insulin").value)),
    date, time,
    timestamp: tsOf(date, time)
  };
  const btn = $("#btn-save");
  btn.disabled = true; btn.textContent = "SALVANDO…";
  try{
    if(state.editId) await updateDoc(doc(db, "glycemia_records", state.editId), payload);
    else await addDoc(glycemiaCol, payload);
    closeSheets();
    vib(value < 70 ? [40, 30, 40, 30, 80] : [10, 35, 10]);
    toast(value < 70 ? "Salvo. Atenção ao protocolo de hipoglicemia." : "Registro salvo.");
  } catch(e){
    console.error(e);
    toast("Não foi possível salvar. Confira a conexão.");
  }
  btn.disabled = false; btn.textContent = "SALVAR REGISTRO";
};

/* ==========================================================================
   CRESCIMENTO & HbA1c (SCHEMAS INTACTOS)
   ========================================================================== */
function openGrowth(edit=null){
  state.editGrowthId = edit?.id || null;
  $("#growth-title").textContent = edit ? "EDITAR MEDIDA" : "NOVA MEDIDA";
  $("#gr-weight").value = edit?.weight || "";
  $("#gr-height").value = edit?.height || "";
  $("#gr-date").value = edit?.date || isoDay();
  openSheet("#sheet-growth");
}
$("#btn-add-growth").onclick = () => openGrowth();
$("#btn-save-growth").onclick = async () => {
  const date = $("#gr-date").value;
  const payload = { date, weight: num($("#gr-weight").value), height: num($("#gr-height").value), timestamp: tsOf(date) };
  if(!date || payload.weight <= 0 || payload.height <= 0) return toast("Preencha peso, altura e data.");
  try{
    if(state.editGrowthId) await updateDoc(doc(db, "anthropometrics_records", state.editGrowthId), payload);
    else await addDoc(growthCol, payload);
    closeSheets(); vib([10, 35, 10]); toast("Medida salva.");
  } catch(e){ console.error(e); toast("Não foi possível salvar a medida."); }
};

function openA1c(edit=null){
  state.editA1cId = edit?.id || null;
  $("#a1c-title").textContent = edit ? "EDITAR EXAME HbA1c" : "EXAME HbA1c";
  $("#a1c-value").value = edit?.value || "";
  $("#a1c-date").value = edit?.date || isoDay();
  openSheet("#sheet-a1c");
}
$("#btn-add-a1c").onclick = () => openA1c();
$("#btn-save-a1c").onclick = async () => {
  const date = $("#a1c-date").value;
  const payload = { date, value: num($("#a1c-value").value), timestamp: tsOf(date) };
  if(!date || payload.value <= 0) return toast("Preencha o resultado e a data.");
  try{
    if(state.editA1cId) await updateDoc(doc(db, "hba1c_records", state.editA1cId), payload);
    else await addDoc(a1cCol, payload);
    closeSheets(); vib([10, 35, 10]); toast("Exame salvo.");
  } catch(e){ console.error(e); toast("Não foi possível salvar o exame."); }
};

document.addEventListener("click", e => {
  const t = e.target.closest("[data-edit],[data-del],[data-edit-growth],[data-del-growth],[data-edit-a1c],[data-del-a1c]");
  if(!t) return;
  const find = (list, id) => list.find(r => r.id === id);
  if(t.dataset.edit) openRegister(find(state.records, t.dataset.edit));
  if(t.dataset.editGrowth) openGrowth(find(state.growth, t.dataset.editGrowth));
  if(t.dataset.editA1c) openA1c(find(state.a1c, t.dataset.editA1c));

  const del = (col, id, label) => {
    askConfirm(`Excluir ${label}? Essa ação não pode ser desfeita.`, async () => {
      try{ await deleteDoc(doc(db, col, id)); vib(12); toast("Registro excluído."); }
      catch(err){ console.error(err); toast("Não foi possível excluir."); }
    });
  };
  if(t.dataset.del) del("glycemia_records", t.dataset.del, "este registro de glicemia");
  if(t.dataset.delGrowth) del("anthropometrics_records", t.dataset.delGrowth, "esta medida de crescimento");
  if(t.dataset.delA1c) del("hba1c_records", t.dataset.delA1c, "este exame de HbA1c");
});

$("#btn-settings").onclick = () => {
  $("#s-target").value = state.settings.target;
  $("#s-sens").value = state.settings.sensitivity;
  $("#s-ratio").value = state.settings.carbRatio;
  $("#s-step").value = state.settings.roundStep;
  openSheet("#sheet-settings");
};
$("#btn-save-settings").onclick = () => {
  const next = {
    target: num($("#s-target").value),
    sensitivity: num($("#s-sens").value),
    carbRatio: num($("#s-ratio").value),
    roundStep: num($("#s-step").value)
  };
  if(Object.values(next).some(v => v <= 0)) return toast("Todos os parâmetros precisam ser maiores que zero.");
  Object.assign(state.settings, next);
  persistSettings();
  closeSheets();
  renderReport();
  toast("Parâmetros salvos neste aparelho.");
};

/* ==========================================================================
   NAVEGAÇÃO, FILTROS & COMPARTILHAMENTO
   ========================================================================== */
function showTab(name){
  $$("nav.dock button[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === `tab-${name}`));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$$("nav.dock button[data-tab]").forEach(b => b.onclick = e => {
  if(e.detail > 0) b.blur();
  vib(6); showTab(b.dataset.tab);
});
$("#fab").onclick = () => { vib(8); openRegister(); };

$$("#home-curve-seg button").forEach(b => b.onclick = () => {
  state.homeCurveMode = b.dataset.hmode;
  vib(6); renderHomeCurve();
});

$$("#range-seg button").forEach(b => b.onclick = () => {
  state.range = num(b.dataset.range, 30);
  $$("#range-seg button").forEach(x => x.classList.toggle("active", x === b));
  vib(6); renderAnalyses();
});

$$("#report-range-seg button").forEach(b => b.onclick = () => {
  state.reportRange = num(b.dataset.rrange, 30);
  $$("#report-range-seg button").forEach(x => x.classList.toggle("active", x === b));
  vib(6); renderReport();
});

$$("#history-filter button").forEach(b => b.onclick = () => {
  state.historyFilter = b.dataset.filter || "all";
  state.historyLimit = 60;
  $$("#history-filter button").forEach(x => x.classList.toggle("active", x === b));
  vib(6); renderHistory();
});

$("#btn-history-more").onclick = () => {
  state.historyLimit += 60;
  vib(6); renderHistory();
};

$("#btn-print").onclick = () => window.print();
$("#btn-pdf").onclick = () => { showTab("relatorio"); setTimeout(() => window.print(), 350); };
$("#btn-share").onclick = async () => {
  const days = state.reportRange || 30;
  const st = stats(since(state.records, days)), latest = state.records[0];
  const text = [
    `Relatório glicêmico — ${state.settings.patientName} (${days} dias)`,
    latest ? `Última leitura: ${fmt(latest.value)} mg/dL em ${dateBR(latest.date)} às ${latest.time || "—"}` : "Sem leituras recentes",
    st ? `TIR (70–180): ${st.tir}% · Média: ${fmt(st.avg)} mg/dL · CV: ${fmt(st.cv)}% · GMI: ${fmt(st.gmi, 1)}% · Hipos: ${st.hypo} · Picos >250: ${st.peaks}` : ""
  ].filter(Boolean).join("\n");
  try{
    if(navigator.share) await navigator.share({ title: "Relatório glicêmico", text });
    else { await navigator.clipboard.writeText(text); toast("Resumo copiado."); }
  } catch(err){ if(err?.name !== "AbortError") toast("Não foi possível compartilhar."); }
};

export { renderAll, renderToday, openRegister, showTab, toast };
