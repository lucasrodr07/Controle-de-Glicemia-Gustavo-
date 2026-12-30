/* Aba Hoje — MARÉ:
   Oceano físico vivo no topo, leitura acolhedora com toque-para-revelar no modo discreto,
   lembrete suave, faixa-alvo personalizável, ondas suaves 3h/dia com scrub e tags,
   resumo semanal acolhedor e diário orgânico do dia. */
import { $, $$, esc, fmt, formatGlucose, isoDay, dateShort, ago, spanLabel, greetingForHour, initialsOf } from "../domain/utils.js";
import { statusOf, since, stats, last7Days, forecast30m, weeklyDigest, tideLevelFor } from "../domain/metrics.js";
import { state, currentRange, getTagsForRecord, isMasked } from "../state/store.js";
import { resolveThemeMode } from "../state/preferences.js";
import { waveChart } from "./charts.js";
import { renderHypoBanner } from "./hypoBanner.js";
import { bindChartScrub, recordRowHTML, vib } from "./uiHelpers.js";

const R_MIN = 40, R_MAX = 300;
const rPos = v => Math.max(0, Math.min(100, ((v - R_MIN) / (R_MAX - R_MIN)) * 100));

function renderHeaderIdentity() {
  const discreet = !!state.prefs.discreet;
  const rawName = (state.prefs.displayName || "Gustavo").trim();
  const titleEl = $("#brand-name");
  const subEl = $("#brand-sub");
  const greetEl = $("#hero-greeting");
  const discBtn = $("#btn-discreet");

  if (titleEl) titleEl.textContent = discreet ? "Maré" : rawName;
  if (subEl) subEl.textContent = discreet ? "Modo discreto" : "Maré";
  if (greetEl) {
    greetEl.textContent = discreet
      ? `${greetingForHour()} · ${initialsOf(rawName)}`
      : `${greetingForHour()}, ${rawName}`;
  }
  if (discBtn) {
    discBtn.classList.toggle("active", discreet);
    discBtn.setAttribute("aria-pressed", String(discreet));
    discBtn.setAttribute("title", discreet ? "Desativar modo discreto" : "Ativar modo discreto");
  }
}

function renderHorizonBar(latest, trail) {
  const bar = $("#tide-horizon");
  const scale = $("#tide-horizon-scale");
  if (!bar || !scale) return;

  const rg = currentRange();
  const unit = state.prefs.unit;
  const masked = isMasked("hero");

  const zLeft = rPos(rg.low);
  const zWidth = Math.max(4, rPos(rg.high) - zLeft);

  let html = `<div class="hz-zone" style="left:${zLeft}%;width:${zWidth}%"></div>`;

  if (latest && !masked) {
    if (trail.length > 1) {
      const p1 = rPos(trail[1].value), p2 = rPos(latest.value);
      html += `<div class="hz-span" style="left:${Math.min(p1, p2)}%;width:${Math.abs(p2 - p1)}%"></div>`;
      html += trail.slice(1).map((r, i) =>
        `<i class="hz-ghost" style="left:${rPos(r.value)}%;opacity:${Math.max(0.24, 0.72 - i * 0.16)}"></i>`
      ).join("");
    }
    const st = statusOf(latest.value, rg);
    html += `<div class="hz-pin" style="left:${rPos(latest.value)}%;--pin-c:${st.hex}"></div>`;
  }

  bar.innerHTML = html;
  scale.innerHTML = `
    <span style="left:0%">${formatGlucose(40, unit)}</span>
    <span class="z" style="left:${zLeft}%">${formatGlucose(rg.low, unit)}</span>
    <span class="z" style="left:${rPos(rg.high)}%">${formatGlucose(rg.high, unit)}</span>
    <span style="left:100%">${formatGlucose(300, unit)}</span>
  `;
}

