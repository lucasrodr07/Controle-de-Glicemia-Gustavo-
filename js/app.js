/* Ponto de entrada: liga estado em tempo real à interface, registra o
   service worker e trata atalho de instalação e estado de conexão. */
import { state, subscribe } from "./store.js";
import { renderAll, renderToday, openRegister, toast } from "./ui.js";
import { $ } from "./utils.js";

function updateTodayLabel(){
  $("#today-label").textContent = new Intl.DateTimeFormat("pt-BR",
    { weekday:"short", day:"2-digit", month:"short", year:"numeric" })
    .format(new Date()).replace(/\./g, "").toUpperCase();
}
updateTodayLabel();

function syncOnline(){
  $("#offline-banner").classList.toggle("show", !navigator.onLine);
  const el = $("#sync-state");
  if(el){
    el.classList.toggle("off", !navigator.onLine);
    el.innerHTML = `<i class="led${navigator.onLine ? "" : " off"}"></i><span>${navigator.onLine ? "LIVE" : "OFFLINE"}</span>`;
  }
}
addEventListener("online", syncOnline);
addEventListener("offline", syncOnline);
syncOnline();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
if (new URLSearchParams(location.search).has("registrar")) setTimeout(() => openRegister(), 350);

subscribe(renderAll, err => {
  console.error(err);
  toast("Não foi possível carregar os registros.");
});

setInterval(() => {
  updateTodayLabel();
  if (state.records.length) renderToday();
}, 60000);

renderAll();
