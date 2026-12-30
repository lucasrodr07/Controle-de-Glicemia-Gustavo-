/* Folhas de Crescimento (anthropometrics_records) e Exame HbA1c (hba1c_records).
   Schemas Firestore 100% intactos. */
import { db, growthCol, a1cCol, addDoc, updateDoc, doc } from "../services/firebase.js";
import { state } from "../state/store.js";
import { $, num, isoDay, tsOf } from "../domain/utils.js";
import { openSheet, closeSheets, vib, toast } from "./uiHelpers.js";

export function openGrowthSheet(edit = null) {
  state.editGrowthId = edit?.id || null;
  $("#growth-title").textContent = edit ? "Editar medida" : "Nova medida";
  $("#gr-weight").value = edit?.weight || "";
  $("#gr-height").value = edit?.height || "";
  $("#gr-date").value = edit?.date || isoDay();
  openSheet("#sheet-growth");
}

export function openA1cSheet(edit = null) {
  state.editA1cId = edit?.id || null;
  $("#a1c-title").textContent = edit ? "Editar exame HbA1c" : "Novo exame HbA1c";
  $("#a1c-value").value = edit?.value || "";
  $("#a1c-date").value = edit?.date || isoDay();
  openSheet("#sheet-a1c");
}

export function initModalSheets() {
  $("#btn-add-growth").onclick = () => openGrowthSheet();
  $("#btn-save-growth").onclick = async () => {
    const date = $("#gr-date").value;
    const payload = {
      date,
      weight: num($("#gr-weight").value),
      height: num($("#gr-height").value),
      timestamp: tsOf(date)
    };
    if (!date || payload.weight <= 0 || payload.height <= 0) {
      return toast("Preencha peso, altura e data.");
    }
    try {
      if (state.editGrowthId) {
        await updateDoc(doc(db, "anthropometrics_records", state.editGrowthId), payload);
      } else {
        await addDoc(growthCol, payload);
      }
      closeSheets();
      vib([10, 35, 10]);
      toast("Medida salva.");
    } catch (e) {
      console.error(e);
      toast("Não foi possível salvar a medida.");
    }
  };

  $("#btn-add-a1c").onclick = () => openA1cSheet();
  $("#btn-save-a1c").onclick = async () => {
    const date = $("#a1c-date").value;
    const payload = {
      date,
      value: num($("#a1c-value").value),
      timestamp: tsOf(date)
    };
    if (!date || payload.value <= 0) {
      return toast("Preencha o resultado e a data.");
    }
    try {
      if (state.editA1cId) {
        await updateDoc(doc(db, "hba1c_records", state.editA1cId), payload);
      } else {
        await addDoc(a1cCol, payload);
      }
      closeSheets();
      vib([10, 35, 10]);
      toast("Exame salvo.");
    } catch (e) {
      console.error(e);
      toast("Não foi possível salvar o exame.");
    }
  };
}
