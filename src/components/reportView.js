/* Aba Relatório Médico Editorial A4 —
   Reflete a faixa-alvo personalizável, nome do paciente, unidade escolhida,
   gráficos suaves prontos para impressão e sempre exibe dados reais no PDF. */
import { $, $$, esc, fmt, formatGlucose, dateBR, dateShort } from "../domain/utils.js";
import { statusOf, since, stats, modalDay, criticalBlocks } from "../domain/metrics.js";
import { state, currentRange, getTagsForRecord } from "../state/store.js";
import { waveChart } from "./charts.js";
import { tirBarHTML, toast, vib } from "./uiHelpers.js";

export function renderReport() {
  const days = state.reportRange || 30;
  const rg = currentRange();
  const unit = state.prefs.unit;
  const patient = (state.prefs.patientName || state.prefs.displayName || "Gustavo").trim();

  $("#report-period-hint").textContent = `${days} dias`;

  const listDesc = since(state.records, days);
  const listAsc = [...listDesc].reverse();
  const st = stats(listDesc, rg);
  const g = state.growth[0], a = state.a1c[0];

  const trendTicks = [];
  if (listAsc.length) {
    const step = Math.max(1, Math.floor(listAsc.length / 4));
    for (let i = 0; i < listAsc.length; i += step) {
      trendTicks.push({ x: listAsc[i].timestamp, label: dateShort(listAsc[i].date) });
    }
  }
  const trendSVG = waveChart(listAsc.map(r => ({ x: r.timestamp, y: r.value })), {
    ticks: trendTicks, avg: st?.avg, range: rg, unit, theme: "print", height: 200
  });
  const modalSVG = waveChart(modalDay(state.records, days), {
    xMin: 0, xMax: 23, envelope: true, range: rg, unit, theme: "print", height: 185,
    ticks: [0, 6, 12, 18, 23].map(h => ({ x: h, label: `${h}h` }))
  });

  const crit = criticalBlocks(state.records, days, rg);
  const rangeStr = `${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${unit}`;

  const rows = listDesc.slice(0, 60).map(r => {
    const rst = statusOf(r.value, rg);
    const rTags = getTagsForRecord(r.id).map(t => t.name).join(", ");
    return `<tr>
      <td class="nowrap">${dateShort(r.date)}</td>
      <td class="nowrap">${esc(r.time || "—")}</td>
      <td><b>${formatGlucose(r.value, unit)}</b></td>
      <td class="nowrap">${r.carbs ? `${fmt(r.carbs)} g` : "—"}</td>
      <td class="nowrap">${r.insulin_applied ? `${fmt(r.insulin_applied, 1)} U` : "—"}</td>
      <td class="nowrap"><span class="st-dot" style="background:${rst.hex}"></span>${esc(rst.table)}${rTags ? ` <span class="rep-tag">(${esc(rTags)})</span>` : ""}</td>
    </tr>`;
  }).join("");

  $("#report-sheet").innerHTML = `
    <div class="report-head">
      <div class="report-kicker">MARÉ · RELATÓRIO CLÍNICO DE GLICEMIA</div>
      <h2>${esc(patient)}</h2>
      <div class="report-meta">
        PERÍODO: ÚLTIMOS ${days} DIAS · ALVO: ${esc(rangeStr)} · GERADO EM ${new Date().toLocaleDateString("pt-BR")}
        ${st ? ` · ${st.n} LEITURAS (${fmt(st.perDay, 1)}/DIA)` : ""}
      </div>
    </div>

    ${st ? `
      <div class="report-monument">
        <div class="monument-figure">${st.tir}%</div>
        <div class="monument-side">
          <div class="monument-label">TEMPO NO ALVO (${esc(rangeStr)})</div>
          <p class="monument-caption">Média de <b>${formatGlucose(st.avg, unit)} ${esc(unit)}</b> (± ${formatGlucose(st.sd, unit)}), GMI estimada <b>${fmt(st.gmi, 1)}%</b> e variabilidade CV <b>${fmt(st.cv)}%</b> em ${st.n} leituras (meta clínica ≥ ${rg.tirGoal}%).</p>
        </div>
      </div>

      <div class="report-tir-strip">${tirBarHTML(st)}</div>
      <div class="report-tir-leg">
        <span><b>${st.veryLow + st.low}%</b> &lt;${formatGlucose(rg.low, unit)}</span>
        <span><b>${st.tir}%</b> NO ALVO</span>
        <span><b>${st.high}%</b> ${formatGlucose(rg.high, unit)}–${formatGlucose(rg.veryHigh, unit)}</span>
        <span><b>${st.veryHigh}%</b> &gt;${formatGlucose(rg.veryHigh, unit)}</span>
      </div>

      <div class="rgrid">
        <div><b>${st.tir}%</b><span>tempo no alvo</span></div>
        <div><b>${formatGlucose(st.avg, unit)} ${esc(unit)}</b><span>média (± ${formatGlucose(st.sd, unit)})</span></div>
        <div><b>${fmt(st.gmi, 1)}%</b><span>GMI estimada</span></div>
        <div><b>${fmt(st.cv)}%</b><span>CV (meta ≤36%)</span></div>
        <div><b>${st.hypo}</b><span>abaixo &lt;${formatGlucose(rg.low, unit)} (${st.severeHypo} &lt;${formatGlucose(rg.severeLow, unit)})</span></div>
        <div><b>${st.peaks}</b><span>picos &gt;${formatGlucose(rg.veryHigh, unit)}</span></div>
      </div>
    ` : `<p style="margin-top:16px">Sem registros nos últimos ${days} dias.</p>`}

    ${trendSVG ? `<div class="report-sec-label">CURVA DE TENDÊNCIA · ${days} DIAS</div><div class="report-chart-wrap">${trendSVG}</div>` : ""}
    ${modalSVG ? `<div class="report-sec-label">PERFIL DIÁRIO MODAL (0–24H · MÉDIA E FAIXA MIN–MAX)</div><div class="report-chart-wrap">${modalSVG}</div>` : ""}

    ${(g || a || crit.length) ? `
      <div class="report-sec-label">DADOS COMPLEMENTARES E OBSERVAÇÕES</div>
      <div class="report-facts">
        ${g ? `<p><b>Antropometria (${dateBR(g.date)}):</b> ${fmt(g.weight, 1)} kg · ${fmt(g.height)} cm · IMC ${g.height > 0 ? fmt(g.weight / ((g.height / 100) ** 2), 1) : "—"} kg/m²</p>` : ""}
        ${a ? `<p><b>Última HbA1c laboratorial:</b> ${fmt(a.value, 1)}% (${dateBR(a.date)})</p>` : ""}
        ${crit.length ? `<p><b>Horários com maior variação:</b> ${crit.map(c => `${String(c.from).padStart(2, "0")}–${String(c.from + 3).padStart(2, "0")}h (${c.outPct}% fora do alvo, média ${formatGlucose(c.avg, unit)} ${esc(unit)})`).join("; ")}.</p>` : ""}
      </div>
    ` : ""}

    ${rows ? `
      <div class="report-sec-label">REGISTROS RECENTES (${Math.min(60, listDesc.length)} DE ${listDesc.length})</div>
      <table>
        <thead><tr><th>Data</th><th>Hora</th><th>${esc(unit)}</th><th>Carb.</th><th>Insul.</th><th>Faixa</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    ` : ""}

    <div class="foot">Relatório gerado pelo app Maré · Alvo configurado: ${esc(rangeStr)} · Parâmetros de dose: meta ${fmt(state.settings.target)} mg/dL, sensibilidade ${fmt(state.settings.sensitivity)}, ${fmt(state.settings.carbRatio)} g/U. Este resumo não substitui avaliação médica.</div>
  `;
}

