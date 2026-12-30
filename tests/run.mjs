/* Testes unitários puros do MARÉ (Node >= 20, sem DOM e sem escrever no Firestore) */
import assert from "node:assert/strict";
import fs from "node:fs";
import * as utils from "../src/domain/utils.js";
import * as metrics from "../src/domain/metrics.js";
import * as charts from "../src/components/charts.js";

// 1. Garante Firebase intocado e exatamente as 3 coleções originais
const fb = fs.readFileSync(new URL("../src/services/firebase.js", import.meta.url), "utf8");
assert.ok(fb.includes('"glycemia_records"'));
assert.ok(fb.includes('"anthropometrics_records"'));
assert.ok(fb.includes('"hba1c_records"'));
assert.ok(fb.includes("controle-glicemia-6b4c4"));

// 2. Garante que registerSheet escreve exatamente o schema original no Firestore
const reg = fs.readFileSync(new URL("../src/components/registerSheet.js", import.meta.url), "utf8");
assert.ok(reg.includes("insulin_applied"));
assert.ok(!reg.includes("tags:") && !reg.includes("tagIds:"), "Tags não devem alterar schema do Firestore");

// 3. Testa utilidades e conversão mg/dL <-> mmol/L
assert.equal(utils.formatGlucose(180, "mg/dL"), "180");
assert.equal(utils.formatGlucose(180, "mmol/L"), "10,0");
assert.equal(utils.toMgdl("10,0", "mmol/L"), 180);
assert.equal(utils.dateBR("2026-12-30"), "30/12/2026");
assert.equal(utils.initialsOf("Gustavo Rodrigues"), "G.");

// 4. Testa faixa-alvo personalizável propagando para status, TIR, críticos e maré
const defaultRange = { low: 70, high: 180, veryHigh: 250, tirGoal: 70 };
const customRange = { low: 80, high: 150, veryHigh: 220, tirGoal: 75 };

assert.equal(metrics.statusOf(75, defaultRange).key, "target");
assert.equal(metrics.statusOf(75, customRange).key, "low");
assert.equal(metrics.statusOf(165, defaultRange).key, "target");
assert.equal(metrics.statusOf(165, customRange).key, "high");
assert.equal(metrics.statusOf(230, defaultRange).key, "high");
assert.equal(metrics.statusOf(230, customRange).key, "veryHigh");

const y = new Date();
y.setDate(y.getDate() - 1);
const day = utils.isoDay(y);
const recs = [
  { id: "1", value: 75, date: day, time: "08:00", timestamp: new Date(`${day}T08:00:00`).getTime() },
  { id: "2", value: 120, date: day, time: "12:00", timestamp: new Date(`${day}T12:00:00`).getTime() },
  { id: "3", value: 165, date: day, time: "16:00", timestamp: new Date(`${day}T16:00:00`).getTime() },
  { id: "4", value: 230, date: day, time: "20:00", timestamp: new Date(`${day}T20:00:00`).getTime() }
];

const stDef = metrics.stats(recs, defaultRange);
const stCust = metrics.stats(recs, customRange);
assert.equal(stDef.tir, 75);
assert.equal(stDef.hypo, 0);
assert.equal(stDef.peaks, 0);

assert.equal(stCust.tir, 25);
assert.equal(stCust.hypo, 1);
assert.equal(stCust.peaks, 1);

// Nível físico da maré sobe com a glicemia
assert.ok(metrics.tideLevelFor(60, defaultRange) < metrics.tideLevelFor(120, defaultRange));
assert.ok(metrics.tideLevelFor(120, defaultRange) < metrics.tideLevelFor(260, defaultRange));

// Dose sugerida
const dose = metrics.doseFor({ target: 100, sensitivity: 25, carbRatio: 5, roundStep: 0.5 }, 150, 20);
assert.equal(dose.suggested, 6);

// 5. Testa gráficos de ondas suaves (Bézier) com faixa customizada e modo discreto
const svgCust = charts.waveChart(
  [{ x: 1, y: 75 }, { x: 2, y: 120 }, { x: 3, y: 165 }],
  { range: customRange, avg: 120, theme: "light" }
);
assert.ok(svgCust.includes(" C") && svgCust.includes(">80<") && svgCust.includes(">150<"));

const svgDiscreet = charts.waveChart(
  [{ x: 1, y: 75 }, { x: 2, y: 120 }],
  { range: customRange, discreet: true }
);
assert.ok(!svgDiscreet.includes(">80<") && !svgDiscreet.includes("Méd"));

const svgPrint = charts.waveChart(
  [{ x: 1, y: 90, min: 70, max: 140 }, { x: 2, y: 150, min: 110, max: 210 }],
  { envelope: true, theme: "print", range: customRange }
);
assert.ok(svgPrint.includes("<path") && !svgPrint.includes("ch-crosshair"));

console.log("MARÉ: TODOS OS TESTES UNITÁRIOS PASSARAM!");
