(function () {
  const C = window.CONSU, P = new URLSearchParams(location.search);
  const origen = document.body.dataset.origen || "organico";
  const wa = (k) => "https://wa.me/" + C.whatsapp + "?text=" + encodeURIComponent(C.mensajes[k] || C.mensajes.organico);

  // WhatsApp links
  document.querySelectorAll("[data-wa]").forEach(a => { a.href = wa(a.dataset.wa || (P.get("v") === "caliente" ? "caliente" : "organico")); a.target = "_blank"; a.rel = "noopener"; });

  // VSL
  const player = document.getElementById("player");
  if (player) {
    if (C.youtubeId) {
      player.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + C.youtubeId + '?rel=0&modestbranding=1&playsinline=1" title="Video de Consu Rocío" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>';
      player.classList.add("is-on");
    } else {
      // Reproductor estilo VSL: sin línea de tiempo, sin adelantar y con una barra que avanza rápido al inicio
      const v = player.querySelector("video"), tap = player.querySelector(".tap");
      v.src = C.videoFile; v.muted = true; v.controls = false; v.loop = false;
      v.setAttribute("disablepictureinpicture", ""); v.setAttribute("controlslist", "nodownload noplaybackrate noremoteplayback nofullscreen");
      player.insertAdjacentHTML("beforeend",
        '<button class="vsl-big" type="button" aria-label="Reproducir"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></button>' +
        '<div class="vsl-bar"><button class="vsl-pp" type="button" aria-label="Pausar o reproducir"><svg class="i-play" viewBox="0 0 24 24" width="18" height="18"><path d="M8 5v14l11-7z" fill="currentColor"/></svg><svg class="i-pause" viewBox="0 0 24 24" width="18" height="18"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg></button>' +
        '<button class="vsl-vol" type="button" aria-label="Sonido"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path class="w" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/><path class="x" d="m23 9-6 6M17 9l6 6"/></svg></button></div>' +
        '<div class="vsl-prog"><i></i></div>');
      const big = player.querySelector(".vsl-big"), pp = player.querySelector(".vsl-pp"), vol = player.querySelector(".vsl-vol"), bar = player.querySelector(".vsl-prog i");
      const sync = () => { player.classList.toggle("is-paused", v.paused); player.classList.toggle("is-muted", v.muted); };
      // La barra avanza rápido al principio y más lento al final (sensación de video corto)
      const fake = () => { const d = v.duration || 1; const x = Math.min(1, v.currentTime / d); bar.style.width = (100 * (1 - Math.pow(1 - x, 5))) + "%"; };
      v.addEventListener("timeupdate", fake);
      ["play", "pause", "volumechange"].forEach(e => v.addEventListener(e, sync));
      v.addEventListener("loadeddata", () => v.play().catch(() => sync()));
      v.addEventListener("error", () => { const s = player.querySelector(".tap small"); if (s) s.textContent = "El video llega muy pronto"; });
      // No se puede adelantar ni retroceder
      let last = 0; v.addEventListener("timeupdate", () => { if (!v.seeking) last = v.currentTime; });
      v.addEventListener("seeking", () => { if (Math.abs(v.currentTime - last) > 1) v.currentTime = last; });
      const unmuteFromStart = () => { if (v.error) return; v.currentTime = 0; last = 0; v.muted = false; v.play(); player.classList.add("is-on"); sync(); };
      tap && tap.addEventListener("click", e => { e.stopPropagation(); unmuteFromStart(); });
      const toggle = () => { if (!player.classList.contains("is-on")) return unmuteFromStart(); v.paused ? v.play() : v.pause(); };
      v.addEventListener("click", toggle); big.addEventListener("click", e => { e.stopPropagation(); toggle(); });
      pp.addEventListener("click", e => { e.stopPropagation(); toggle(); });
      vol.addEventListener("click", e => { e.stopPropagation(); v.muted = !v.muted; });
      player.addEventListener("contextmenu", e => e.preventDefault());
      v.addEventListener("ended", () => { player.classList.add("is-ended"); const b = document.querySelector("[data-apply]"); b && b.scrollIntoView({ behavior: "smooth", block: "center" }); });
      sync();
    }
  }


  // Testimonios: uno a la vez, con sonido y subtítulos
  const tcards=[...document.querySelectorAll(".tcard")];
  const vsl=document.querySelector("#player video");
  tcards.forEach(card=>{const v=card.querySelector("video"),b=card.querySelector(".tplay");
    const go=()=>{ if(v.paused){ tcards.forEach(o=>{const ov=o.querySelector("video"); if(ov!==v&&!ov.paused)ov.pause();}); if(vsl&&!vsl.paused)vsl.pause(); v.muted=false; v.play(); } else v.pause(); };
    b.addEventListener("click",go); v.addEventListener("click",go);
    v.addEventListener("play",()=>card.classList.add("is-playing")); v.addEventListener("pause",()=>card.classList.remove("is-playing")); v.addEventListener("ended",()=>{card.classList.remove("is-playing");v.currentTime=0;});
  });
  // Montaje de eventos: loop mudo, sonido al tocar
  const ev=document.querySelector(".evid");
  if(ev){const v=ev.querySelector("video"),b=ev.querySelector(".evsnd");
    const on=()=>{v.muted=false;v.currentTime=0;v.play();ev.classList.add("on");const vs=document.querySelector("#player video");if(vs&&!vs.paused)vs.pause();};
    b.addEventListener("click",on); v.addEventListener("click",()=>{if(v.muted)on();else{v.muted=true;ev.classList.remove("on");}});
    if("IntersectionObserver" in window)new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting&&!v.muted){v.muted=true;ev.classList.remove("on");}})).observe(ev);
  }
  // Application form (ads landing)
  const modal = document.getElementById("apply");
  if (!modal) return;
  const qs = [...modal.querySelectorAll(".q")], bar = modal.querySelector(".bar i"), err = modal.querySelector(".err");
  const back = modal.querySelector(".back"), next = modal.querySelector(".next"), nav = modal.querySelector(".nav");
  const data = {}; let i = 0;
  const inline = modal.classList.contains("inline");
  const qn = modal.querySelector("[data-qn]"), segs = modal.querySelector(".segs");
  if (segs) segs.innerHTML = qs.slice(0, -1).map(() => "<i></i>").join("");
  const qt = modal.querySelector("[data-qt]"); if (qt) qt.textContent = String(qs.length - 1).padStart(2, "0");
  const open = () => { if (inline) { modal.scrollIntoView({ behavior: "smooth", block: "start" }); return; } modal.classList.add("open"); show(0); };
  document.querySelectorAll("[data-apply]").forEach(b => b.addEventListener("click", e => { e.preventDefault(); open(); }));
  const cl = modal.querySelector(".close"); cl && cl.addEventListener("click", () => modal.classList.remove("open"));
  modal.addEventListener("click", e => { if (e.target === modal) modal.classList.remove("open"); });

  function show(n, quiet) {
    i = n; qs.forEach((q, k) => q.classList.toggle("on", k === n)); err.textContent = "";
    bar.style.width = Math.round((n / (qs.length - 1)) * 100) + "%";
    back.style.visibility = n === 0 || qs[n].dataset.final ? "hidden" : "visible";
    nav.style.display = qs[n].dataset.final ? "none" : "flex";
    next.textContent = n === qs.length - 2 ? "Ver horarios disponibles" : "Siguiente";
    if (qn) qn.textContent = String(Math.min(n + 1, qs.length - 1)).padStart(2, "0");
    if (segs) [...segs.children].forEach((s, k) => s.classList.toggle("on", k <= n));
    modal.classList.toggle("is-final", !!qs[n].dataset.final);
    if (inline && !quiet) { const r = modal.getBoundingClientRect(); if (r.top < 60) window.scrollBy({ top: r.top - 80, behavior: "smooth" }); }
    const f = qs[n].querySelector("input"); if (!quiet) f && setTimeout(() => f.focus({ preventScroll: inline }), 50);
  }
  modal.querySelectorAll(".opt").forEach(o => o.addEventListener("click", () => {
    const q = o.closest(".q"); q.querySelectorAll(".opt").forEach(x => x.classList.remove("sel")); o.classList.add("sel");
    data[q.dataset.key] = o.dataset.v || o.textContent.trim(); setTimeout(go, 180);
  }));
  back.addEventListener("click", () => show(Math.max(0, i - 1)));
  next.addEventListener("click", go);
  if (inline) show(0, true);
  modal.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });

  function go() {
    const q = qs[i];
    if (q.dataset.type === "text") {
      for (const inp of q.querySelectorAll("input")) {
        const v = inp.value.trim();
        if (!v) { err.textContent = inp.dataset.err; inp.focus(); return; }
        if (inp.type === "email" && !/^\S+@\S+\.\S+$/.test(v)) { err.textContent = "Escribe un email válido, por ejemplo nombre@gmail.com"; inp.focus(); return; }
        if (inp.type === "tel" && v.replace(/\D/g, "").length < 8) { err.textContent = "Escribe tu WhatsApp con código de país, por ejemplo +56 9 1234 5678"; inp.focus(); return; }
        data[inp.name] = v;
      }
    } else if (!data[q.dataset.key]) { err.textContent = "Elige una opción para seguir"; return; }
    if (i < qs.length - 2) return show(i + 1);
    finish();
  }

  function finish() {
    data.origen = origen; data.utm = location.search;
    try { localStorage.setItem("consu_lead", JSON.stringify(data)); } catch (e) {}
    if (C.leadWebhook) fetch(C.leadWebhook, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data), keepalive: true }).catch(() => {});
    const califica = data.inversion !== "Menos de $500.000";
    const last = qs[qs.length - 1];
    last.querySelector(".ok").hidden = !califica; last.querySelector(".no").hidden = califica;
    show(qs.length - 1); bar.style.width = "100%";
    const cal = C.calendly && (C.calendly[origen] || C.calendly.ads);
    if (califica && cal) {
      const u = new URL(cal);
      u.searchParams.set("name", data.nombre); u.searchParams.set("email", data.email);
      ["whatsapp", "lugar", "situacion", "experiencia", "inversion", "tiempo", "decision", "cuando"].forEach((k, n) => u.searchParams.set("a" + (n + 1), data[k] || ""));
      setTimeout(() => { location.href = u.toString(); }, 1200);
    } else if (califica) {
      last.querySelector(".ok").innerHTML = '<h3>¡Listo, gracias!</h3><p>Escríbeme por WhatsApp y agendamos tu llamada de admisión.</p><div class="cta"><a class="btn" target="_blank" rel="noopener" href="' + wa("organico") + '">AGENDAR POR WHATSAPP</a></div>';
    }
  }
})();
