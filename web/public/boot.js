// Runs before everything and without modules: fills in old browsers and tells the server about page errors.
(function () {
  function fill(target, name, value) { if (!target[name]) Object.defineProperty(target, name, { value: value, writable: true, configurable: true }); }
  var A = Array.prototype;
  function at(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; }
  fill(A, "at", at);
  fill(String.prototype, "at", at);
  fill(A, "findLast", function (f) { for (var i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i]; });
  fill(A, "findLastIndex", function (f) { for (var i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return i; return -1; });
  fill(A, "toReversed", function () { return this.slice().reverse(); });
  fill(A, "toSorted", function (f) { return this.slice().sort(f); });
  fill(Object, "hasOwn", function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  fill(Element.prototype, "checkVisibility", function () { return this.getClientRects().length > 0; });
  fill(Element.prototype, "replaceChildren", function () { this.textContent = ""; this.append.apply(this, arguments); });

  var sent = 0;
  function report(text) {
    if (sent++ > 4) return;
    try { fetch("/api/errors", { method: "POST", keepalive: true, body: (location.pathname.slice(0, 3) + " " + text).slice(0, 500) }); } catch (e) { /* offline */ }
  }
  addEventListener("error", function (e) { report(e.message ? e.message + " " + (e.filename || "").split("/").pop() + ":" + e.lineno : "did not load " + ((e.target && (e.target.src || e.target.href)) || "")); }, true);
  addEventListener("unhandledrejection", function (e) { report("promise " + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)); });
  // The page opened but its program did not start: say so instead of staying blank.
  setTimeout(function () {
    if (document.documentElement.dataset.ready || !document.body) return;
    var p = document.createElement("p"), b = document.createElement("button");
    p.setAttribute("role", "alert"); p.style.cssText = "padding:24px;font:500 18px system-ui;color:#ffe9e1;background:#360b1a";
    p.textContent = "O Oktavo não abriu direito. "; b.textContent = "Recarregar"; b.onclick = function () { location.reload(); };
    p.appendChild(b); document.body.appendChild(p);
    report("did not start in 8 s");
  }, 8000);
})();
