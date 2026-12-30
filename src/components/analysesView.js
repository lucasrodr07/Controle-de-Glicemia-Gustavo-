/* Aba Análises — Tempo no alvo personalizável, ondas de tendência, indicadores clínicos,
   Dia Modal 0–24h com envelope suave, horários críticos, crescimento, HbA1c e histórico com filtro de tags. */
import { $, $$, esc, fmt, formatGlucose, dateBR, dateShort, dayGroupLabel } from "../domain/utils.js";
import { since, stats, modalDay, criticalBlocks } from "../domain/metrics.js";
import { state, currentRange, getTagsForRecord, isMasked } from "../state/store.js";
import { resolveThemeMode } from "../state/preferences.js";
import { waveChart } from "./charts.js";
import { bindChartScrub, tirBarHTML, tirLegendHTML, recordRowHTML, vib } from "./uiHelpers.js";

function setDot(id, level) {
  const el = $(id);
  if (el) el.className = `ind-dot ${level || ""}`;
}

export function renderHistory() {
  const rg = currentRange();
  const unit = state.prefs.unit;
  const f = state.historyFilter;
  const tagFilter = state.historyTagFilter;

  /* Atualiza rótulos dinâmicos dos filtros de faixa */
  const lowBtn = $('#history-filter button[data-filter="low"]');
  const highBtn = $('#history-filter button[data-filter="high"]');
  if (lowBtn) lowBtn.textContent = `< ${formatGlucose(rg.low, unit)}`;
  if (highBtn) highBtn.textContent = `> ${formatGlucose(rg.high, unit)}`;

  /* Renderiza chips de filtro por tags personalizáveis */
  const tagBar = $("#history-tag-filter");
  if (tagBar) {
    if (state.tags.length) {
      tagBar.hidden = false;
      tagBar.innerHTML = `<button type="button" class="tag-chip-btn ${!tagFilter ? "active" : ""}" data-tag-filter="">Todas as tags</button>` +
        state.tags.map(t =>
          `<button type="button" class="tag-chip-btn ${tagFilter === t.id ? "active" : ""}" data-tag-filter="${esc(t.id)}"><i style="background:${esc(t.color)}"></i>${esc(t.name)}</button>`
        ).join("");
      $$("#history-tag-filter button").forEach(b => {
        b.onclick = () => {
          state.historyTagFilter = b.dataset.tagFilter || "";
          state.historyLimit = 60;
          vib(6);
          renderHistory();
        };
      });
    } else {
      tagBar.hidden = true;
    }
  }

  const filtered = state.records.filter(r => {
    if (f === "low" && !(r.value < rg.low)) return false;
    if (f === "target" && !(r.value >= rg.low && r.value <= rg.high)) return false;
    if (f === "high" && !(r.value > rg.high)) return false;
    if (tagFilter) {
      const rTags = getTagsForRecord(r.id);
      if (!rTags.some(t => t.id === tagFilter)) return false;
    }
    return true;
  });

  $("#history-count").textContent = filtered.length
    ? `${filtered.length} ${filtered.length === 1 ? "registro" : "registros"}`
    : "";

  if (!filtered.length) {
    $("#history-list").innerHTML = `<div class="empty-soft"><b>Nenhum registro encontrado</b><p>${state.records.length ? "Tente ajustar os filtros de faixa ou tag acima." : "Os registros aparecem aqui em tempo real."}</p></div>`;
    $("#btn-history-more").hidden = true;
    return;
  }

  const slice = filtered.slice(0, state.historyLimit);
  let html = "", lastDay = null;
  for (const r of slice) {
    if (r.date !== lastDay) {
      lastDay = r.date;
      html += `<div class="day-sep">${dayGroupLabel(r.date)} · ${dateBR(r.date)}</div>`;
    }
    html += recordRowHTML(r, true, false);
  }
  $("#history-list").innerHTML = html;

  const moreBtn = $("#btn-history-more");
  const remain = filtered.length - slice.length;
  moreBtn.hidden = remain <= 0;
  if (remain > 0) moreBtn.textContent = `Carregar mais (${remain} restantes)`;
}

