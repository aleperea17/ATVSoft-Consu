// Masterclass: fecha, cuenta regresiva, registro y página de gracias
(function () {
  const W = (window.CONSU || {}).webinar || {}, P = new URLSearchParams(location.search);
  const start = new Date(W.inicio);
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  // Visitas para el embudo del webinar: solo si la landing tiene el token cargado. La
  // página de gracias cuenta como "thank_you" y el botón del grupo como "whatsapp".
  if (W.token && W.sdk) {
    const sdk = document.createElement("script");
    sdk.src = W.sdk; sdk.async = true;
    sdk.setAttribute("data-token", W.token);
    sdk.setAttribute("data-page", /gracias/.test(location.pathname) ? "ty" : "landing");
    document.head.appendChild(sdk);
    document.querySelectorAll("[data-grupo]").forEach(a => a.addEventListener("click", () => { try { window.AtvOps && window.AtvOps.trackWhatsapp(); } catch (x) {} }));
  }
  document.querySelectorAll("[data-w]").forEach(el => { if (W[el.dataset.w]) el.textContent = W[el.dataset.w]; });

  // Cuenta regresiva
  const cds = [...document.querySelectorAll("[data-countdown]")];
  const tick = () => {
    let s = Math.max(0, Math.floor((start - Date.now()) / 1000));
    const v = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
    cds.forEach(cd => cd.querySelectorAll("b").forEach((b, i) => b.textContent = String(v[i]).padStart(2, "0")));
    const p2 = n => String(n).padStart(2, "0");
    document.querySelectorAll("[data-countdown-inline]").forEach(el => el.textContent = (v[0] ? v[0] + "d " : "") + p2(v[1]) + "h " + p2(v[2]) + "m " + p2(v[3]) + "s");
    document.body.classList.toggle("w-live", s === 0 && Date.now() < +start + (W.duracionMin || 90) * 60000);
  };
  if ((cds.length || document.querySelector("[data-countdown-inline]")) && !isNaN(start)) { tick(); setInterval(tick, 1000); }

  // Botones que llevan al formulario
  document.querySelectorAll("[data-goform]").forEach(a => a.addEventListener("click", e => {
    e.preventDefault(); const f = document.getElementById("wform");
    f.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => f.querySelector("input").focus(), 500);
  }));

  // Formulario emergente
  const modal = document.getElementById("wmodal");
  if (modal) {
    let last = null;
    const open = e => { e && e.preventDefault(); last = document.activeElement; modal.classList.add("open"); document.body.style.overflow = "hidden"; setTimeout(() => modal.querySelector("input").focus(), 60); };
    const close = () => { modal.classList.remove("open"); document.body.style.overflow = ""; last && last.focus(); };
    document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", open));
    modal.querySelector(".close").addEventListener("click", close);
    modal.addEventListener("click", e => { if (e.target === modal) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && modal.classList.contains("open")) close(); });
  }

  // Registro
  const form = document.getElementById("wform");
  if (form) form.addEventListener("submit", e => {
    e.preventDefault();
    const err = form.querySelector(".err"), d = {};
    let trampa = "";
    for (const inp of form.querySelectorAll("input:not([type=radio])")) {
      // Campo trampa para robots: está oculto, una persona no lo completa. No se valida.
      if (inp.name === "sitio") { trampa = inp.value; continue; }
      const v = inp.value.trim(); inp.removeAttribute("aria-invalid");
      let bad = !v ? "Completa este dato para reservar tu lugar" : "";
      if (!bad && inp.type === "email" && !/^\S+@\S+\.\S+$/.test(v)) bad = "Escribe un email válido, por ejemplo nombre@gmail.com";
      if (!bad && inp.type === "tel" && v.replace(/\D/g, "").length < 8) bad = "Escribe tu número de WhatsApp, por ejemplo 9 1234 5678";
      if (bad) { err.textContent = bad; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
      d[inp.name] = v;
    }
    const inv = form.querySelector("input[name=inversion]:checked"), bud = form.querySelector(".budget");
    if (bud && !inv) { err.textContent = "Elige una opción para terminar tu registro"; bud.querySelector("input").focus(); return; }
    if (inv) d.inversion = inv.value;
    const pais = form.querySelector("select[name=pais]");
    if (pais) { d.pais = pais.value; d.whatsapp = d.whatsapp.startsWith("+") ? d.whatsapp : pais.value + " " + d.whatsapp; }
    d.origen = "webinar"; d.webinar = W.inicio; d.utm = location.search;
    // Calificación: menos de $500.000 va a otra página de gracias (sin sesión 1 a 1)
    d.califica = d.inversion ? d.inversion !== "Menos de $500.000" : true;
    try { localStorage.setItem("consu_webinar", JSON.stringify(d)); } catch (x) {}
    const btn = form.querySelector("button"); btn.disabled = true; btn.textContent = "RESERVANDO…";
    const go = () => { location.href = "gracias-webinar.html" + "?n=" + encodeURIComponent(d.nombre.split(" ")[0]) + (location.search ? "&" + location.search.slice(1) : ""); };
    // text/plain a propósito: así el navegador no pide permiso antes (preflight) y el
    // registro sale aunque la persona cierre la pestaña enseguida.
    const post = (url, body) => fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
    const envios = [];
    // 1) El panel propio: Webinars → Registros.
    if (W.registro) { let sid = ""; try { sid = localStorage.getItem("atv_ops_sid") || ""; } catch (x) {} envios.push(post(W.registro, Object.assign({}, d, { token: W.token || "", sitio: trampa, url: location.href, referrer: document.referrer || "", sessionId: sid }))); }
    // 2) La planilla que dispara los emails. En una prueba local no se llama: no hay que
    //    ensuciar la planilla real ni mandarle mails a un registro inventado.
    if (W.webhook && !LOCAL) envios.push(post(W.webhook, d));
    if (envios.length) { let done = false; const once = () => { if (!done) { done = true; go(); } }; setTimeout(once, 4000); Promise.all(envios).finally(once); }
    else go();
  });

  // Página de gracias: sesión prioritaria con los datos del registro
  document.querySelectorAll("[data-sesion]").forEach(a => {
    const C = window.CONSU || {}, cal = (C.calendly && (C.calendly.webinar || C.calendly.ads)) || "";
    if (!cal) return;
    let lead = {}; try { lead = JSON.parse(localStorage.getItem("consu_webinar") || "{}"); } catch (x) {}
    const u = new URL(cal); if (lead.nombre) u.searchParams.set("name", lead.nombre); if (lead.email) u.searchParams.set("email", lead.email);
    if (lead.whatsapp) u.searchParams.set("a1", lead.whatsapp); if (lead.inversion) u.searchParams.set("a2", lead.inversion);
    a.href = u.toString(); a.target = "_blank"; a.rel = "noopener";
  });

  // Página de gracias
  const vg = document.querySelector("[data-vgracias]");
  if (vg && W.videoGracias) {
    const v = vg.querySelector("video"), b = vg.querySelector(".vg-snd");
    v.addEventListener("loadedmetadata", () => { if (v.videoWidth) { vg.style.aspectRatio = v.videoWidth + "/" + v.videoHeight; if (v.videoHeight > v.videoWidth) vg.classList.add("vert"); } });
    v.src = W.videoGracias; vg.hidden = false;
    document.querySelectorAll("[data-sivideo]").forEach(e => e.hidden = false); document.querySelectorAll("[data-novideo]").forEach(e => e.hidden = true);
    v.play().catch(() => {});
    const on = () => { v.muted = false; v.currentTime = 0; v.play().catch(() => {}); vg.classList.add("on"); v.controls = true; };
    b.addEventListener("click", on);
  }
  const n = P.get("n"); if (n) document.querySelectorAll("[data-nombre]").forEach(el => el.textContent = n);
  document.querySelectorAll("[data-grupo]").forEach(a => { if (W.grupoWhatsapp) { a.href = W.grupoWhatsapp; a.target = "_blank"; a.rel = "noopener"; } else a.addEventListener("click", e => { e.preventDefault(); alert("El link del grupo llega muy pronto."); }); });
  const fmt = dt => dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  if (!isNaN(start)) {
    const end = new Date(+start + (W.duracionMin || 90) * 60000), title = "Masterclass gratuita con Consu Rocío", det = "Tu tienda online sin stock. Link de acceso: " + (W.sala || "te llega por el grupo de WhatsApp");
    document.querySelectorAll("[data-gcal]").forEach(a => { a.href = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(title) + "&dates=" + fmt(start) + "/" + fmt(end) + "&details=" + encodeURIComponent(det); a.target = "_blank"; a.rel = "noopener"; });
    document.querySelectorAll("[data-ics]").forEach(a => {
      const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Roma Educa//Masterclass//ES", "BEGIN:VEVENT", "UID:masterclass-" + fmt(start) + "@romaeduca", "DTSTAMP:" + fmt(new Date()), "DTSTART:" + fmt(start), "DTEND:" + fmt(end), "SUMMARY:" + title, "DESCRIPTION:" + det, "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:" + title, "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      a.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(ics); a.download = "masterclass-consu.ics";
    });
  }
})();