function renderHomeCurve() {
  const latest = state.records[0];
  const rg = currentRange();
  const unit = state.prefs.unit;
  const theme = resolveThemeMode(state.prefs.theme);
  const discreet = !!state.prefs.discreet && !state.revealedKeys.has("home-curve");
  const segBtns = $$("#home-curve-seg button");

  if (!latest) {
    $("#home-curve-chart").innerHTML = `<div class="empty-soft"><b>Suas ondas do dia aparecem aqui</b><p>Com duas ou mais leituras, você acompanha a curva suave ao longo das horas.</p></div>`;
    $("#home-curve-hud").textContent = "Arraste sobre a curva para inspecionar";
    return;
  }

  const in3h = state.records.filter(r => latest.timestamp - r.timestamp <= 3 * 3600 * 1000);
  let mode = state.homeCurveMode;
  if (mode === "auto") mode = in3h.length >= 2 ? "3h" : "dia";
  segBtns.forEach(b => b.classList.toggle("active", b.dataset.hmode === mode));

  let slice = [];
  if (mode === "3h") {
    slice = [...in3h].reverse();
  } else {
    const in24h = state.records.filter(r => latest.timestamp - r.timestamp <= 24 * 3600 * 1000);
    slice = (in24h.length >= 2 ? in24h : state.records.slice(0, 12)).slice().reverse();
  }

  const pts = slice.map(r => {
    const tags = getTagsForRecord(r.id);
    let tag = "", tagColor = "";
    if (r.value < rg.low) { tag = "Baixa"; tagColor = "#D9383A"; }
    else if (r.value > rg.veryHigh) { tag = "Pico"; tagColor = "#C9522B"; }
    else if (tags.length) { tag = tags[0].name; tagColor = tags[0].color; }
    else if (r.insulin_applied && r.carbs) { tag = `${fmt(r.carbs)}g · ${fmt(r.insulin_applied, 1)}U`; }
    else if (r.insulin_applied) { tag = `${fmt(r.insulin_applied, 1)}U`; }
    else if (r.carbs) { tag = `${fmt(r.carbs)}g`; }
    return { x: r.timestamp, y: r.value, rec: r, tag, tagColor, tags };
  });

  const ticks = [];
  if (pts.length >= 2) {
    const step = Math.max(1, Math.floor((pts.length - 1) / 3));
    for (let i = 0; i < pts.length; i += step) {
      ticks.push({ x: pts[i].rec.timestamp, label: pts[i].rec.time || dateShort(pts[i].rec.date) });
    }
    const last = pts[pts.length - 1].rec;
    if (!ticks.length || ticks[ticks.length - 1].x !== last.timestamp) {
      ticks.push({ x: last.timestamp, label: last.time || dateShort(last.date) });
    }
  }

  const defaultHud = discreet
    ? "Modo discreto ativo · toque para revelar a curva"
    : mode === "3h"
      ? `Últimas 3h · ${pts.length} leituras · arraste para explorar`
      : `Ondas recentes · alvo ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${unit}`;

  $("#home-curve-chart").innerHTML = waveChart(pts, {
    compact: true,
    showTags: true,
    ticks,
    range: rg,
    unit,
    theme,
    discreet,
    emptyText: mode === "3h" ? "Menos de 2 leituras nas últimas 3h. Toque em Dia para ampliar." : "Com 2 ou mais leituras, as ondas do dia aparecem aqui.",
    ariaLabel: "Ondas suaves de glicemia"
  });

  if (!discreet) {
    bindChartScrub("#home-curve-chart", "#home-curve-hud", pts, defaultHud, (p, pst) => {
      const r = p.rec;
      const extras = [
        r.carbs ? `${fmt(r.carbs)}g` : "",
        r.insulin_applied ? `${fmt(r.insulin_applied, 1)}U` : "",
        p.tags.length ? p.tags.map(t => t.name).join(", ") : ""
      ].filter(Boolean).join(" · ");
      return `<span><b style="color:${pst.hex}">${formatGlucose(r.value, unit)} ${esc(unit)}</b> · ${esc(r.time || "—")} (${dateShort(r.date)})</span><span>${esc(extras || pst.label)}</span>`;
    });
  } else {
    $("#home-curve-hud").textContent = defaultHud;
  }
}

function renderWeeklySummary() {
  const el = $("#weekly-summary");
  if (!el) return;
  const rg = currentRange();
  const unit = state.prefs.unit;
  const wd = weeklyDigest(state.records, rg);
  if (!wd) { el.innerHTML = ""; return; }

  const masked = isMasked("weekly");
  const dots = last7Days(state.records)
    .map(d => `<i class="${d.count > 0 ? "on" : ""}${d.isToday ? " today" : ""}" title="${dateShort(d.date)}: ${d.count}"></i>`)
    .join("");

  const deltaTxt = !masked && wd.tirDelta != null
    ? `<span class="wk-delta ${wd.tirDelta >= 0 ? "pos" : "neg"}">${wd.tirDelta >= 0 ? "+" : ""}${wd.tirDelta} pp</span>`
    : "";

  const cvStable = wd.cur.cv <= 36;
  const item3Title = wd.crit
    ? `Janela para observar: ${String(wd.crit.from).padStart(2, "0")}h–${String(wd.crit.from + 3).padStart(2, "0")}h`
    : `${wd.streakDays} ${wd.streakDays === 1 ? "dia seguido" : "dias seguidos"} acompanhando`;
  const item3Body = wd.crit
    ? masked
      ? "Toque para revelar detalhes deste horário da semana."
      : `${wd.crit.outPct}% fora da faixa ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} (${wd.crit.n} leituras, média ${formatGlucose(wd.crit.avg, unit)} ${unit}).`
    : `Ritmo constante nos últimos 7 dias — ${wd.cur.hypo === 0 ? "nenhuma hipoglicemia na semana." : `${wd.cur.hypo} episódio(s) abaixo de ${formatGlucose(rg.low, unit)}.`}`;

  el.innerHTML = `
    <div class="wk-head">
      <div>
        <span class="eyebrow">Resumo da semana</span>
        <h3>Os últimos 7 dias</h3>
      </div>
      <div class="wk-dots" aria-label="Frequência nos últimos 7 dias">${dots}</div>
    </div>
    <ol class="wk-list" ${state.prefs.discreet ? 'data-reveal="weekly"' : ""}>
      <li class="wk-item">
        <span class="wk-num">01</span>
        <div>
          <b>${masked ? "••% no alvo" : `${wd.cur.tir}% no alvo`} ${deltaTxt}</b>
          <p>${wd.cur.n} leituras (${fmt(wd.cur.perDay, 1)}/dia) na faixa ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${esc(unit)}.</p>
        </div>
      </li>
      <li class="wk-item">
        <span class="wk-num">02</span>
        <div>
          <b>${masked ? "Média ••• · CV ••%" : `Média ${formatGlucose(wd.cur.avg, unit)} ${esc(unit)} · CV ${fmt(wd.cur.cv)}%`}</b>
          <p>${cvStable ? "Ondas estáveis dentro da meta de variabilidade (≤ 36%)." : "Oscilação acima de 36% — vale observar refeições e correções."}</p>
        </div>
      </li>
      <li class="wk-item">
        <span class="wk-num">03</span>
        <div>
          <b>${item3Title}</b>
          <p>${item3Body}</p>
        </div>
      </li>
    </ol>
  `;
}