export function renderAnalyses() {
  const rg = currentRange();
  const unit = state.prefs.unit;
  const theme = resolveThemeMode(state.prefs.theme);
  const masked = isMasked("analyses");
  const list = [...since(state.records, state.range)].reverse();
  const st = stats(list, rg);

  /* Tempo no alvo */
  $("#a-tir-hint").textContent = st ? `${st.n} leituras · ${state.range} dias` : "";
  $("#a-tir-hero").textContent = !st ? "—" : masked ? "••%" : `${st.tir}%`;
  $("#a-tir-hero").style.color = !st || masked
    ? "var(--ink)"
    : st.tir >= rg.tirGoal ? "var(--state-ok)" : st.tir >= 50 ? "var(--ink)" : "var(--state-high)";
  $("#a-tir-meta").textContent = st
    ? `${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${unit} · meta ≥ ${rg.tirGoal}%`
    : `Faixa ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${unit}`;

  const tirBar = $("#a-tir-bar");
  tirBar.style.setProperty("--tir-goal", `${rg.tirGoal}%`);
  tirBar.innerHTML = st ? tirBarHTML(st) : "";
  $("#a-tir-legend").innerHTML = st && !masked ? tirLegendHTML(st) : "";

  /* Curva de tendência */
  $("#trend-hint").textContent = st ? `${dateShort(list[0].date)} – ${dateShort(list[list.length - 1].date)}` : "";
  const ticks = [];
  if (list.length) {
    const step = Math.max(1, Math.floor(list.length / 4));
    for (let i = 0; i < list.length; i += step) ticks.push({ x: list[i].timestamp, label: dateShort(list[i].date) });
  }
  const trendPts = list.map(r => ({ x: r.timestamp, y: r.value, rec: r }));
  $("#trend-chart").innerHTML = waveChart(trendPts, {
    ticks, avg: st?.avg, range: rg, unit, theme, discreet: masked,
    ariaLabel: `Tendência glicêmica ${state.range} dias`
  });

  if (!masked) {
    bindChartScrub("#trend-chart", "#trend-hud", trendPts, "Toque ou arraste para inspecionar", (p, pst) => {
      const r = p.rec;
      const extra = [r.carbs ? `${fmt(r.carbs)}g` : "", r.insulin_applied ? `${fmt(r.insulin_applied, 1)}U` : ""].filter(Boolean).join(" · ");
      return `<span><b style="color:${pst.hex}">${formatGlucose(r.value, unit)} ${esc(unit)}</b> · ${dateShort(r.date)} ${esc(r.time || "")}</span><span>${esc(extra || pst.label)}</span>`;
    });
  } else {
    $("#trend-hud").textContent = "Modo discreto ativo · toque nos indicadores para revelar";
  }

  /* Indicadores clínicos */
  $("#ind-hint").textContent = st ? `${state.range} dias` : "";
  $("#a-avg").textContent = !st ? "—" : masked ? "•••" : formatGlucose(st.avg, unit);
  $("#a-sd").textContent = !st ? unit : masked ? "oculto" : `± ${formatGlucose(st.sd, unit)} ${unit}`;
  $("#a-cv").textContent = !st ? "—" : masked ? "••%" : `${fmt(st.cv)}%`;
  $("#a-gmi").textContent = !st ? "—" : masked ? "•,•%" : `${fmt(st.gmi, 1)}%`;
  $("#a-hypo").textContent = !st ? "—" : masked ? "•" : st.hypo;
  $("#a-hypo-sub").textContent = `< ${formatGlucose(rg.low, unit)} ${unit}`;
  $("#a-high").textContent = !st ? "—" : masked ? "•" : st.peaks;
  $("#a-high-sub").textContent = `> ${formatGlucose(rg.veryHigh, unit)} ${unit}`;

  setDot("#dot-cv", !st || masked ? "" : st.cv <= 36 ? "ok" : "warn");
  setDot("#dot-gmi", !st || masked ? "" : st.gmi < 7 ? "ok" : st.gmi < 8 ? "warn" : "bad");
  setDot("#dot-hypo", !st || masked ? "" : st.hypo === 0 ? "ok" : st.severeHypo > 0 ? "bad" : "warn");
  setDot("#dot-high", !st || masked ? "" : st.peaks === 0 ? "ok" : st.peaks <= 3 ? "warn" : "bad");

  /* Dia Modal 0–24h com envelope suave */
  const modalPts = modalDay(state.records, 30);
  $("#modal-chart").innerHTML = waveChart(modalPts, {
    xMin: 0, xMax: 23, envelope: true, range: rg, unit, theme, discreet: masked,
    ticks: [0, 6, 12, 18, 23].map(h => ({ x: h, label: `${h}h` })),
    ariaLabel: "Dia modal 0 a 24 horas"
  });
  if (!masked) {
    bindChartScrub("#modal-chart", "#modal-hud", modalPts, "Toque para ver média e faixa por hora", (p, pst) =>
      `<span><b>${String(p.x).padStart(2, "0")}h</b> · média <b style="color:${pst.hex}">${formatGlucose(p.y, unit)}</b></span><span>${formatGlucose(p.min, unit)}–${formatGlucose(p.max, unit)} · ${p.n}L</span>`
    );
  } else {
    $("#modal-hud").textContent = "Modo discreto ativo";
  }

  /* Horários críticos (usando faixa personalizada!) */
  const crit = criticalBlocks(state.records, 30, rg);
  $("#critical-list").innerHTML = crit.length
    ? crit.map(c => {
        const barColor = c.avg < rg.low + 30 ? "var(--state-low)" : c.avg > rg.veryHigh - 30 ? "var(--state-peak)" : "var(--state-high)";
        const advice = c.avg < rg.low + 30
          ? "Tendência de queda nesse horário: vale conversar com a equipe sobre lanche ou dose anterior."
          : c.avg > rg.high
            ? "Tendência de alta nesse horário: vale revisar refeição e dose anterior com a equipe."
            : "Oscilação nesse horário: mais registros aqui ajudam a enxergar o padrão.";
        return `<div class="crit-item">
          <div class="crit-top">
            <span class="crit-hr">${String(c.from).padStart(2, "0")}h – ${String(c.from + 3).padStart(2, "0")}h</span>
            <span class="crit-pct" style="color:${barColor}">${c.outPct}% fora do alvo</span>
          </div>
          <div class="crit-bar"><i style="width:${c.outPct}%;background:${barColor}"></i></div>
          <p><b>${masked ? "Média oculta" : `Média ${formatGlucose(c.avg, unit)} ${esc(unit)}`}</b> em ${c.n} leituras. ${advice}</p>
        </div>`;
      }).join("")
    : `<div class="empty-soft"><b>Sem padrão crítico no período</b><p>Nenhum bloco de 3h teve desvios recorrentes fora da faixa ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${esc(unit)}.</p></div>`;

  /* Antropometria + HbA1c */
  const g = state.growth[0], gPrev = state.growth[1];
  if (g) {
    $("#g-weight").textContent = masked ? "••" : fmt(g.weight, 1);
    const dw = gPrev ? g.weight - gPrev.weight : null;
    $("#g-weight-sub").textContent = !masked && dw != null && Math.abs(dw) >= 0.05
      ? `kg · ${dw > 0 ? "+" : ""}${fmt(dw, 1)} kg`
      : `kg · ${dateShort(g.date)}`;
    $("#g-height").textContent = masked ? "•••" : fmt(g.height);
    const dh = gPrev ? g.height - gPrev.height : null;
    $("#g-height-sub").textContent = !masked && dh != null && Math.abs(dh) >= 0.1
      ? `cm · ${dh > 0 ? "+" : ""}${fmt(dh, 1)} cm`
      : `cm · ${dateShort(g.date)}`;
    $("#g-bmi").textContent = masked ? "••" : (g.height > 0 ? fmt(g.weight / ((g.height / 100) ** 2), 1) : "—");
    $("#g-bmi-sub").textContent = `kg/m² · ${dateShort(g.date)}`;
  } else {
    $("#g-weight").textContent = "—"; $("#g-weight-sub").textContent = "kg";
    $("#g-height").textContent = "—"; $("#g-height-sub").textContent = "cm";
    $("#g-bmi").textContent = "—"; $("#g-bmi-sub").textContent = "kg/m²";
  }

  const a = state.a1c[0];
  if (a) {
    $("#a-a1c").textContent = masked ? "•,•%" : `${fmt(a.value, 1)}%`;
    $("#a-a1c-sub").textContent = dateBR(a.date);
  } else {
    $("#a-a1c").textContent = "—";
    $("#a-a1c-sub").textContent = "último exame";
  }

  $("#growth-list").innerHTML = state.growth.length
    ? state.growth.slice(0, 8).map(r => `
        <div class="simple-row">
          <div class="simple-main"><b>${dateBR(r.date)}</b><small>IMC ${r.height > 0 ? fmt(r.weight / ((r.height / 100) ** 2), 1) : "—"} kg/m²</small></div>
          <div class="simple-val">${masked ? "••" : fmt(r.weight, 1)} kg<small>${masked ? "•••" : fmt(r.height)} cm</small></div>
          <div class="row-acts">
            <button type="button" class="mini-btn" data-edit-growth="${r.id}" aria-label="Editar medida"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
            <button type="button" class="mini-btn" data-del-growth="${r.id}" aria-label="Excluir medida"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
          </div>
        </div>`).join("")
    : `<div class="empty-soft"><b>Nenhuma medida ainda</b><p>Registre peso e altura para acompanhar o crescimento.</p></div>`;

  $("#a1c-list").innerHTML = state.a1c.length
    ? state.a1c.slice(0, 8).map(r => `
        <div class="simple-row">
          <div class="simple-main"><b>HbA1c laboratorial</b><small>${dateBR(r.date)}</small></div>
          <div class="simple-val">${masked ? "•,•%" : `${fmt(r.value, 1)}%`}</div>
          <div class="row-acts">
            <button type="button" class="mini-btn" data-edit-a1c="${r.id}" aria-label="Editar exame"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
            <button type="button" class="mini-btn" data-del-a1c="${r.id}" aria-label="Excluir exame"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
          </div>
        </div>`).join("")
    : `<div class="empty-soft"><b>Nenhum exame registrado</b><p>Adicione o resultado da HbA1c quando sair do laboratório.</p></div>`;

  renderHistory();
}

export function initAnalysesControls(onOpenReportPrint) {
  $$("#range-seg button").forEach(b => {
    b.onclick = () => {
      state.range = Number(b.dataset.range) || 30;
      $$("#range-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      renderAnalyses();
    };
  });

  $$("#history-filter button").forEach(b => {
    b.onclick = () => {
      state.historyFilter = b.dataset.filter || "all";
      state.historyLimit = 60;
      $$("#history-filter button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      renderHistory();
    };
  });

  $("#btn-history-more").onclick = () => {
    state.historyLimit += 60;
    vib(6);
    renderHistory();
  };

  $("#btn-pdf").onclick = () => onOpenReportPrint();
}
