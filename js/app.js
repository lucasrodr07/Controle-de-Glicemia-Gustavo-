/* Ponto de entrada: liga estado em tempo real à interface, registra o
   service worker e trata atalho de instalação e estado de conexão. */
import { state, subscribe } from "./store.js";
import { renderAll, renderToday, openRegister, toast } from "./ui.js";
import { $ } from "./utils.js";

$("#today-label").textContent = new Intl.DateTimeFormat("pt-BR",
  { weekday:"long", day:"2-digit", month:"long" }).format(new Date());

function syncOnline(){ $("#offline-banner").classList.toggle("show", !navigator.onLine); }
addEventListener("online", syncOnline);
addEventListener("offline", syncOnline);
syncOnline();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
if (new URLSearchParams(location.search).has("registrar")) setTimeout(()=>openRegister(), 350);

subscribe(renderAll, err=>{
  console.error(err);
  toast("Não foi possível carregar os registros.");
});
setInterval(()=>{ if (state.records.length) renderToday(); }, 60000);
renderAll();