export function renderHome(ocean, onOpenRegister) {
  renderHeaderIdentity();

  const latest = state.records[0];
  const rg = currentRange();
  const unit = state.prefs.unit;
  const heroMasked = isMasked("hero");
  const resolvedTheme = resolveThemeMode(state.prefs.theme);

  /* Atualiza simulação física do oceano */
  ocean.setState({
    level: latest ? tideLevelFor(latest.value, rg) : 0.46,
    key: latest ? statusOf(latest.value, rg).key : "target",
    theme: resolvedTheme,
    palette: state.prefs.palette,
    isDiscreet: heroMasked
  });

  /* Lembrete suave de medição se configurado */
  const remEl = $("#gentle-reminder");
  if (remEl) {
    const hrs = state.prefs.reminderHours || 0;
    const overdue = hrs > 0 && latest && (Date.now() - latest.timestamp) > hrs * 3600 * 1000 && latest.value >= rg.low;
    remEl.hidden = !overdue;
    if (overdue) {
      $("#gentle-reminder-text").textContent = `Já faz ${spanLabel(Date.now() - latest.timestamp)} desde a última leitura. Que tal medir agora?`;
    }
  }

  /* Hero central */
  const valEl = $("#hero-value");
  const unitEl = $("#hero-unit");
  const stateEl = $("#hero-state");
  const whenEl = $("#hero-when");
  const deltaEl = $("#hero-delta");
  const hintEl = $("#hero-discreet-hint");
  const heroTap = $("#hero-reading-tap");

  if (unitEl) unitEl.textContent = unit;
  if (heroTap) heroTap.classList.toggle("tap-reveal", !!state.prefs.discreet);

  if (latest) {
    const st = statusOf(latest.value, rg);
    valEl.classList.toggle("masked", heroMasked);
    if (heroMasked) {
      valEl.textContent = "•••";
      stateEl.textContent = "Modo discreto";
      stateEl.style.setProperty("--pill-dot", "rgba(255,255,255,0.6)");
      deltaEl.hidden = true;
      whenEl.textContent = `${latest.time || "—"} · ${ago(latest.timestamp)}`;
      if (hintEl) hintEl.hidden = false;
    } else {
      valEl.textContent = formatGlucose(latest.value, unit);
      stateEl.textContent = `${st.label} · ${st.calm}`;
      stateEl.style.setProperty("--pill-dot", st.hex);
      whenEl.textContent = `${latest.time || "—"} · ${ago(latest.timestamp)}`;
      if (hintEl) hintEl.hidden = true;

      const prev = state.records[1];
      if (prev) {
        const diff = latest.value - prev.value;
        const arrow = diff > 0 ? "↗" : diff < 0 ? "↘" : "→";
        const span = spanLabel(latest.timestamp - prev.timestamp);
        const absFmt = unit === "mmol/L" ? fmt(Math.abs(diff) / 18.0182, 1) : fmt(Math.abs(diff));
        deltaEl.hidden = false;
        deltaEl.textContent = diff === 0 ? `Estável · ${span}` : `${arrow} ${diff > 0 ? "+" : "−"}${absFmt} em ${span}`;
      } else {
        deltaEl.hidden = true;
      }
    }
    const recent24 = state.records.filter(r => latest.timestamp - r.timestamp <= 24 * 3600 * 1000).slice(0, 5);
    renderHorizonBar(latest, recent24);
  } else {
    valEl.textContent = "—";
    stateEl.textContent = state.synced ? "Maré pronta" : "Conectando…";
    stateEl.style.setProperty("--pill-dot", "rgba(255,255,255,0.5)");
    whenEl.textContent = state.synced ? "Toque em + Registrar para começar" : "Sincronizando registros";
    deltaEl.hidden = true;
    if (hintEl) hintEl.hidden = true;
    renderHorizonBar(null, []);
  }

  /* 3 pílulas de contexto calmo */
  const st14 = stats(since(state.records, 14), rg);
  const ctxMasked = isMasked("hero");

  $("#ctx-tir-val").textContent = !st14 ? "—" : ctxMasked ? "••%" : `${st14.tir}%`;
  $("#ctx-tir-sub").textContent = `alvo ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)}`;

  const todayStr = isoDay();
  const todayRecs = state.records.filter(r => r.date === todayStr);
  const insToday = todayRecs.reduce((a, r) => a + Math.max(0, Number(r.insulin_applied) || 0), 0);
  const lastIns = state.records.find(r => Number(r.insulin_applied) > 0);
  if (ctxMasked) {
    $("#ctx-ins-val").textContent = "•• U";
    $("#ctx-ins-sub").textContent = "oculto";
  } else if (insToday > 0) {
    $("#ctx-ins-val").textContent = `${fmt(insToday, 1)} U`;
    $("#ctx-ins-sub").textContent = "hoje";
  } else if (lastIns) {
    $("#ctx-ins-val").textContent = `${fmt(lastIns.insulin_applied, 1)} U`;
    $("#ctx-ins-sub").textContent = `${dateShort(lastIns.date)} ${lastIns.time || ""}`;
  } else {
    $("#ctx-ins-val").textContent = "—";
    $("#ctx-ins-sub").textContent = "sem dose";
  }

  const fc = forecast30m(state.records, rg);
  if (ctxMasked) {
    $("#ctx-fc-val").textContent = "•••";
    $("#ctx-fc-sub").textContent = "tendência";
  } else if (fc && !fc.stale) {
    $("#ctx-fc-val").textContent = `${fc.arrow} ~${formatGlucose(fc.projected, unit)}`;
    $("#ctx-fc-sub").textContent = fc.dir === "flat" ? "estável · 30m" : "em 30 min";
  } else if (fc) {
    $("#ctx-fc-val").textContent = `${fc.arrow} ${fc.dir === "up" ? "Subia" : fc.dir === "down" ? "Caía" : "Estável"}`;
    $("#ctx-fc-sub").textContent = "último par";
  } else {
    $("#ctx-fc-val").textContent = "—";
    $("#ctx-fc-sub").textContent = "2 leituras";
  }

  /* Modo Hipo imediato (0ms) */
  renderHypoBanner(latest, onOpenRegister);

  /* Mini-ondas 3h / Dia e Resumo semanal */
  renderHomeCurve();
  renderWeeklySummary();

  /* Diário de hoje */
  $("#today-count").textContent = todayRecs.length
    ? `${todayRecs.length} ${todayRecs.length === 1 ? "leitura" : "leituras"}`
    : (state.records.length ? "Recentes" : "");

  if (todayRecs.length) {
    $("#today-list").innerHTML = todayRecs.map(r => recordRowHTML(r, true, false)).join("");
  } else if (state.records.length) {
    const recent = state.records.slice(0, 4);
    $("#today-list").innerHTML = `
      <div class="empty-soft">
        <b>Nenhuma leitura hoje ainda</b>
        <p>Quando medir, o registro leva poucos segundos.</p>
        <button type="button" class="btn-outline" id="btn-empty-register">+ Registrar primeira leitura</button>
      </div>
      <div class="day-sep">Últimas leituras</div>
      ${recent.map(r => recordRowHTML(r, true, true)).join("")}
    `;
  } else {
    $("#today-list").innerHTML = `
      <div class="empty-soft">
        <b>Bem-vindo ao Maré</b>
        <p>Toque abaixo para registrar a primeira leitura de glicemia.</p>
        <button type="button" class="btn-outline" id="btn-empty-register">+ Registrar leitura</button>
      </div>
    `;
  }

  const cta = $("#btn-empty-register");
  if (cta) cta.onclick = () => onOpenRegister();
}

export function initHomeControls(onRefreshCurve, onOpenRegister) {
  $$("#home-curve-seg button").forEach(b => {
    b.onclick = () => {
      state.homeCurveMode = b.dataset.hmode;
      vib(6);
      onRefreshCurve();
    };
  });
  const remBtn = $("#btn-gentle-measure");
  if (remBtn) remBtn.onclick = () => onOpenRegister();
}
