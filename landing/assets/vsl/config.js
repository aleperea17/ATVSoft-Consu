// ============ CONFIGURACIÓN (lo único que hay que completar) ============
window.CONSU = {
  // WhatsApp de Consu en formato internacional, sin "+" (confirmar el número oficial)
  whatsapp: "56935939037",

  // VSL. Opción recomendada: subir el video a YouTube como "no listado" y pegar aquí su ID
  // (lo que va después de "watch?v="). Si queda vacío, se usa el archivo local assets/vsl/vsl.mp4.
  youtubeId: "",
  videoFile: "assets/vsl/vsl.mp4",

  // Link de Calendly (o del calendario de GoHighLevel) donde se agenda la llamada de admisión.
  // En Calendly: crear las preguntas personalizadas 1 a 8 en el mismo orden que el formulario,
  // y en "Confirmación" redirigir a la página gracias.html.
  calendly: {
    ads: "https://calendly.com/consurocioasesorcomercial/llamada-ads",
    organico: "https://calendly.com/consurocioasesorcomercial/llamada-organico",
    // Sesión prioritaria para quienes se registran a la masterclass y califican (si queda vacío, usa la de ads)
    webinar: ""
  },

  // Opcional: un webhook (GoHighLevel, Make, Zapier o Google Sheets) que recibe cada respuesta del formulario.
  leadWebhook: "https://script.google.com/macros/s/AKfycbypF4ZqPKO0-q5B59NdneNZLhhq7XrxZ2YW1b5ho1OvOomFTIaWPcgl8j1uGZFM2ZRJbg/exec",


  // ============ MASTERCLASS / WEBINAR ============
  webinar: {
    // Fecha y hora de inicio en formato ISO con zona horaria de Chile (-03:00 en verano)
    inicio: "2026-12-14T19:00:00-03:00",
    duracionMin: 90,
    fechaTexto: "Lunes 14 de diciembre · 19:00 hrs Chile",
    fechaCorta: "el lunes 14 a las 19:00",
    // Link del grupo de WhatsApp de la masterclass (chat.whatsapp.com/...)
    grupoWhatsapp: "https://chat.whatsapp.com/Iow6wetoniK2qbdk49NNuD",
    // Link de la sala de Zoom (si queda vacío, el evento del calendario dice que llega por WhatsApp)
    sala: "",
    // Video de Consu para la página de gracias (ruta del .mp4, por ejemplo "assets/webinar/gracias.mp4"). Vacío = no se muestra
    videoGracias: "",
    // Webhook que recibe cada registro (GoHighLevel, Make, Zapier o Google Sheets) para disparar los emails
    webhook: "https://script.google.com/macros/s/AKfycbyYzv4Xad2kzvBK5EUky3mVKxJRwQYw0zdlIpQ52HEoMsfN7gyjbajNtJJzPSjeM8pq/exec",

    // ---- Panel propio (el sistema de Webinars) ----
    // Dónde se guarda cada registro para verlo en Webinars → Registros. Con la landing y el
    // sistema en el mismo servidor va la ruta sola; en otro dominio, la dirección completa
    // (por ejemplo "https://webinars.midominio.com/api/track/registro").
    registro: "/api/track/registro",
    // El script que cuenta las visitas. Mismo criterio que arriba.
    sdk: "/api/track/sdk.js",
    // Token del webinar: sale de Webinars → Integraciones. Con el token, las visitas y los
    // registros se suman al embudo de ese webinar. Vacío = los registros se guardan igual.
    token: ""
  },

  // Mensajes de WhatsApp según de dónde llega la persona (sirve para saber qué canal vende)
  mensajes: {
    organico: "Hola Consu, vi el video y quiero saber cuál camino va conmigo. ROMA",
    caliente: "Hola Consu, vi tu video y quiero retomar lo que conversamos. ROMA",
    noCalifica: "Hola Consu, completé el formulario y quiero saber cómo partir con algo más chico. ROMA",
    confirmar: "Hola Consu, ya agendé mi llamada y quiero confirmarla. ROMA"
  }
};