export function initReportControls() {
  $$("#report-range-seg button").forEach(b => {
    b.onclick = () => {
      state.reportRange = Number(b.dataset.rrange) || 30;
      $$("#report-range-seg button").forEach(x => x.classList.toggle("active", x === b));
      vib(6);
      renderReport();
    };
  });

  $("#btn-print").onclick = () => window.print();

  $("#btn-share").onclick = async () => {
    const days = state.reportRange || 30;
    const rg = currentRange();
    const unit = state.prefs.unit;
    const st = stats(since(state.records, days), rg);
    const latest = state.records[0];
    const patient = (state.prefs.patientName || state.prefs.displayName || "Gustavo").trim();
    const text = [
      `Relatório glicêmico — ${patient} (${days} dias · alvo ${formatGlucose(rg.low, unit)}–${formatGlucose(rg.high, unit)} ${unit})`,
      latest ? `Última leitura: ${formatGlucose(latest.value, unit)} ${unit} em ${dateBR(latest.date)} às ${latest.time || "—"}` : "Sem leituras recentes",
      st ? `Tempo no alvo: ${st.tir}% · Média: ${formatGlucose(st.avg, unit)} ${unit} · CV: ${fmt(st.cv)}% · GMI: ${fmt(st.gmi, 1)}% · Abaixo do alvo: ${st.hypo} · Picos: ${st.peaks}` : ""
    ].filter(Boolean).join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "Relatório glicêmico", text });
      else { await navigator.clipboard.writeText(text); toast("Resumo copiado."); }
    } catch (err) {
      if (err?.name !== "AbortError") toast("Não foi possível compartilhar.");
    }
  };
}
