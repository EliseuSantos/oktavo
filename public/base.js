// Roda antes de tudo e sem módulos: completa navegadores antigos e conta ao servidor os erros da página.
(function () {
  function falta(alvo, nome, f) { if (!alvo[nome]) Object.defineProperty(alvo, nome, { value: f, writable: true, configurable: true }); }
  var A = Array.prototype;
  function em(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; }
  falta(A, "at", em);
  falta(String.prototype, "at", em);
  falta(A, "findLast", function (f) { for (var i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i]; });
  falta(A, "findLastIndex", function (f) { for (var i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return i; return -1; });
  falta(A, "toReversed", function () { return this.slice().reverse(); });
  falta(A, "toSorted", function (f) { return this.slice().sort(f); });
  falta(String.prototype, "replaceAll", function (a, b) { return this.split(a).join(b); });
  falta(Element.prototype, "checkVisibility", function () { return this.getClientRects().length > 0; });
  var n = 0;
  function contar(texto) {
    if (n++ > 4) return;
    try { fetch("/api/erro", { method: "POST", keepalive: true, body: (location.pathname.slice(0, 3) + " " + texto).slice(0, 500) }); } catch (e) { /* sem rede */ }
  }
  addEventListener("error", function (e) { contar(e.message ? e.message + " " + (e.filename || "").split("/").pop() + ":" + e.lineno : "não carregou " + ((e.target && (e.target.src || e.target.href)) || "")); }, true);
  // A página abriu, mas o programa dela não ligou: avisa, em vez de ficar vazia.
  setTimeout(function () {
    if (document.documentElement.dataset.pronto || !document.body) return;
    var p = document.createElement("p"), b = document.createElement("button");
    p.className = "caiu"; p.setAttribute("role", "alert"); p.textContent = "O Oktavo não abriu direito. ";
    b.textContent = "Recarregar"; b.onclick = function () { location.reload(); };
    p.appendChild(b); (document.querySelector("main") || document.body).appendChild(p);
    contar("não ligou em 8 s");
  }, 8000);
  addEventListener("unhandledrejection", function (e) { contar("promessa " + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)); });
})();
