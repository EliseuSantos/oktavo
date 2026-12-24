import { $, festa } from "./comum.js";
const minha = festa.ler("festa");
if (minha) {
  $("voltar").textContent = `Voltar para a festa ${minha.codigo}`;
  $("voltar").href = `/s/${minha.codigo}`;
  $("voltar").hidden = false;
}
$("entrar").onsubmit = (e) => {
  e.preventDefault();
  const codigo = $("codigo").value.trim().toUpperCase();
  location.href = e.submitter?.name === "tela" ? `/tv?sala=${codigo}` : `/s/${codigo}`;
};

// O foco de luz acompanha o ponteiro, em telas com mouse.
const feixe = document.querySelector(".feixe");
if (feixe && matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) addEventListener("pointermove", (ev) => {
  const r = feixe.parentElement.getBoundingClientRect(), x = r.left + r.width * 0.66;
  feixe.classList.add("segue");
  feixe.style.transform = `rotate(${Math.max(-16, Math.min(16, (-Math.atan2(ev.clientX - x, Math.max(200, ev.clientY)) * 180) / Math.PI))}deg)`;
});
document.documentElement.dataset.pronto = "1"; // base.js avisa se isto não acontecer
