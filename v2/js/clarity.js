// Microsoft Clarity: graba cómo se usa la app para poder mejorarla.
// Todo el texto y las imágenes van tapados (data-clarity-mask en index.html): se ven los toques
// y las pantallas, nunca patentes, clientes, precios ni fotos.
const PROYECTO = 'zmr1qql9bq'; // proyecto "Gianre" en clarity.microsoft.com (vacío = apagado)
const SITIO = 'gianre.vercel.app';

// Direcciones con algo secreto: el código del taller o la sesión que vuelve del mail.
const secreta = () => /#\/(unirse|vincular)\/|access_token|error_code/.test(location.hash);

export function iniciarClarity() {
  if (!PROYECTO || location.hostname !== SITIO) return;
  if (secreta()) {
    setTimeout(iniciarClarity, 2000);
    return;
  }
  window.clarity ||= function () {
    (window.clarity.q ||= []).push(arguments);
  };
  // Solo para medir el uso: nada de publicidad.
  window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  const sc = document.createElement('script');
  sc.async = true;
  sc.src = `https://www.clarity.ms/tag/${PROYECTO}`;
  document.head.append(sc);
}
