import * as S from './store.js';
import { h, fill, icon, logoMarca, plate, avatar, field, input, autosize, snack, cerrarSnackViejo } from './ui.js';
import { dibujarImagenes, dibujarRemito, archivoPNG, archivoPDF, FUENTES } from './report.js';
import * as Sync from './sync.js';
import { iniciarClarity } from './clarity.js';

const app = document.getElementById('app');

// ---------- Arranque

S.limpiarVacios();

let logoImg = null;
function cargarLogo() {
  const src = S.db.taller?.logo;
  logoImg = null;
  if (!src) return Promise.resolve();
  const img = new Image();
  logoImg = img;
  return new Promise((ok) => {
    img.onload = img.onerror = () => ok();
    img.src = src;
  });
}
cargarLogo();

// Sin esto, iOS no muestra el estado "apretado" (:active) de los botones.
document.addEventListener('touchstart', () => {}, { passive: true });

// La imagen se dibuja con Archivo: la dejamos cargada desde el inicio.
if (document.fonts) for (const f of FUENTES) document.fonts.load(f).catch(() => {});

const dlItems = h('datalist', { id: 'dl-items' });
const dlClientes = h('datalist', { id: 'dl-clientes' });
document.body.append(dlItems, dlClientes);
function refrescarListas() {
  dlItems.replaceChildren(...S.sugerencias().map((v) => h('option', { value: v })));
  dlClientes.replaceChildren(
    ...S.db.clientes.filter((c) => c.nombre).map((c) => h('option', { value: c.nombre })),
  );
}

// ---------- Navegación (hash + historial, el botón atrás de Android funciona)

const rutas = [
  [/^\/$/, vehiculos],
  [/^\/vehiculos$/, vehiculos],
  [/^\/nuevo$/, nuevo],
  [/^\/auto\/(\w+)(?:\/(resumen|diagnostico|reparacion|historial))?(?:\/(\w+))?(?:\/(km|enviar|enviado))?$/, vehiculo],
  [/^\/cliente\/(\w+)$/, fichaCliente],
  [/^\/diag\/(\w+)$/, (id) => S.getDiag(id) && vehiculo(S.getDiag(id).autoId, 'diagnostico', id)],
  [/^\/mail\/(\w+)$/, pantallaMail],
  [/^\/ajustes$/, ajustes],
  [/^\/ajustes\/datos$/, datosTaller],
  [/^\/ajustes\/equipo$/, equipoTaller],
];

let salir = null;
let enfocar = null;
let rutaActual = null;
const scrolls = {};
const ruta = () => location.hash.slice(1) || '/';
const profundidad = () => history.state?.depth ?? 0;

// Mientras está el logo del arranque no se anima el paso entre pantallas.
let arrancando = true;

// Cambiar de sección del mismo vehículo es una pestaña, no una pantalla nueva.
const autoDe = (r) => r?.match(/^\/auto\/(\w+)/)?.[1];

function go(p, { replace = false, nav } = {}) {
  const antes = rutaActual;
  history[replace ? 'replaceState' : 'pushState']({ depth: profundidad() + (replace ? 0 : 1) }, '', '#' + p);
  nav ??= !replace ? 'adelante' : autoDe(antes) && autoDe(antes) === autoDe(p) ? 'pestana' : null;
  render({ nav });
}

function volver(fallback = '/') {
  if (profundidad() > 0) history.back();
  else go(fallback, { replace: true, nav: 'atras' });
}

// Las opciones del menú son la base: no se apilan una arriba de otra.
// Un vehículo o un cliente quedan marcados en la opción desde la que se entró.
const SECCIONES = ['/', '/nuevo', '/ajustes'];
let seccionBase = '/';
const seccionDe = (r) => (/^\/nuevo/.test(r || '') ? '/nuevo' : /^\/ajustes/.test(r || '') ? '/ajustes' : SECCIONES.includes(r) ? r : seccionBase);
let tabPendiente = null;
function irA(r) {
  if (rutaActual === r) return scrollTo({ top: 0, behavior: 'smooth' });
  const d = profundidad();
  if (d > 0) {
    tabPendiente = r;
    history.go(-d);
    return;
  }
  go(r, { replace: true, nav: 'pestana' });
}

// En el celular: la pantalla nueva entra deslizando (o con fundido entre pestañas).
const animarPantallas = () =>
  !matchMedia('(prefers-reduced-motion: reduce)').matches && !matchMedia('(min-width: 1024px)').matches;
let transiciones = 0;
const PESTANA_AUTOS = ['/', '/vehiculos', '/nuevo'];
const CLASES_PASO = ['entra', 'entra-adelante', 'entra-atras', 'entra-pestana'];

function render({ pop = false, mantener = false, nav = pop ? 'atras' : null } = {}) {
  // Redibujar la misma pantalla (por un cambio que llegó) no es salir de ella.
  const misma = mantener && ruta() === rutaActual;
  // Lo que estaba escrito en un campo se guarda antes de cambiar de pantalla.
  if (!misma) document.activeElement?.blur?.();
  if (rutaActual) scrolls[rutaActual] = scrollY;
  const y = mantener ? scrollY : pop ? scrolls[ruta()] || 0 : 0;
  if (!mantener) cerrarSnackViejo();
  quitarCapa();
  if (!misma) salir?.();
  salir = null;
  const previa = rutaActual;
  rutaActual = ruta();
  // El buscador y el "+" son la misma pestaña: no se desliza de una a otra.
  const mismaPestana = !!previa && previa !== rutaActual && PESTANA_AUTOS.includes(previa) && PESTANA_AUTOS.includes(rutaActual);
  if (mismaPestana) nav = null;
  if (rutaActual === '/' || rutaActual === '/vehiculos') seccionBase = '/';
  let el = null;
  const v = rutaActual.match(/^\/(vincular|unirse)\/(\w+)$/);
  // Sin taller, o si quitaron este dispositivo del taller: iniciar sesión.
  const sinTaller = !S.db.taller || S.sync.sinAcceso;
  if (v) el = vinculando(v[2], v[1] === 'unirse');
  else if (sinTaller) el = rutaActual === '/escanear' ? escaner() : bienvenida();
  else {
    for (const [re, fn] of rutas) {
      const m = rutaActual.match(re);
      if (m) {
        el = fn(...m.slice(1));
        break;
      }
    }
  }
  if (!el) return go('/', { replace: true });
  const menus = () => pintarLateral(!v && !sinTaller);
  // Lo que quedó de una animación anterior se va ya.
  for (const s of app.querySelectorAll('.screen.sale')) s.remove();
  const viejo = app.querySelector('.screen');
  // Redibujar la misma pantalla no la hace aparecer de nuevo: así no parpadea.
  if (mantener || mismaPestana) el.classList.add('quieta');
  // Si la pantalla nueva abre el teclado, va sin animación: iOS solo lo abre en el mismo toque.
  if (viejo && nav && !mantener && !enfocar && !arrancando && animarPantallas()) {
    // Se mueven las dos pantallas de verdad (no fotos): al terminar no hay salto ni recarga.
    const r = viejo.getBoundingClientRect();
    viejo.classList.remove(...CLASES_PASO, 'quieta');
    Object.assign(viejo.style, { position: 'fixed', top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, margin: '0' });
    viejo.inert = true;
    viejo.classList.add('sale', `sale-${nav}`);
    el.classList.add('entra', `entra-${nav}`);
    menus();
    app.append(el);
    scrollTo(0, y);
    sombraBarra();
    const n = ++transiciones;
    setTimeout(
      () => {
        viejo.remove();
        // Queda quieta: si volviera a su animación de entrada, se vería como una recarga.
        if (n === transiciones) el.classList.replace('entra', 'quieta');
        el.classList.remove(...CLASES_PASO);
      },
      nav === 'pestana' ? 240 : 360,
    );
  } else {
    menus();
    app.replaceChildren(el);
    scrollTo(0, y);
    sombraBarra();
  }
  // Enfocar en el mismo toque que abrió la pantalla: así el teclado sube solo (iOS incluido).
  // Si solo se redibujó por un cambio que llegó, no se abre el teclado.
  if (enfocar && !misma) enfocar.focus({ preventScroll: true });
  enfocar = null;
}

const refrescar = () => render({ mantener: true });

// Capas (hojas y vista previa) también responden al botón atrás.
let capa = null;
let trasCerrar = null;

function abrirCapa(el) {
  quitarCapa();
  document.body.append(el);
  document.documentElement.classList.add('locked');
  history.pushState({ depth: profundidad(), capa: true }, '');
  capa = el;
}

function cerrarCapa(luego) {
  if (!capa) return luego?.();
  if (history.state?.capa) {
    trasCerrar = luego || null;
    history.back();
  } else {
    quitarCapa();
    luego?.();
  }
}

function quitarCapa() {
  if (!capa) return;
  const el = capa;
  capa = null;
  el.classList.add('closing');
  setTimeout(() => el.remove(), 220);
  document.documentElement.classList.remove('locked');
}

addEventListener('popstate', () => {
  if (capa) {
    quitarCapa();
    const f = trasCerrar;
    trasCerrar = null;
    f?.();
    return;
  }
  // Volvió a la base para ir a otra opción del menú.
  if (tabPendiente) {
    const r = tabPendiente;
    tabPendiente = null;
    if (ruta() !== r) history.replaceState({ depth: 0 }, '', '#' + r);
    return render({ nav: 'pestana' });
  }
  render({ pop: true });
});

function sombraBarra() {
  document.querySelector('.screen > .bar, .screen > .search')?.classList.toggle('scrolled', scrollY > 4);
}
addEventListener('scroll', sombraBarra, { passive: true });

// ---------- Menú de la compu (a la izquierda; en el celular no se ve)

let lateral = null;
function pintarLateral(visible) {
  document.body.classList.toggle('con-menu', visible);
  if (!visible) return;
  if (!lateral) {
    const item = (r, ic, texto) =>
      h('button', { class: 'lat-item', type: 'button', 'data-ruta': r, onclick: () => irA(r) }, icon(ic), texto);
    lateral = h(
      'aside',
      { class: 'lateral', 'aria-label': 'Menú' },
      h('div', { class: 'lat-taller' }, h('small', null, 'Gianre'), h('b', { class: 'lat-nombre' })),
      h(
        'nav',
        { class: 'lat-nav' },
        item('/', 'auto', 'Vehículos'),
        item('/nuevo', 'add', 'Nuevo diagnóstico'),
        item('/ajustes', 'taller', 'Taller'),
      ),
      h(
        'div',
        { class: 'lat-pie' },
        estadoNube(),
        h('button', { class: 'btn btn-gris btn-sm block', type: 'button', onclick: sumarMecanico }, icon('qr'), 'Sumar un mecánico'),
      ),
    );
    app.before(lateral);
  }
  fill(lateral.querySelector('.lat-nombre'), S.db.taller?.nombre || '');
  marcarSeccion(lateral.querySelectorAll('.lat-item'));
}

function marcarSeccion(botones) {
  // Taller no está en el menú del celular: queda marcada la opción desde la que se entró.
  let seccion = seccionDe(rutaActual);
  if (![...botones].some((b) => b.dataset.ruta === seccion)) seccion = seccionBase;
  for (const b of botones) {
    if (b.dataset.ruta === seccion) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

// ---------- Piezas comunes

const bar = (...kids) => h('header', { class: 'bar' }, ...kids);
const iconBtn = (name, label, onclick, cls = '') =>
  h('button', { class: `icon-btn ${cls}`, type: 'button', 'aria-label': label, title: label, onclick }, icon(name));
// Links con datos privados (teléfono, email o el código del taller): van como botón,
// así la dirección no queda escrita en la página y Clarity no la puede grabar.
const enlace = (url, attrs, ...kids) =>
  h(
    'button',
    {
      type: 'button',
      ...attrs,
      onclick: () => {
        if (url.startsWith('http')) window.open(url, '_blank', 'noopener');
        else location.href = url;
      },
    },
    ...kids,
  );
const backBtn = (fallback) => iconBtn('back', 'Volver', () => volver(fallback));
// Ocupa el lugar del botón que falta, así el título queda al centro.
const hueco = () => h('span', { class: 'icon-btn hueco', 'aria-hidden': 'true' });

// Dónde estás: Diagnóstico, Reparación o Cliente. Va arriba a la derecha.
const PILDORAS = { Diagnóstico: 'clipboard', Reparación: 'wrench', Cliente: 'persona' };
const pildora = (texto) => h('span', { class: 'pildora' }, icon(PILDORAS[texto] || 'clipboard'), texto);

// Arriba de cada pantalla de un auto: volver, el nombre del auto con la patente chica debajo, y algo a la derecha.
function cabAuto(a, { derecha = null, alVolver = null, extra = null, titulo = 'span' } = {}) {
  const c = a?.clienteId ? S.getCliente(a.clienteId) : null;
  const nombre = (a && (S.nombreAuto(a) || c?.nombre)) || '';
  const debajo = a?.patente || extra;
  return h(
    'header',
    { class: 'cab-auto' },
    iconBtn('back', 'Volver', alVolver || (() => volver(a?.id ? `/auto/${a.id}` : '/'))),
    h(
      'div',
      { class: 'cab-textos' },
      nombre ? h(titulo, { class: 'cab-nombre' }, nombre) : null,
      debajo ? h('span', { class: 'cab-patente' }, a?.patente ? plate(a.patente, 'chica') : null, extra) : null,
    ),
    derecha,
  );
}

// Los cinco pasos de un diagnóstico nuevo.
const PASOS = ['Auto', 'Cliente', 'Fallas', 'Km', 'Enviar'];
const pasosDiag = (n) =>
  h(
    'ol',
    { class: 'pasos-diag', 'aria-label': `Paso ${n} de 5: ${PASOS[n - 1]}` },
    PASOS.map((t, i) =>
      h(
        'li',
        { class: i + 1 < n ? 'hecho' : i + 1 === n ? 'aca' : null, 'aria-current': i + 1 === n ? 'step' : null },
        h('span', { class: 'paso-circulo' }, i + 1 < n ? icon('check') : String(i + 1)),
        t,
      ),
    ),
  );

// El estado de una falla, con su ícono: Urgente (triángulo), Pendiente (reloj), En buen estado (tilde).
const ICONO_ESTADO = { urgente: 'urgente', pronto: 'pendiente', bien: 'bien' };
const iconoEstado = (estado) => icon(ICONO_ESTADO[estado] || 'pendiente');

// Una persona para elegir cuando el nombre ya existe: se reconoce por sus autos.
const autosDeTexto = (c) =>
  S.autosDe(c.id).map((a) => [S.nombreAuto(a) || 'Auto', S.fmtPatente(a.patente)].filter(Boolean).join(' · '));

// "¿Cuál Nico?": nunca se une un auto a un cliente solo por el nombre. "Otro Nico" va primero.
function elegirCliente(nombre, elegido, alElegir, { nuevos = null } = {}) {
  const iguales = S.clientesConNombre(nombre);
  if (!iguales.length) return { iguales, nodos: nuevos ? [nuevos] : [] };
  const marca = (si) => h('span', { class: 'persona-marca', 'aria-hidden': 'true' }, si ? icon('check') : null);
  const otro = h(
    'button',
    { class: 'persona persona-otra', type: 'button', 'aria-pressed': String(elegido === 'otro'), onclick: () => alElegir('otro') },
    h('span', { class: 'inicial chica' }, icon('add')),
    h('span', { class: 'persona-textos' }, h('b', null, `Otro ${nombre}`)),
    marca(elegido === 'otro'),
  );
  const personas = iguales.map((c) =>
    h(
      'button',
      { class: 'persona', type: 'button', 'aria-pressed': String(elegido === c.id), onclick: () => alElegir(c.id) },
      h('span', { class: 'inicial' }, (c.nombre || '?').charAt(0).toUpperCase()),
      h('span', { class: 'persona-textos' }, h('b', null, c.nombre), autosDeTexto(c).map((t) => h('span', null, t))),
      marca(elegido === c.id),
    ),
  );
  return {
    iguales,
    nodos: [h('h2', { class: 'cual-tit' }, `¿Cuál ${nombre}?`), otro, elegido === 'otro' && nuevos ? nuevos : null, ...personas],
  };
}

function sacudir(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

function enterPasaA(desde, hacia) {
  desde.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    typeof hacia === 'function' ? hacia() : hacia.focus();
  });
}

function hoja(tituloHoja, contenido, { onSubmit, foco = false } = {}) {
  const form = h(
    'form',
    {
      class: 'sheet',
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        onSubmit?.();
      },
    },
    h('div', { class: 'grab' }),
    h('h2', null, tituloHoja),
    contenido,
  );
  abrirCapa(h('div', { class: 'layer' }, h('div', { class: 'scrim', onclick: () => cerrarCapa() }), form));
  if (foco) requestAnimationFrame(() => form.querySelector('input')?.focus());
  return form;
}

// Antes de borrar, una pregunta clara. "Cancelar" queda justo abajo.
function confirmarBorrado({ titulo, texto, boton = 'Eliminar', alConfirmar }) {
  hoja(
    titulo,
    [
      texto ? h('p', { class: 'hint confirmar-texto' }, texto) : null,
      h('button', { class: 'btn btn-peligro block', type: 'submit' }, icon('trash'), boton),
      h('button', { class: 'btn btn-ghost block', type: 'button', onclick: () => cerrarCapa() }, 'Cancelar'),
    ],
    { onSubmit: () => cerrarCapa(alConfirmar) },
  );
}

// Un auto se reconoce por la patente; si no la cargaron, por el cliente.
const identidad = (a, c, size = '') =>
  a.patente ? plate(a.patente, size) : h('span', { class: `ident ${size}` }, avatar(c, size));

const mayusculas = (t) => t.trim().replace(/(^|\s)(\p{L})/gu, (_, s, l) => s + l.toUpperCase());

// Tarjeta de un auto: el logo de la marca adelante, el modelo, el cliente, el aviso y la patente chica a la derecha.
function logoOInicial(a, c) {
  const marca = S.marcaDe(a);
  const logo = S.logoDe(marca);
  if (logo) return logoMarca(logo);
  const letra = (marca || c?.nombre || '?').trim().charAt(0).toUpperCase() || '?';
  return h('span', { class: 'inicial', 'aria-hidden': 'true' }, letra);
}

function filaAuto(a, c, { onclick, cls = '' } = {}) {
  const modelo = S.nombreAuto(a);
  const aviso = S.avisoAuto(a.id);
  return h(
    'button',
    { class: `auto ${cls}`, type: 'button', onclick: onclick || (() => go('/auto/' + a.id)) },
    h('span', { class: 'auto-logo' }, logoOInicial(a, c)),
    h(
      'span',
      { class: 'auto-textos' },
      h('b', null, modelo || c?.nombre || 'Sin datos'),
      modelo && c?.nombre ? h('span', null, c.nombre) : null,
      aviso ? h('em', { 'data-aviso': aviso.clave }, aviso.texto) : null,
    ),
    a.patente ? plate(a.patente, 'chica') : null,
  );
}

// ---------- Bienvenida: iniciar sesión con el QR del taller o con el email.
// Un email nuevo crea el taller y ahí se pide el nombre (un solo dato).

let conEmail = false;

const pantallaInicio = (...kids) =>
  h(
    'div',
    { class: 'screen bienvenida' },
    h(
      'div',
      { class: 'bienvenida-body' },
      h('img', { class: 'bienvenida-logo', src: 'logo-gianre.svg', alt: 'Gianre hnos', width: '150', height: '33' }),
      ...kids,
    ),
  );

function bienvenida() {
  // Entró con un email nuevo: falta el nombre del taller.
  if (S.sync.clave && !S.sync.sinAcceso) return pasoNombre();
  if (conEmail) {
    const pasos = h('div', { class: 'bienvenida-pasos' });
    pasosEmail(pasos, () => {
      conEmail = false;
      history.replaceState({ depth: 0 }, '', '#/');
      render();
    });
    return pantallaInicio(
      h('h1', null, 'Ingresá con tu email'),
      pasos,
      h(
        'button',
        {
          class: 'btn-text ya-uso',
          type: 'button',
          onclick: () => {
            conEmail = false;
            render();
          },
        },
        'Volver',
      ),
    );
  }
  return pantallaInicio(
    h('h1', null, 'Iniciar sesión'),
    S.sync.sinAcceso ? h('p', { class: 'lead' }, 'Este dispositivo ya no está conectado al taller. Volvé a iniciar sesión.') : null,
    h(
      'div',
      { class: 'bienvenida-acciones' },
      h('button', { class: 'btn btn-primary block', type: 'button', onclick: () => go('/escanear') }, icon('qr'), 'Escanear el QR del taller'),
      h(
        'button',
        {
          class: 'btn btn-ghost block',
          type: 'button',
          onclick: () => {
            conEmail = true;
            render();
          },
        },
        'Ingresar con email',
      ),
    ),
  );
}

function pasoNombre() {
  const nombre = input({
    class: 'input big',
    placeholder: 'Ej: Taller Rodríguez',
    autocapitalize: 'words',
    enterkeyhint: 'go',
    'aria-label': 'Nombre del taller',
  });
  const empezar = () => {
    const n = nombre.value.trim();
    if (!n) {
      nombre.focus();
      return sacudir(nombre);
    }
    S.db.taller = { nombre: n, telefono: '', direccion: '', logo: null };
    S.save();
    history.replaceState({ depth: 0 }, '', '#/');
    render();
  };
  enterPasaA(nombre, empezar);
  enfocar = nombre;
  return h(
    'div',
    { class: 'screen bienvenida' },
    h(
      'div',
      { class: 'bienvenida-body' },
      h('span', { class: 'marca-nombre' }, 'Gianre'),
      h('h1', null, 'Nombre del taller'),
      nombre,
      h('button', { class: 'btn btn-primary block', type: 'button', onclick: empezar }, 'Guardar y continuar', icon('flecha')),
    ),
  );
}

// ---------- Entrar con email: llega un código de 6 números

const emailValido = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.trim());

function errorEmail(e) {
  if (navigator.onLine === false || !e.status) return 'Sin internet. Probá de nuevo.';
  if (e.status === 429 || /rate/.test(e.codigo)) return 'Esperá un minuto y pedí otro código';
  if (e.codigo === 'email_address_not_authorized') return 'Todavía no se pueden mandar códigos a ese email';
  if (/otp|token|expired|invalid/i.test(`${e.codigo} ${e.message}`)) return 'Código incorrecto o vencido';
  return 'No se pudo. Probá de nuevo.';
}

// Los dos pasos (email y código) dentro de un contenedor; alTerminar se llama al entrar.
function pasosEmail(contenedor, alTerminar) {
  let email = '';
  const pasoEmail = () => {
    const campo = input({
      class: 'input big',
      type: 'email',
      inputmode: 'email',
      autocomplete: 'email',
      autocapitalize: 'off',
      placeholder: 'tu@email.com',
      enterkeyhint: 'send',
      'aria-label': 'Email',
      value: email,
    });
    const boton = h('button', { class: 'btn btn-primary block', type: 'button' }, 'Entrar');
    // Se entra solo con el email. Si la cuenta ya tiene
    // código (la del taller real), se manda el código como siempre.
    const enviar = async () => {
      const t = campo.value.trim();
      if (!emailValido(t)) {
        campo.focus();
        return sacudir(campo);
      }
      boton.disabled = true;
      fill(boton, 'Entrando…');
      const antes = S.db.taller ? null : [...app.childNodes];
      try {
        await Sync.entrarSoloEmail(t, () => antes && app.replaceChildren(esqueletoInicio()));
        alTerminar();
        return;
      } catch (e) {
        if (antes && !contenedor.isConnected) app.replaceChildren(...antes);
        if (!e.requiereCodigo) {
          boton.disabled = false;
          fill(boton, 'Entrar');
          return snack(errorEmail(e));
        }
      }
      fill(boton, 'Enviando código…');
      try {
        await Sync.pedirCodigoEmail(t);
        email = t;
        pasoCodigo();
      } catch (e) {
        boton.disabled = false;
        fill(boton, 'Entrar');
        snack(errorEmail(e));
      }
    };
    boton.addEventListener('click', enviar);
    enterPasaA(campo, enviar);
    fill(contenedor, campo, boton);
    requestAnimationFrame(() => campo.focus());
  };
  const pasoCodigo = () => {
    const campo = input({
      class: 'input big codigo',
      inputmode: 'numeric',
      autocomplete: 'one-time-code',
      maxlength: '6',
      placeholder: '000000',
      enterkeyhint: 'go',
      'aria-label': 'Código de 6 números',
    });
    const boton = h('button', { class: 'btn btn-primary block', type: 'button' }, 'Entrar');
    let entrando = false;
    const entrar = async () => {
      const c = campo.value.replace(/\D/g, '');
      if (c.length !== 6) {
        campo.focus();
        return sacudir(campo);
      }
      if (entrando) return;
      entrando = true;
      boton.disabled = true;
      fill(boton, 'Entrando…');
      // Sin datos en este equipo: apenas el código es válido se ve la pantalla cargando.
      const antes = S.db.taller ? null : [...app.childNodes];
      try {
        await Sync.entrarConEmail(email, c, () => antes && app.replaceChildren(esqueletoInicio()));
        alTerminar();
      } catch (e) {
        if (antes) app.replaceChildren(...antes);
        entrando = false;
        boton.disabled = false;
        fill(boton, 'Entrar');
        sacudir(campo);
        snack(errorEmail(e));
      }
    };
    campo.addEventListener('input', () => {
      campo.value = campo.value.replace(/\D/g, '').slice(0, 6);
      if (campo.value.length === 6) entrar();
    });
    boton.addEventListener('click', entrar);
    enterPasaA(campo, entrar);
    fill(
      contenedor,
      h('p', { class: 'enviado-a' }, `Código enviado a ${email}`),
      campo,
      boton,
      h('button', { class: 'btn-text', type: 'button', onclick: pasoEmail }, 'Cambiar email'),
    );
    requestAnimationFrame(() => campo.focus());
  };
  pasoEmail();
}

// Desde Ajustes o el aviso del inicio: el taller de este dispositivo queda guardado con el email.
function ingresarConEmailHoja() {
  const pasos = h('div', { class: 'bienvenida-pasos' });
  hoja('Ingresar con email', [pasos]);
  pasosEmail(pasos, () =>
    cerrarCapa(() => {
      refrescar();
      snack('Listo');
    }),
  );
}

// ---------- Instalar la app (solo en el celular)

let pedidoInstalar = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pedidoInstalar = e;
});
addEventListener('appinstalled', () => {
  pedidoInstalar = null;
  for (const b of document.querySelectorAll('.btn-instalar')) b.remove();
});
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esCelular = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(min-width: 1024px)').matches;

async function instalar() {
  if (pedidoInstalar) {
    pedidoInstalar.prompt();
    const r = await pedidoInstalar.userChoice.catch(() => null);
    if (r?.outcome === 'accepted') pedidoInstalar = null;
    return;
  }
  const iphone =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  hoja(
    'Instalar la app',
    [
      h(
        'ol',
        { class: 'pasos-instalar' },
        iphone
          ? [h('li', null, 'Tocá ', icon('compartir'), ' Compartir'), h('li', null, 'Elegí «Agregar a inicio»')]
          : [h('li', null, 'Abrí el menú ⋮ del navegador'), h('li', null, 'Elegí «Instalar app»')],
      ),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Listo'),
    ],
    { onSubmit: () => cerrarCapa() },
  );
}

// Pantallas de un solo mensaje (vinculando, listo): mismo formato que la bienvenida.
const pantallaCentro = (...kids) =>
  h('div', { class: 'screen bienvenida' }, h('div', { class: 'bienvenida-body' }, h('span', { class: 'marca-nombre' }, 'Gianre'), ...kids));

// ---------- Compu y celular: vincular dispositivos

const TEXTO_NUBE = {
  ok: 'Datos guardados en la nube',
  subiendo: 'Guardando en la nube…',
  'sin-conexion': 'Sin internet: se guarda cuando vuelva la señal',
  error: 'Error al guardar en la nube. Reintentando…',
  'sin-acceso': 'Este dispositivo ya no está conectado al taller',
  apagado: 'Guardando en la nube…',
};
function estadoNube(cls = '') {
  const el = h('p', { class: `nube ${cls}`, role: 'status' });
  const pintar = (e) => {
    el.dataset.estado = e;
    fill(el, icon(e === 'ok' ? 'nubeOk' : 'nube'), h('span', null, TEXTO_NUBE[e] || ''));
  };
  pintar(Sync.estado);
  Sync.alCambiarEstado((e) => el.isConnected && pintar(e));
  return el;
}

let vinculandoAhora = null;
// equipo = true: el link del QR del taller (#/unirse/CÓDIGO), el que escanean los mecánicos.
function vinculando(codigo, equipo = false) {
  // Si la pantalla se redibuja mientras conecta, no repetir el pedido.
  if (vinculandoAhora === codigo) return esqueletoInicio();
  vinculandoAhora = codigo;
  (equipo ? Sync.entrarConCodigo(codigo) : Sync.vincular(codigo))
    .finally(() => (vinculandoAhora = null))
    .then(() => {
      if (!equipo && enSafariDeIphone()) return listoEnSafari(codigo);
      history.replaceState({ depth: 0 }, '', '#/');
      render();
      snack(equipo ? `Iniciaste sesión en ${S.db.taller?.nombre || 'el taller'}` : 'Dispositivo conectado');
    })
    .catch(() => {
      app.replaceChildren(
        pantallaCentro(
          h('h1', null, 'No se pudo conectar'),
          h(
            'p',
            { class: 'lead' },
            equipo
              ? 'El QR cambió o no es válido. Pedile al dueño del taller que te lo muestre de nuevo.'
              : 'El código venció o no es válido. Pedí uno nuevo en el otro dispositivo.',
          ),
          h(
            'div',
            { class: 'bienvenida-acciones' },
            h('button', { class: 'btn btn-primary block', type: 'button', onclick: tengoCodigo }, 'Ingresar otro código'),
          ),
        ),
      );
    });
  return esqueletoInicio();
}

// Mientras bajan los datos del taller: bloques grises con la forma de la lista y un reflejo que pasa.
// Lo fijo (el logo) aparece al toque; solo titila lo que viene de los datos.
function esqueletoInicio() {
  const b = (ancho, alto, radio = alto / 2) => h('span', { class: 'bloque', style: `width:${ancho};height:${alto}px;border-radius:${radio}px` });
  const anchos = [['62%', '38%'], ['70%', '30%'], ['54%', '44%'], ['40%', '34%'], ['66%', '40%']];
  return h(
    'div',
    { class: 'screen inicio cargando', 'aria-busy': 'true' },
    h('p', { class: 'solo-lector', role: 'status' }, 'Cargando'),
    h(
      'header',
      { class: 'home-head' },
      h('img', { class: 'home-logo', src: 'logo-gianre.svg', alt: 'Gianre hnos', width: '150', height: '33' }),
      h('span', { class: 'icon-btn hueco', 'aria-hidden': 'true' }),
    ),
    h(
      'div',
      { class: 'carga', 'aria-hidden': 'true' },
      h('span', { class: 'carga-buscador' }),
      h('div', { class: 'carga-marcas' }, b('78px', 38), b('72px', 38), b('108px', 38), b('86px', 38)),
      h(
        'div',
        { class: 'autos' },
        anchos.map(([w1, w2]) =>
          h(
            'div',
            { class: 'carga-fila' },
            b('40px', 40),
            h('span', { class: 'carga-textos' }, b(w1, 15), b(w2, 12)),
            b('76px', 25, 6),
          ),
        ),
      ),
    ),
  );
}

// iPhone: el QR abre Safari, que no comparte datos con la app de la pantalla de inicio.
const enSafariDeIphone = () =>
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
  !(navigator.standalone === true || matchMedia('(display-mode: standalone)').matches);

const fmtCodigo = (c) => (c.match(/.{1,4}/g) || []).join(' ');

function listoEnSafari(codigo) {
  const limpio = codigo.replace(/[^a-z0-9]/gi, '').toUpperCase();
  pintarLateral(false);
  app.replaceChildren(
    pantallaCentro(
      h('h1', null, 'Dispositivo conectado'),
      h('p', { class: 'lead' }, 'Si tenés Gianre en la pantalla de inicio, abrilo, tocá «Ya uso Gianre en otro dispositivo» y escribí este código:'),
      h('div', { class: 'codigo-grande' }, fmtCodigo(limpio)),
      h(
        'div',
        { class: 'bienvenida-acciones' },
        h(
          'button',
          {
            class: 'btn btn-primary block',
            type: 'button',
            onclick: () => {
              history.replaceState({ depth: 0 }, '', '#/');
              render();
            },
          },
          'Seguir en el navegador',
        ),
      ),
    ),
  );
}

// Recordatorio en el inicio hasta que lo guarden (con "Ahora no" vuelve en una semana).
const KEY_RECORDAR = 'gianre:recordar-email';
function avisoCuenta() {
  let pospuesto = 0;
  try {
    pospuesto = Number(localStorage.getItem(KEY_RECORDAR)) || 0;
  } catch {}
  if (S.sync.email || pospuesto > Date.now() || !S.db.diagnosticos.some((d) => !S.vacio(d))) return null;
  const el = h(
    'div',
    { class: 'aviso' },
    h('b', null, 'Guardá tus datos con tu email'),
    h(
      'div',
      { class: 'aviso-acciones' },
      h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: ingresarConEmailHoja }, 'Ingresar con email'),
      h(
        'button',
        {
          class: 'btn-text',
          type: 'button',
          onclick: () => {
            try {
              localStorage.setItem(KEY_RECORDAR, String(Date.now() + 7 * 864e5));
            } catch {}
            el.remove();
          },
        },
        'Ahora no',
      ),
    ),
  );
  return el;
}

// ---------- Avisos de pendientes en el celular

const KEY_RECORDAR_AVISOS = 'gianre:recordar-avisos';

async function activarAvisosUI(boton) {
  const antes = boton?.textContent;
  if (boton) {
    boton.disabled = true;
    boton.textContent = 'Activando…';
  }
  try {
    await Sync.activarAvisos();
    snack('Avisos activados');
  } catch (e) {
    snack(e.permiso ? 'El celular no dio permiso para los avisos' : 'No se pudieron activar los avisos');
  }
  if (boton?.isConnected) {
    boton.disabled = false;
    boton.textContent = antes;
  }
  refrescar();
}

// Tarjeta en el inicio, una sola vez (o hasta "Ahora no"): solo donde los avisos pueden llegar.
function avisoAvisos() {
  let pospuesto = 0;
  try {
    pospuesto = Number(localStorage.getItem(KEY_RECORDAR_AVISOS)) || 0;
  } catch {}
  if (
    !Sync.avisosPosibles() ||
    Notification.permission !== 'default' ||
    pospuesto > Date.now() ||
    !S.db.diagnosticos.some((d) => !S.vacio(d))
  )
    return null;
  const activar = h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => activarAvisosUI(activar) }, icon('campana'), 'Activar avisos');
  const el = h(
    'div',
    { class: 'aviso' },
    h('b', null, 'Recibí los pendientes cada mañana'),
    h(
      'div',
      { class: 'aviso-acciones' },
      activar,
      h(
        'button',
        {
          class: 'btn-text',
          type: 'button',
          onclick: () => {
            try {
              localStorage.setItem(KEY_RECORDAR_AVISOS, String(Date.now() + 14 * 864e5));
            } catch {}
            el.remove();
          },
        },
        'Ahora no',
      ),
    ),
  );
  return el;
}

function tengoCodigo() {
  const campo = input({
    class: 'input big codigo',
    placeholder: 'Código',
    maxlength: '24',
    autocapitalize: 'characters',
    autocorrect: 'off',
    enterkeyhint: 'go',
    'aria-label': 'Código',
  });
  const boton = h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Conectar');
  hoja(
    'Ingresar código',
    [
      campo,
      boton,
    ],
    {
      foco: true,
      onSubmit: async () => {
        const c = campo.value.replace(/[^a-z0-9]/gi, '');
        if (c.length !== 8) return sacudir(campo);
        boton.disabled = true;
        fill(boton, 'Conectando…');
        try {
          await Sync.entrarConCodigo(c);
          cerrarCapa(() => {
            history.replaceState({ depth: 0 }, '', '#/');
            render();
            snack(`Iniciaste sesión en ${S.db.taller?.nombre || 'el taller'}`);
          });
        } catch {
          boton.disabled = false;
          fill(boton, 'Conectar');
          sacudir(campo);
          snack(navigator.onLine === false ? 'Sin internet. Conectate y probá de nuevo.' : 'Ese código venció o no es válido');
        }
      },
    },
  );
}

// QR para escanear con el celular + el mismo código para tipear en la compu.
let qrLib = null;
function cargarQR() {
  qrLib ||= new Promise((ok, mal) => {
    const sc = h('script', { src: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js' });
    sc.onload = () => ok(window.qrcode);
    sc.onerror = mal;
    document.head.append(sc);
  });
  return qrLib;
}

function dibujarQR(qrcode, texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  // Como imagen (no como dibujo suelto en la página): en la grabación de Clarity queda tapado.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#141414"/></svg>`;
  return h('img', { class: 'qr', alt: 'Código QR para sumar un mecánico', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
}

// El QR del taller: no vence y sirve para todo el equipo. Solo lo ve el dueño.
function sumarMecanico() {
  const cuerpo = h('div', { class: 'vincular' }, h('p', { class: 'hint' }, 'Preparando el QR…'));
  hoja('Sumar un mecánico', [cuerpo]).classList.add('centrada');
  Promise.all([Sync.codigoEquipo(), cargarQR()])
    .then(([codigo, qrcode]) => {
      const link = `${location.origin}${location.pathname}#/unirse/${codigo}`;
      const texto = `Entrá a ${S.db.taller?.nombre || 'nuestro taller'} en Gianre: ${link}`;
      fill(
        cuerpo,
        dibujarQR(qrcode, link),
        h('div', { class: 'codigo-grande' }, `${codigo.slice(0, 4)} ${codigo.slice(4)}`),
        enlace(
          `https://wa.me/?text=${encodeURIComponent(texto)}`,
          { class: 'btn btn-wa block' },
          icon('wa'),
          'Enviar por WhatsApp',
        ),
      );
    })
    .catch((e) =>
      fill(
        cuerpo,
        h(
          'p',
          { class: 'hint' },
          e?.status === 403 ? 'Solo el dueño del taller puede sumar a alguien.' : 'Necesitás internet para sumar a alguien. Probá cuando haya señal.',
        ),
      ),
    );
}

// ---------- Escanear el QR del taller con la cámara de la app (o escribir el código)
// En iPhone, la app de la pantalla de inicio no comparte datos con Safari: por eso escanea desde acá.

let jsqrLib = null;
function cargarJsQR() {
  jsqrLib ||= new Promise((ok, mal) => {
    const sc = h('script', { src: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js' });
    sc.onload = () => ok(window.jsQR);
    sc.onerror = () => {
      jsqrLib = null;
      mal(new Error('jsQR'));
    };
    document.head.append(sc);
  });
  return jsqrLib;
}

// Del QR sale el código: el link del taller o el código suelto.
function codigoDelQR(texto) {
  const m = String(texto).match(/#\/(?:unirse|vincular)\/([A-Za-z0-9]+)/);
  if (m) return m[1];
  const limpio = String(texto).replace(/[\s-]/g, '');
  return /^[A-Za-z0-9]{8}$/.test(limpio) ? limpio : null;
}

function escaner() {
  const video = h('video', { class: 'escaner-video', playsinline: '', muted: '', autoplay: '', 'aria-hidden': 'true' });
  const caja = h('div', { class: 'escaner-caja' }, video, h('span', { class: 'escaner-marco', 'aria-hidden': 'true' }));
  const estado = h('p', { class: 'escaner-estado', role: 'status' }, 'Abriendo la cámara…');
  const campo = input({
    class: 'input big codigo',
    placeholder: 'Código',
    maxlength: '24',
    autocapitalize: 'characters',
    autocorrect: 'off',
    autocomplete: 'off',
    enterkeyhint: 'go',
    'aria-label': 'Código del taller',
  });
  const boton = h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Entrar');
  let stream = null;
  let activo = true;
  let entrando = false;
  let mirar = () => {};
  const apagar = () => {
    activo = false;
    for (const t of stream?.getTracks() || []) t.stop();
    stream = null;
  };
  salir = apagar;

  async function entrar(codigo) {
    if (entrando) return;
    entrando = true;
    boton.disabled = true;
    fill(boton, 'Entrando…');
    fill(estado, 'Entrando al taller…');
    try {
      await Sync.entrarConCodigo(codigo);
      apagar();
      history.replaceState({ depth: 0 }, '', '#/');
      render();
      snack(`Iniciaste sesión en ${S.db.taller?.nombre || 'el taller'}`);
    } catch (e) {
      entrando = false;
      boton.disabled = false;
      fill(boton, 'Entrar');
      fill(
        estado,
        navigator.onLine === false || !e.status
          ? 'Sin internet. Conectate y probá de nuevo.'
          : 'Ese QR no es válido o ya cambió. Pedile al dueño que te lo muestre de nuevo.',
      );
      setTimeout(() => mirar(), 1500);
    }
  }

  async function camara() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin cámara');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!activo) return apagar();
      video.srcObject = stream;
      await video.play().catch(() => {});
      let detector = null;
      try {
        if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code'))
          detector = new BarcodeDetector({ formats: ['qr_code'] });
      } catch {}
      const jsQR = detector ? null : await cargarJsQR();
      if (!activo) return;
      caja.classList.add('lista');
      fill(estado);
      const cv = document.createElement('canvas');
      const cx = cv.getContext('2d', { willReadFrequently: true });
      mirar = async () => {
        if (!activo || entrando) return;
        let texto = null;
        try {
          if (video.readyState >= 2 && video.videoWidth) {
            if (detector) texto = (await detector.detect(video))[0]?.rawValue || null;
            else {
              const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
              cv.width = Math.round(video.videoWidth * k);
              cv.height = Math.round(video.videoHeight * k);
              cx.drawImage(video, 0, 0, cv.width, cv.height);
              const img = cx.getImageData(0, 0, cv.width, cv.height);
              texto = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data || null;
            }
          }
        } catch {}
        const codigo = texto && codigoDelQR(texto);
        if (codigo) return entrar(codigo);
        setTimeout(() => mirar(), 180);
      };
      mirar();
    } catch {
      apagar();
      activo = true;
      caja.classList.add('sin-camara');
      fill(estado, 'No se pudo abrir la cámara.');
    }
  }
  requestAnimationFrame(() => camara());

  return h(
    'div',
    { class: 'screen escaner' },
    h('header', { class: 'bar' }, backBtn('/')),
    h(
      'div',
      { class: 'escaner-body' },
      h('h1', null, 'Escaneá el QR del taller'),
      caja,
      estado,
      h(
        'form',
        {
          class: 'escaner-codigo',
          novalidate: true,
          onsubmit: (e) => {
            e.preventDefault();
            const c = campo.value.replace(/[^a-z0-9]/gi, '');
            if (c.length !== 8) return sacudir(campo);
            entrar(c);
          },
        },
        campo,
        boton,
      ),
    ),
  );
}

// Lo que se escribió en el buscador de Vehículos queda al volver.
let busqueda = '';


// ---------- Vehículos: buscador, píldoras de marcas y la lista

// Desde el buscador de Vehículos: lo que no existe se crea directo (va a los datos).
let nuevoCon = null;
let marcaFiltro = '';

// Píldoras: solo si hay más de una marca. "Todas" primero, después las más cargadas.
// Tocar la elegida la saca.
function filtroMarcas(autos, alCambiar) {
  const cuenta = new Map();
  for (const a of autos) {
    const m = S.marcaDe(a);
    if (m) cuenta.set(m, (cuenta.get(m) || 0) + 1);
  }
  const marcas = [...cuenta].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([m]) => m);
  if (marcaFiltro && !cuenta.has(marcaFiltro)) marcaFiltro = '';
  const filtro = h('nav', { class: 'marcas', 'aria-label': 'Filtrar por marca', hidden: marcas.length < 2 });
  const pildora = (m, label) =>
    h(
      'button',
      {
        class: 'marca',
        type: 'button',
        'data-marca': m,
        onclick: () => {
          marcaFiltro = marcaFiltro === m ? '' : m;
          marcar();
          alCambiar();
        },
      },
      logoMarca(S.logoDe(m)),
      label,
    );
  const marcar = () => {
    for (const b of filtro.children) b.setAttribute('aria-pressed', String(marcaFiltro === b.dataset.marca));
  };
  fill(filtro, pildora('', 'Todas'), marcas.map((m) => pildora(m, m)));
  marcar();
  // Al volver a la lista, la marca elegida queda a la vista.
  if (marcaFiltro)
    requestAnimationFrame(() => {
      const b = filtro.querySelector('[aria-pressed="true"]');
      if (b) filtro.scrollLeft = b.offsetLeft - 16;
    });
  return filtro;
}

// Lo que todavía no está cargado: una patente o un cliente nuevo.
function filaNueva(t, onclick) {
  const esPatente = S.parecePatente(t);
  return h(
    'button',
    { class: 'auto nueva', type: 'button', onclick },
    h('span', { class: 'auto-id' }, esPatente ? plate(S.normPatente(t)) : h('span', { class: 'avatar persona-nueva' }, icon('personaMas'))),
    h('span', { class: 'auto-titulo' }, esPatente ? 'Agregar' : mayusculas(t)),
    esPatente ? null : h('span', { class: 'auto-sub' }, 'Agregar cliente'),
    h('span', { class: 'auto-go', 'aria-hidden': 'true' }, icon('add')),
  );
}

function vehiculos() {
  const autos = S.db.autos;
  const lista = h('div', { class: 'autos' });
  const filtro = filtroMarcas(autos, () => {
    dibujar();
    scrollTo(0, 0);
  });

  const dibujar = () => {
    if (!autos.length) return lista.replaceChildren(vacioInicio());
    const t = busqueda.trim();
    const res = S.buscarAutos(busqueda).filter(({ a }) => !marcaFiltro || S.marcaDe(a) === marcaFiltro);
    // Una patente completa que no está cargada también se ofrece para crear.
    const patenteNueva = S.parecePatente(t) && S.normPatente(t).length >= 6 && !S.autoPorPatente(t);
    const crear =
      t.length >= 2 && (!res.length || patenteNueva)
        ? filaNueva(t, () => {
            nuevoCon = S.parecePatente(t) ? { patente: S.normPatente(t) } : { nombre: mayusculas(t) };
            go('/nuevo');
          })
        : null;
    lista.replaceChildren(
      ...[
        res.length ? null : h('p', { class: 'none' }, marcaFiltro && t ? `No hay ${marcaFiltro} con “${t}”` : `No está “${t}”`),
        crear,
        ...res.map(({ a, c }) => filaAuto(a, c)),
      ].filter(Boolean),
    );
  };

  dibujar();

  return h(
    'div',
    { class: 'screen inicio vehiculos' },
    h(
      'header',
      { class: 'home-head' },
      h('img', { class: 'home-logo', src: 'logo-gianre.svg', alt: 'Gianre hnos', width: '150', height: '33' }),
      iconBtn('settings', 'Taller', () => go('/ajustes'), 'solo-celu'),
    ),
    avisoCuenta() || avisoAvisos(),
    h(
      'div',
      { class: 'search' },
      autos.length
        ? h(
            'label',
            null,
            icon('search'),
            h('input', {
              type: 'search',
              value: busqueda,
              placeholder: 'Buscar',
              'aria-label': 'Buscar patente, cliente o modelo',
              autocomplete: 'off',
              spellcheck: 'false',
              enterkeyhint: 'search',
              oninput: (e) => {
                busqueda = e.target.value;
                dibujar();
              },
            }),
          )
        : null,
      h('button', { class: 'btn btn-primary solo-compu', type: 'button', onclick: () => irA('/nuevo') }, icon('add'), 'Nuevo diagnóstico'),
    ),
    filtro,
    lista,
    autos.length
      ? h('button', { class: 'fab', type: 'button', 'aria-label': 'Agregar vehículo', onclick: () => go('/nuevo') }, icon('add'))
      : h('div', { class: 'bottombar solo-celu' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('/nuevo') }, 'Agregar nuevo auto')),
  );
}

function vacioInicio() {
  return h(
    'div',
    { class: 'empty' },
    h('h3', null, 'Todavía no hay autos'),
  );
}

// ---------- Diagnóstico nuevo en un auto: si ya hay uno de hoy sin enviar, se sigue ese.
// Lo pendiente entra sin precio: se vuelve a presupuestar.
function nuevoDiagnostico(a) {
  const actual = S.diagsDe(a.id)[0];
  const d = actual && !actual.enviado && S.isoLocal(actual.fecha) === S.isoLocal(Date.now()) ? actual : S.nuevoDiag(a.id);
  for (const { it } of S.pendientesAuto(a.id)) {
    if (d.items.some((i) => S.fold(i.texto) === S.fold(it.texto))) continue;
    d.items.push({ id: S.uid(), texto: it.texto.trim(), estado: it.estado, precio: null, resultado: null, resultadoFecha: null });
  }
  S.save();
  diagEditable = d.id;
  return d;
}

// ---------- Diagnóstico nuevo, pasos 1 (Auto) y 2 (Cliente). Después vienen Fallas, Km y Enviar.

function nuevo() {
  const base = nuevoCon || {};
  nuevoCon = null;
  busqueda = '';
  const pantalla = h('div', { class: 'screen vehiculo sin-cabecera diag pasos-nuevo angosto' });
  const datos = { patente: base.patente ? S.fmtPatente(base.patente) : '', auto: '', nombre: base.nombre || '', telefono: '', email: '', cual: '' };
  const yaCargado = () => {
    const p = S.normPatente(datos.patente);
    return p ? S.autoPorPatente(p) : null;
  };
  const autoDeLosDatos = () => ({ ...S.separarAuto(datos.auto), patente: S.normPatente(datos.patente) });

  // Al volver del diagnóstico queda la pantalla del auto.
  function empezarCon(a) {
    const d = nuevoDiagnostico(a);
    history.replaceState({ depth: profundidad() }, '', `#/auto/${a.id}`);
    go(`/auto/${a.id}/diagnostico/${d.id}`);
  }

  function pasoAuto(conTeclado) {
    const pat = input({ value: datos.patente, autocapitalize: 'characters', maxlength: '10', placeholder: 'AB 123 CD', enterkeyhint: 'next', 'aria-label': 'Patente' });
    const mod = input({ value: datos.auto, autocapitalize: 'words', enterkeyhint: 'next', 'aria-label': 'Auto' });
    const vista = h('div', { class: 'paso-patente', 'aria-hidden': 'true' });
    const pintarVista = () => {
      fill(vista, plate(S.normPatente(pat.value), 'del-paso'));
      mod.placeholder = `Fiat Cronos ${S.anioPorPatente(pat.value) || 2020}`;
    };
    pat.addEventListener('input', () => {
      // La patente se acomoda sola: AD 482 KJ / ABC 123.
      const f = S.fmtPatente(pat.value);
      if (S.parecePatente(pat.value) && f.includes(' ') && f !== pat.value && pat.selectionStart === pat.value.length) pat.value = f;
      datos.patente = pat.value;
      // Si el auto ya está cargado, se completa solo.
      const a = yaCargado();
      if (a && !mod.value.trim()) mod.value = S.nombreAuto(a);
      pintarVista();
    });
    mod.addEventListener('input', () => (datos.auto = mod.value));
    enterPasaA(pat, mod);
    pintarVista();
    const seguir = () => {
      datos.patente = pat.value;
      datos.auto = mod.value;
      if (!S.normPatente(pat.value) && !mod.value.trim()) {
        pat.focus();
        return sacudir(pat);
      }
      const a = yaCargado();
      if (a) {
        const { modelo, anio } = S.separarAuto(mod.value);
        a.modelo ||= modelo;
        a.anio ||= anio;
        S.save();
        // Si ya tiene cliente, se sigue directo con las fallas.
        if (S.getCliente(a.clienteId)) return empezarCon(a);
      }
      pasoCliente(true);
    };
    enterPasaA(mod, seguir);
    fill(
      pantalla,
      cabAuto(null, { derecha: pildora('Diagnóstico'), alVolver: () => volver('/') }),
      pasosDiag(1),
      h(
        'form',
        { class: 'paso-form sube', novalidate: true, onsubmit: (e) => (e.preventDefault(), seguir()) },
        vista,
        h('div', { class: 'fields' }, field('Patente', pat), field('Auto', mod)),
        h('div', { class: 'bottombar' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Continuar')),
      ),
    );
    scrollTo(0, 0);
    if (conTeclado) pat.focus({ preventScroll: true });
    return pat;
  }

  function pasoCliente(conTeclado) {
    refrescarListas();
    const nom = input({ value: datos.nombre, autocapitalize: 'words', placeholder: 'Nico', list: 'dl-clientes', enterkeyhint: 'next', 'aria-label': 'Nombre' });
    const tel = input({ value: datos.telefono, type: 'tel', inputmode: 'tel', placeholder: '351 555 0101', enterkeyhint: 'next' });
    const em = input({ value: datos.email, type: 'email', inputmode: 'email', autocapitalize: 'off', placeholder: 'Opcional', enterkeyhint: 'done' });
    tel.addEventListener('input', () => (datos.telefono = tel.value));
    em.addEventListener('input', () => (datos.email = em.value));
    const nuevos = h('div', { class: 'fields sube' }, field('WhatsApp', tel), field('Email', em));
    const zona = h('div', { class: 'elegir-cliente' });
    const continuar = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Continuar');
    const pintarZona = () => {
      const nombre = nom.value.trim();
      const iguales = S.clientesConNombre(nombre);
      if (datos.cual !== 'otro' && !iguales.some((c) => c.id === datos.cual)) datos.cual = '';
      const r = elegirCliente(nombre, datos.cual, (id) => {
        datos.cual = id;
        pintarZona();
        if (id === 'otro') requestAnimationFrame(() => tel.focus());
      }, { nuevos: nombre ? nuevos : null });
      fill(zona, r.nodos);
      continuar.disabled = !!(r.iguales.length && !datos.cual);
    };
    nom.addEventListener('input', () => {
      datos.nombre = nom.value;
      pintarZona();
    });
    enterPasaA(nom, () => (S.clientesConNombre(nom.value).length ? nom.blur() : tel.focus()));
    enterPasaA(tel, em);
    const terminar = () => {
      const nombre = nom.value.trim();
      const telefono = tel.value.trim();
      const email = em.value.trim().toLowerCase();
      if (email && !emailValido(email)) {
        em.focus();
        return sacudir(em);
      }
      if (S.clientesConNombre(nombre).length && !datos.cual) return sacudir(zona);
      let c = null;
      if (datos.cual && datos.cual !== 'otro') c = S.getCliente(datos.cual);
      else if (telefono || email) c = S.clientePara({ nombre, telefono, email });
      else if (nombre) c = S.clienteNuevo({ nombre });
      const { modelo, anio, patente } = autoDeLosDatos();
      let a = patente ? S.autoPorPatente(patente) : null;
      if (a) {
        if (c) a.clienteId = c.id;
        a.modelo ||= modelo;
        a.anio ||= anio;
      } else {
        a = S.crearAuto({ patente, modelo, anio, clienteId: c?.id || null });
      }
      S.save();
      empezarCon(a);
    };
    enterPasaA(em, terminar);
    fill(
      pantalla,
      cabAuto(autoDeLosDatos(), { derecha: pildora('Diagnóstico'), alVolver: () => pasoAuto(false) }),
      pasosDiag(2),
      h(
        'form',
        { class: 'paso-form sube', novalidate: true, onsubmit: (e) => (e.preventDefault(), terminar()) },
        h('div', { class: 'fields' }, field('Nombre', nom)),
        zona,
        h('div', { class: 'bottombar' }, continuar),
      ),
    );
    pintarZona();
    scrollTo(0, 0);
    if (conTeclado) nom.focus({ preventScroll: true });
    return nom;
  }

  // Desde el buscador del inicio: con la patente se arranca en el paso 1; con un nombre, en el 2.
  enfocar = base.nombre && !base.patente ? (pasoAuto(false), pasoCliente(false)) : pasoAuto(false);
  return pantalla;
}

// Los datos del auto y del cliente: los mismos campos al agregar y al corregir.
// patente: null = no se pide (ya se sabe).
function camposAuto({ patente, auto, nombre = '', telefono = '', email = '', anioDe = '', cliente = true, conSugerencias = true }) {
  const pat = patente == null ? null : input({ value: patente, autocapitalize: 'characters', maxlength: '10', placeholder: 'AB 123 CD' });
  const mod = input({ value: auto, autocapitalize: 'words', enterkeyhint: 'next' });
  const nom = input({ value: nombre, autocapitalize: 'words', placeholder: 'Nombre', list: conSugerencias ? 'dl-clientes' : null, enterkeyhint: 'next' });
  const tel = input({ value: telefono, type: 'tel', inputmode: 'tel', placeholder: '351 555 0101', enterkeyhint: 'next' });
  const em = input({ value: email, type: 'email', inputmode: 'email', autocapitalize: 'off', placeholder: 'Opcional', enterkeyhint: 'done' });
  // El año que corresponde a la patente se ve como ejemplo; no se guarda solo.
  const ejemplo = (p) => (mod.placeholder = `Fiat Cronos ${S.anioPorPatente(p) || 2020}`);
  ejemplo(pat ? pat.value : anioDe);
  pat?.addEventListener('input', () => ejemplo(pat.value));
  return {
    pat,
    auto: mod,
    nom,
    tel,
    em,
    lista: h(
      'div',
      { class: 'fields' },
      pat ? field('Patente', pat) : null,
      field('Auto', mod),
      cliente ? [field('Cliente', nom), field('WhatsApp', tel), field('Email', em)] : null,
    ),
  };
}

// ---------- Diagnóstico: se escribe como un mensaje de WhatsApp, una falla por renglón

// El ya enviado que se está corrigiendo.
let diagEditable = null;

// Sin enviar, se escribe. Enviado, se lee (salvo que lo estén corrigiendo).
const seEscribe = (d) => diagEditable === d.id || S.vacio(d) || !d.enviado;

function pantallaDiagnostico(d, a) {
  const partes = seEscribe(d) ? editorPartes(d, a) : enviadoPartes(d, a);
  return h(
    'div',
    { class: `screen vehiculo sin-cabecera diag ${partes.clase}` },
    partes.cuerpo,
    h('div', { class: 'bottombar' }, partes.abajo),
  );
}

// Lo que se usa poco va adentro de "···".
const botonMas = (opciones) =>
  h(
    'button',
    { class: 'btn-circulo envio-mas', type: 'button', 'aria-label': 'Más opciones', title: 'Más opciones', onclick: () => masOpciones(opciones()) },
    icon('mas'),
  );

function masOpciones(opciones) {
  hoja(
    'Más opciones',
    h(
      'div',
      { class: 'mas-lista' },
      opciones.filter(Boolean).map((o) =>
        h(
          'button',
          {
            class: `mas-op${o.peligro ? ' peligro' : ''}`,
            type: 'button',
            // Compartir e imprimir tienen que salir del mismo toque; el resto espera a que baje la hoja.
            onclick: () => (o.directo ? o.hacer() : cerrarCapa(o.hacer)),
          },
          icon(o.icono),
          o.texto,
        ),
      ),
    ),
  ).classList.add('sin-titulo');
}

// Por WhatsApp va el remito en PDF; si prefieren, la imagen cuadrada.
const opcionImagen = (d) => ({ icono: 'image', texto: 'Enviar como imagen', directo: true, hacer: () => enviar(d, 'png') });
const opcionMail = (d) => ({ icono: 'mail', texto: 'Enviar por mail', hacer: () => enviarPorEmail(d) });
const opcionImprimir = (d) => ({
  icono: 'imprimir',
  texto: 'Imprimir',
  directo: true,
  hacer: () => {
    imprimirRemito(d);
    cerrarCapa();
  },
});
const opcionEliminar = (d, a) => ({ icono: 'trash', texto: 'Eliminar', peligro: true, hacer: () => eliminarDiagnostico(d, a) });

function eliminarDiagnostico(d, a) {
  const borrar = () => {
    const tenia = !S.vacio(d);
    const deshacer = S.borrarDiag(d.id);
    S.save();
    salir = null;
    diagEditable = null;
    volver(`/auto/${a.id}`);
    if (tenia)
      snack('Diagnóstico eliminado', 'Deshacer', () => {
        deshacer();
        refrescar();
      });
  };
  // Si todavía no tiene nada, no hay nada que perder.
  if (S.vacio(d)) return borrar();
  confirmarBorrado({
    titulo: 'Eliminar diagnóstico',
    texto: 'Se borra con todas sus fallas, en todos tus dispositivos.',
    boton: 'Eliminar diagnóstico',
    alConfirmar: borrar,
  });
}

const cabezaTrabajo = (a, titulo, abajo, boton) =>
  h('div', { class: 'cab-trabajo' }, cabAuto(a, { derecha: boton || pildora(titulo) }), abajo ? h('div', { class: 'cab-abajo' }, abajo) : null);

const soloNumero = (t) => {
  const n = parseInt(String(t).replace(/\D/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function editorPartes(d, a) {
  refrescarListas();
  // Sin enviar: es el paso 3 de 5. Ya enviado y abierto para corregir: termina con "Listo".
  const enPasos = !d.enviado;
  salir = () => {
    confirmar();
    if (S.vacio(d)) S.borrarDiag(d.id);
    S.save();
    diagEditable = null;
  };
  // Se guarda solo con cada cambio; la marca "Guardado" lo hace visible.
  const marcaGuardado = h('small', { class: 'guardado', hidden: true }, icon('check'), 'Guardado');
  const guardar = () => {
    S.save();
    marcaGuardado.hidden = false;
    programarPrevia();
  };
  const lista = h('div', { class: 'fallas' });
  const filas = new Map();

  const nuevoItem = h('input', {
    placeholder: 'Agregar falla',
    list: 'dl-items',
    autocomplete: 'off',
    autocapitalize: 'sentences',
    enterkeyhint: 'enter',
    'aria-label': 'Agregar falla',
    onblur: () => confirmar(),
    // Si pegan una lista (ej: copiada de WhatsApp), cada renglón es una falla.
    onpaste: (e) => {
      const t = e.clipboardData?.getData('text') || '';
      if (!/\n/.test(t)) return;
      e.preventDefault();
      for (const l of t.split(/\r?\n/)) {
        const { texto, estado } = S.interpretarLinea(l);
        if (texto) agregar(texto, estado);
      }
    },
  });
  enterPasaA(nuevoItem, () => confirmar());

  function confirmar() {
    const { texto, estado } = S.interpretarLinea(nuevoItem.value);
    nuevoItem.value = '';
    if (texto) agregar(texto, estado);
  }

  function agregar(texto, estado) {
    const it = { id: S.uid(), texto, estado, precio: null, resultado: null, resultadoFecha: null };
    d.items.push(it);
    guardar();
    lista.append(filaItem(it, true));
    sumar();
  }

  function filaItem(it, animar = false) {
    const txt = autosize(
      h('textarea', {
        rows: '1',
        value: it.texto,
        autocomplete: 'off',
        autocapitalize: 'sentences',
        enterkeyhint: 'done',
        'aria-label': 'Falla',
        oninput: (e) => {
          it.texto = e.target.value.replace(/\n/g, ' ');
          guardar();
        },
        onblur: () => {
          if (!it.texto.trim()) quitar(it, false);
        },
      }),
    );
    enterPasaA(txt, () => txt.blur());
    // La prioridad cambia con un toque en el color o en la palabra: Pendiente → Urgente → Buen estado.
    const girar = () => {
      it.estado = S.SIGUIENTE[it.estado];
      pintarEstado();
      punto.classList.remove('tap');
      void punto.offsetWidth;
      punto.classList.add('tap');
      guardar();
      sumar();
    };
    const punto = h('button', { class: 'falla-punto', type: 'button', onclick: girar }, iconoEstado(it.estado));
    const palabra = h('button', { class: 'falla-estado', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: girar });
    const pintarEstado = () => {
      row.dataset.estado = it.estado;
      fill(punto, iconoEstado(it.estado));
      // Lo que está en buen estado no lleva precio.
      precioCampo.classList.toggle('plegado', it.estado === 'bien');
      precio.tabIndex = it.estado === 'bien' ? -1 : 0;
      palabra.textContent = S.ESTADO_LABEL[it.estado];
      punto.setAttribute('aria-label', `Prioridad: ${S.ESTADO_LABEL[it.estado]}. Tocá para cambiar.`);
    };
    const precio = h('input', {
      inputmode: 'numeric',
      autocomplete: 'off',
      placeholder: '0',
      'aria-label': `Precio de ${it.texto}`,
      value: it.precio ? Number(it.precio).toLocaleString('es-AR') : '',
      oninput: (e) => {
        it.precio = soloNumero(e.target.value);
        e.target.value = it.precio ? it.precio.toLocaleString('es-AR') : '';
        guardar();
        sumar();
      },
    });
    enterPasaA(precio, () => precio.blur());
    const precioCampo = h('label', { class: 'falla-precio' }, h('span', null, '$'), precio);
    const row = h(
      'div',
      { class: `falla${animar ? ' nuevo' : ''}` },
      S.hecho(it) ? h('span', { class: 'falla-punto lista', 'aria-hidden': 'true' }, icon('check')) : punto,
      h(
        'div',
        { class: 'falla-cuerpo' },
        txt,
        h(
          'div',
          { class: 'falla-pie' },
          S.hecho(it) ? h('span', { class: 'falla-hecha' }, textoHecho(it)) : palabra,
          // Aparece al tocar la falla.
          h(
            'button',
            {
              class: 'falla-quitar',
              type: 'button',
              onclick: () =>
                it.texto.trim()
                  ? confirmarBorrado({
                      titulo: 'Quitar falla',
                      texto: it.texto.trim(),
                      boton: 'Quitar falla',
                      alConfirmar: () => quitar(it, true),
                    })
                  : quitar(it, false),
            },
            'Quitar',
          ),
        ),
      ),
      precioCampo,
    );
    pintarEstado();
    row.addEventListener('focusin', () => {
      for (const f of lista.querySelectorAll('.falla.activa')) if (f !== row) f.classList.remove('activa');
      row.classList.add('activa');
    });
    // Un momento de espera: así el toque en "Quitar" llega.
    row.addEventListener('focusout', () => setTimeout(() => row.contains(document.activeElement) || row.classList.remove('activa'), 300));
    filas.set(it.id, row);
    return row;
  }

  function quitar(it, conDeshacer) {
    const i = d.items.indexOf(it);
    if (i < 0) return;
    d.items.splice(i, 1);
    guardar();
    filas.get(it.id)?.remove();
    sumar();
    if (conDeshacer && it.texto.trim()) {
      snack(`Falla quitada: “${it.texto.trim()}”`, 'Deshacer', () => {
        if (!S.getDiag(d.id)) return;
        if (!d.items.some((x) => x.id === it.id)) d.items.splice(Math.min(i, d.items.length), 0, it);
        guardar();
        // Si la pantalla se redibujó mientras tanto, se vuelve a dibujar con la falla.
        if (!lista.isConnected) return refrescar();
        for (const x of d.items) if (filas.get(x.id)) lista.append(filas.get(x.id));
        sumar();
      });
    }
  }

  for (const it of S.porSemaforo(d.items)) lista.append(filaItem(it));

  const km = h('input', {
    inputmode: 'numeric',
    placeholder: '0',
    autocomplete: 'off',
    value: S.fmtKm(d.km),
    oninput: (e) => {
      d.km = soloNumero(e.target.value);
      e.target.value = S.fmtKm(d.km);
      guardar();
    },
  });
  enterPasaA(km, () => km.blur());

  const nota = autosize(
    h('textarea', {
      class: 'input nota',
      rows: '2',
      placeholder: 'Observación',
      'aria-label': 'Observación',
      value: d.nota || '',
      oninput: (e) => {
        d.nota = e.target.value;
        guardar();
        sumar();
      },
    }),
  );
  const notaBox = h('div', { class: 'nota-box', hidden: !(d.nota || '').trim() }, nota);

  const opciones = () => [
    opcionMail(d),
    opcionImagen(d),
    opcionImprimir(d),
    notaBox.hidden
      ? {
          icono: 'nota',
          texto: 'Agregar observación',
          hacer: () => {
            notaBox.hidden = false;
            nota.focus();
          },
        }
      : null,
    opcionEliminar(d, a),
  ];

  const totales = [];
  function sumar() {
    const t = S.suma(d.items.filter((i) => i.texto.trim()));
    for (const el of totales) {
      fill(el, h('span', null, 'Total'), h('b', null, S.fmtPrecio(t)));
      el.hidden = !t;
    }
  }
  function tarjetaEnvio(enCelu) {
    const total = h('div', { class: 'envio-total' });
    totales.push(total);
    return h(
      'div',
      { class: 'envio' },
      total,
      h(
        'div',
        { class: 'envio-botones' },
        h(
          'button',
          { class: 'btn btn-wa', type: 'button', onclick: () => enviar(d, enCelu ? 'remito' : formatoPrevia) },
          icon('wa'),
          d.enviado ? 'Enviar de nuevo' : 'Enviar por WhatsApp',
        ),
        botonMas(opciones),
      ),
    );
  }

  // En la compu, al lado: cómo lo recibe el cliente, al instante.
  const previaHojas = h('div', { class: 'previa-hojas' });
  const previaOpciones = h('div', { class: 'segmento', role: 'tablist', 'aria-label': 'Formato' });
  let previaTimer = 0;
  function pintarPrevia() {
    clearTimeout(previaTimer);
    if (!esCompu.matches || !previaHojas.isConnected) return;
    pintarOpciones(previaOpciones, pintarPrevia);
    if (S.vacio(d)) return fill(previaHojas);
    const datos = datosReporte(d);
    const hojas = formatoPrevia === 'remito' ? dibujarRemito({ ...datos, numero: d.remito || S.siguienteRemito() }) : dibujarImagenes(datos);
    fill(
      previaHojas,
      S.db.taller?.logo
        ? null
        : h('button', { class: 'sumar-logo', type: 'button', onclick: () => elegirLogo(pintarPrevia) }, icon('image'), 'Agregar el logo del taller'),
      h('div', { class: `hojas ${formatoPrevia === 'remito' ? 'pdf' : 'png'}` }, hojas),
    );
  }
  function programarPrevia() {
    clearTimeout(previaTimer);
    if (esCompu.matches) previaTimer = setTimeout(pintarPrevia, 450);
  }
  esCompu.addEventListener('change', pintarPrevia);
  const salirEditor = salir;
  salir = () => {
    clearTimeout(previaTimer);
    esCompu.removeEventListener('change', pintarPrevia);
    salirEditor();
  };
  requestAnimationFrame(pintarPrevia);

  // Diagnóstico nuevo: el teclado ya abierto, listo para escribir.
  if (!d.items.length) enfocar = nuevoItem;

  // "Listo": para terminar de corregir uno que ya se envió.
  const listo = d.enviado
    ? h(
        'button',
        {
          class: 'btn btn-listo btn-primary',
          type: 'button',
          onclick: () => {
            confirmar();
            S.save();
            diagEditable = null;
            refrescar();
            scrollTo(0, 0);
          },
        },
        icon('check'),
        'Listo',
      )
    : null;

  const cuerpo = h(
    'div',
    { class: 'editor-cols' },
    h(
      'div',
      { class: 'editor-main' },
      h(
        'section',
        { class: 'tarjeta-fallas', 'aria-label': 'Fallas' },
        lista,
        h('label', { class: 'falla-agregar' }, h('span', { class: 'plus' }, icon('add')), nuevoItem),
      ),
      enPasos ? null : h('label', { class: 'km-fila' }, h('span', null, 'Kilómetros'), km),
      notaBox,
    ),
    h(
      'aside',
      { class: 'previa', 'aria-label': 'Vista previa' },
      h('div', { class: 'previa-head' }, h('h2', null, 'Vista previa'), previaOpciones),
      previaHojas,
      enPasos ? tarjetaSeguir() : tarjetaEnvio(false),
    ),
  );
  function seguir() {
    confirmar();
    if (S.vacio(d)) {
      sacudir(nuevoItem);
      return snack('Agregá al menos una falla');
    }
    S.save();
    go(`/auto/${a.id}/diagnostico/${d.id}/km`);
  }
  // Paso 3: el total y Continuar (abajo en el celular, a la derecha en la compu).
  function tarjetaSeguir() {
    const total = h('div', { class: 'envio-total' });
    totales.push(total);
    return h('div', { class: 'envio' }, total, h('button', { class: 'btn btn-primary', type: 'button', onclick: seguir }, 'Continuar'));
  }
  const abajo = enPasos ? tarjetaSeguir() : tarjetaEnvio(true);
  sumar();
  const arriba = enPasos ? [cabAuto(a, { derecha: pildora('Diagnóstico') }), pasosDiag(3)] : cabezaTrabajo(a, 'Diagnóstico', marcaGuardado, listo);
  return { cuerpo: [arriba, cuerpo], abajo, clase: enPasos ? 'editor en-pasos' : 'editor' };
}

const textoHecho = (it) => {
  if (!it.resultadoFecha) return 'Hecho';
  return S.isoLocal(it.resultadoFecha) === S.isoLocal(Date.now()) ? 'Hecho hoy' : `Hecho el ${S.fmtFecha(it.resultadoFecha)}`;
};

// ---------- Paso 4: los kilómetros (se pueden saltar)

function pantallaKm(d, a) {
  const antes = S.ultimoKm(a.id);
  const km = h('input', {
    class: 'km-numero',
    inputmode: 'numeric',
    autocomplete: 'off',
    placeholder: antes ? S.fmtKm(antes) : '0',
    'aria-label': 'Kilómetros',
    value: S.fmtKm(d.km),
    oninput: (e) => {
      d.km = soloNumero(e.target.value);
      e.target.value = S.fmtKm(d.km);
      S.save();
    },
  });
  const seguir = () => {
    S.save();
    go(`/auto/${a.id}/diagnostico/${d.id}/enviar`);
  };
  enterPasaA(km, seguir);
  enfocar = km;
  return h(
    'div',
    { class: 'screen vehiculo sin-cabecera diag paso-km angosto' },
    cabAuto(a, { derecha: pildora('Diagnóstico') }),
    pasosDiag(4),
    h('label', { class: 'km-grande sube' }, h('span', { class: 'km-pregunta' }, '¿Cuántos km tiene?'), h('span', { class: 'km-caja' }, km, h('span', null, 'km'))),
    h(
      'div',
      { class: 'bottombar columna' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: seguir }, 'Continuar'),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: seguir }, 'Saltar'),
    ),
  );
}

// ---------- Paso 5: lo que se va a mandar, y Enviar

const datoResumen = (etiqueta, valor) => h('div', { class: 'resumen-dato' }, h('span', null, etiqueta), h('b', null, valor));

function hojaNota(d) {
  const nota = autosize(h('textarea', { class: 'input nota', rows: '3', placeholder: 'Observación', 'aria-label': 'Observación', value: d.nota || '' }));
  hoja('Observación', [nota, h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar')], {
    onSubmit: () => {
      d.nota = nota.value;
      S.save();
      cerrarCapa(refrescar);
    },
  });
  requestAnimationFrame(() => nota.focus());
}

function pantallaEnviar(d, a) {
  const c = S.getCliente(a.clienteId);
  const items = S.porSemaforo(d.items.filter((i) => i.texto.trim()));
  const total = S.suma(items);
  const fila = (it) =>
    h(
      'div',
      { class: 'resumen-falla', 'data-estado': it.estado },
      h('span', { class: 'resumen-estado', role: 'img', 'aria-label': S.ESTADO_LABEL[it.estado] }, iconoEstado(it.estado)),
      h('b', null, it.texto.trim()),
      it.precio && it.estado !== 'bien' ? h('span', null, S.fmtPrecio(it.precio)) : null,
    );
  const opciones = () => [
    opcionMail(d),
    opcionImagen(d),
    opcionImprimir(d),
    { icono: 'nota', texto: (d.nota || '').trim() ? 'Editar observación' : 'Agregar observación', hacer: () => hojaNota(d) },
    opcionEliminar(d, a),
  ];
  return h(
    'div',
    { class: 'screen vehiculo sin-cabecera diag paso-enviar angosto' },
    cabAuto(a, { derecha: pildora('Diagnóstico') }),
    pasosDiag(5),
    h(
      'section',
      { class: 'tarjeta resumen sube', 'aria-label': 'Diagnóstico' },
      items.map(fila),
      total ? h('div', { class: 'resumen-total' }, h('span', null, 'Total'), h('b', null, S.fmtPrecio(total))) : null,
    ),
    c || d.km
      ? h(
          'section',
          { class: 'tarjeta resumen sube', 'aria-label': 'Cliente y kilómetros' },
          c?.nombre ? datoResumen('Cliente', c.nombre) : null,
          d.km ? datoResumen('Kilómetros', S.fmtKm(d.km)) : null,
        )
      : null,
    (d.nota || '').trim() ? h('p', { class: 'nota-leida sube' }, d.nota.trim()) : null,
    h(
      'div',
      { class: 'bottombar' },
      h(
        'div',
        { class: 'envio-botones' },
        h('button', { class: 'btn btn-wa', type: 'button', onclick: () => enviar(d) }, icon('wa'), 'Enviar'),
        botonMas(opciones),
      ),
    ),
  );
}

// ---------- Después de enviar: a quién se le mandó y qué sigue

function pantallaEnviado(d, a) {
  const c = S.getCliente(a.clienteId);
  const total = S.suma(d.items.filter((i) => i.texto.trim()));
  return h(
    'div',
    { class: 'screen vehiculo sin-cabecera diag enviado-pantalla angosto' },
    cabAuto(a, { derecha: pildora('Diagnóstico') }),
    h(
      'section',
      { class: 'exito', 'aria-live': 'polite' },
      h('span', { class: 'exito-aro', 'aria-hidden': 'true' }, icon('check')),
      h('h1', null, c?.nombre ? `Enviado a ${c.nombre}` : 'Diagnóstico enviado'),
      total ? h('p', null, `Diagnóstico de ${S.fmtPrecio(total)}`) : null,
    ),
    h(
      'div',
      { class: 'bottombar columna' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => irA('/') }, 'Volver al inicio'),
      h('button', { class: 'btn btn-gris', type: 'button', onclick: () => go(`/auto/${a.id}/reparacion`, { replace: true }) }, 'Empezar reparación'),
    ),
  );
}

// ---------- Diagnóstico ya enviado: se lee, no se toca. El lápiz lo abre para corregir.

// Acá no dice si ya se hizo: eso está en Reparación.
const filaLeida = (it) =>
  h(
    'div',
    { class: 'falla leida', 'data-estado': it.estado },
    h('span', { class: 'falla-punto', 'aria-hidden': 'true' }, iconoEstado(it.estado)),
    h('div', { class: 'falla-cuerpo' }, h('b', null, it.texto.trim()), h('span', { class: 'falla-estado' }, S.ESTADO_LABEL[it.estado])),
    it.precio && it.estado !== 'bien' ? h('span', { class: 'arreglo-precio' }, S.fmtPrecio(it.precio)) : null,
  );

function enviadoPartes(d, a) {
  salir = () => {
    diagEditable = null;
  };
  const items = S.porSemaforo(d.items.filter((i) => i.texto.trim()));
  const total = S.suma(items);
  const cuerpo = h(
    'div',
    { class: 'diag-leido' },
    h('section', { class: 'tarjeta-fallas', 'aria-label': 'Fallas' }, items.map(filaLeida)),
    d.km ? h('div', { class: 'km-fila' }, h('span', null, 'Kilómetros'), h('b', null, S.fmtKm(d.km))) : null,
    (d.nota || '').trim() ? h('p', { class: 'nota-leida' }, d.nota.trim()) : null,
  );
  const abajo = h(
    'div',
    { class: 'envio' },
    total ? h('div', { class: 'envio-total' }, h('span', null, 'Total'), h('b', null, S.fmtPrecio(total))) : null,
    h(
      'div',
      { class: 'envio-botones' },
      h('button', { class: 'btn btn-wa', type: 'button', onclick: () => enviar(d) }, icon('wa'), 'Enviar de nuevo'),
      botonMas(() => [opcionMail(d), opcionImagen(d), opcionImprimir(d), opcionEliminar(d, a)]),
    ),
  );
  return {
    cuerpo: [
      cabezaTrabajo(
        a,
        'Diagnóstico',
        h(
          'div',
          { class: 'cab-estado' },
          h('small', { class: 'enviado' }, icon('check'), `Enviado el ${S.fmtFecha(d.enviado)}`),
          iconBtn('edit', 'Editar diagnóstico', () => {
            diagEditable = d.id;
            refrescar();
            scrollTo(0, 0);
          }),
        ),
        null,
      ),
      cuerpo,
    ],
    abajo,
    clase: 'angosto',
  };
}

// ---------- Reparación: lo que falta hacer en el auto y lo que ya se hizo

function tildar(it, diag) {
  const antes = { resultado: it.resultado, resultadoFecha: it.resultadoFecha, resultadoKm: it.resultadoKm ?? null };
  const estaba = S.hecho(it);
  it.resultado = estaba ? null : 'hecho';
  it.resultadoFecha = estaba ? null : Date.now();
  it.resultadoKm = estaba || !S.vigente(diag) ? null : diag.km || null;
  S.save();
  refrescar();
  snack(estaba ? 'Quedó pendiente' : `Hecho: ${it.texto.trim()}`, 'Deshacer', () => {
    Object.assign(it, antes);
    S.save();
    refrescar();
  });
}

function filaArreglo(a, it, diag) {
  const hecha = S.hecho(it);
  const texto = it.texto.trim();
  // Lo presupuestado hace mucho va sin precio: se vuelve a presupuestar.
  const precio = it.precio && (hecha || S.vigente(diag));
  const datos = [
    h('span', { class: 'arreglo-texto' }, h('b', null, texto), h('small', null, hecha ? textoHecho(it) : S.ESTADO_LABEL[it.estado])),
    precio ? h('span', { class: 'arreglo-precio' }, S.fmtPrecio(it.precio)) : null,
  ];
  return h(
    'div',
    { class: `arreglo${hecha ? ' hecho' : ''}`, 'data-estado': hecha ? 'bien' : it.estado },
    h(
      'button',
      {
        class: 'arreglo-tilde',
        type: 'button',
        'aria-pressed': String(hecha),
        'aria-label': hecha ? `Hecho: ${texto}. Tocá para deshacer.` : `Marcar como hecho: ${texto}`,
        onclick: () => tildar(it, diag),
      },
      h('i', null, icon('check')),
    ),
    // Lo hecho se puede tocar para corregir la fecha, los km o el precio.
    hecha
      ? h('button', { class: 'arreglo-datos', type: 'button', 'aria-label': `Corregir ${texto}`, onclick: () => corregirHecho(a, it) }, datos)
      : h('div', { class: 'arreglo-datos' }, datos),
  );
}

function pantallaReparacion(a) {
  const pend = S.pendientesAuto(a.id);
  const hechos = S.hechosRecientes(a.id);
  const falta = S.suma(pend.filter((x) => S.vigente(x.diag)).map((x) => x.it));
  const grupo = (tit, lista) =>
    lista.length
      ? [
          h('h2', { class: 'grupo-tit' }, tit),
          h('section', { class: 'tarjeta-fallas', 'aria-label': tit }, lista.map((x) => filaArreglo(a, x.it, x.diag))),
        ]
      : null;
  return h(
    'div',
    { class: 'screen vehiculo sin-cabecera diag angosto reparacion' },
    cabezaTrabajo(a, 'Reparación', null, null),
    pend.length || hechos.length ? [grupo('Para hacer', pend), grupo('Hecho', hechos)] : h('p', { class: 'nada' }, 'No hay nada para hacer'),
    hechos.length || falta
      ? h(
          'div',
          { class: 'bottombar' },
          h(
            'div',
            { class: 'envio' },
            falta ? h('div', { class: 'envio-total' }, h('span', null, 'Falta'), h('b', null, S.fmtPrecio(falta))) : null,
            hechos.length
              ? h(
                  'div',
                  { class: 'envio-botones' },
                  h('button', { class: 'btn btn-wa', type: 'button', onclick: () => enviarResumen(a) }, icon('wa'), 'Enviar lo arreglado'),
                )
              : null,
          ),
        )
      : null,
  );
}

// Un arreglo ya hecho: cambiar la fecha, los km o lo que se cobró.
function corregirHecho(a, it) {
  const hoy = Date.now();
  let fecha = it.resultadoFecha || hoy;
  const diaDe = (ts) => S.isoLocal(ts);
  const otraFecha = h('input', {
    class: 'input',
    type: 'date',
    max: diaDe(hoy),
    value: diaDe(fecha),
    hidden: true,
    'aria-label': 'Fecha del arreglo',
    onchange: (e) => {
      const [y, m, dd] = e.target.value.split('-').map(Number);
      if (y) fecha = new Date(y, m - 1, dd, 12).getTime();
    },
  });
  const opciones = h('div', { class: 'chips-fecha', role: 'radiogroup', 'aria-label': 'Fecha del arreglo' });
  const pintarFechas = (elegida) => {
    otraFecha.hidden = elegida !== 'otra';
    fill(
      opciones,
      [
        ['hoy', 'Hoy', hoy],
        ['ayer', 'Ayer', hoy - 864e5],
        ['otra', 'Otro día', null],
      ].map(([k, label, ts]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(elegida === k),
            onclick: () => {
              if (ts) fecha = ts;
              pintarFechas(k);
            },
          },
          label,
        ),
      ),
    );
  };
  pintarFechas(diaDe(fecha) === diaDe(hoy) ? 'hoy' : diaDe(fecha) === diaDe(hoy - 864e5) ? 'ayer' : 'otra');
  const numero = (valor, fmt) => {
    const el = input({ inputmode: 'numeric', value: valor ? fmt(valor) : '', placeholder: '0' });
    el.addEventListener('input', () => {
      const n = soloNumero(el.value);
      el.value = n ? fmt(n) : '';
    });
    return el;
  };
  const km = numero(it.resultadoKm, S.fmtKm);
  const precio = numero(it.precio, (n) => Number(n).toLocaleString('es-AR'));
  hoja(
    it.texto.trim(),
    [
      opciones,
      otraFecha,
      h('div', { class: 'fields-row' }, field('Kilómetros', km), field('Precio', precio)),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar'),
    ],
    {
      onSubmit: () => {
        it.resultado = 'hecho';
        it.resultadoFecha = fecha;
        it.resultadoKm = soloNumero(km.value);
        it.precio = soloNumero(precio.value);
        S.save();
        cerrarCapa(refrescar);
      },
    },
  );
}

// Imprimir el remito, directo y en blanco y negro.
const botonImprimir = (d) =>
  h(
    'button',
    { class: 'btn-circulo envio-mail', type: 'button', 'aria-label': 'Imprimir el remito', title: 'Imprimir el remito', onclick: () => imprimirRemito(d) },
    icon('imprimir'),
  );

async function imprimirRemito(d) {
  document.activeElement?.blur?.();
  if (borradoEnOtro(d)) return;
  if (S.vacio(d)) return snack('Agregá al menos un ítem para poder imprimirlo');
  const numero = d.remito || S.siguienteRemito();
  const hojas = dibujarRemito({ ...datosReporte(d), numero, bn: true });
  document.getElementById('impresion')?.remove();
  // Como imágenes: algunos celulares imprimen en blanco lo que está dibujado en pantalla.
  const imgs = hojas.map((cv) => h('img', { src: cv.toDataURL('image/png'), alt: '' }));
  const caja = h('div', { id: 'impresion', 'aria-hidden': 'true' }, imgs);
  document.body.append(caja);
  await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
  addEventListener('afterprint', () => caja.remove(), { once: true });
  window.print();
  S.numerarRemito(d, numero);
  S.save();
}

// Segunda opción de envío: un mail al cliente con el remito en PDF.
function enviarPorEmail(d) {
  document.activeElement?.blur?.();
  if (borradoEnOtro(d)) return;
  if (S.vacio(d)) return snack('Agregá al menos un ítem para poder enviarlo');
  const a = S.getAuto(d.autoId);
  // Sin cliente: se abren los datos con el campo de email listo para escribir.
  if (!S.getCliente(a?.clienteId)) return editarDatos(a, 'email');
  S.save();
  go('/mail/' + d.id);
}

function pantallaMail(id) {
  const d = S.getDiag(id);
  const a = d && S.getAuto(d.autoId);
  const c = a && S.getCliente(a.clienteId);
  if (!c || S.vacio(d)) return null;
  const campo = input({
    value: c.email || '',
    type: 'email',
    inputmode: 'email',
    autocomplete: 'off',
    autocapitalize: 'off',
    placeholder: 'Ej: martin@gmail.com',
    enterkeyhint: 'send',
  });
  const numero = d.remito || S.siguienteRemito();
  const hojas = h('div', { class: 'remito-hojas' });
  requestAnimationFrame(() => fill(hojas, dibujarRemito({ ...datosReporte(d), numero })));
  const enviarlo = () => {
    const email = campo.value.trim().toLowerCase();
    if (!emailValido(email)) {
      campo.focus();
      return sacudir(campo);
    }
    if (c.email !== email) {
      c.email = email;
      S.save();
    }
    enviarRemito(d, a, c, numero);
  };
  enterPasaA(campo, enviarlo);
  if (!c.email) enfocar = campo;
  return h(
    'div',
    { class: 'screen angosta mail' },
    bar(backBtn(`/auto/${a.id}/diagnostico/${d.id}`), h('h1', { class: 'bar-h1' }, 'Enviar por mail')),
    h('div', { class: 'fields pad' }, field('Mail del cliente', campo)),
    h('div', { class: 'pad remito-caja' }, hojas),
    h('div', { class: 'bottombar' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: enviarlo }, icon('mail'), 'Enviar presupuesto'), botonImprimir(d)),
  );
}

// El remito en PDF: el mismo por WhatsApp y por mail.
const nroRemito = (numero) => String(numero).padStart(5, '0');
function remitoPDF(d, numero) {
  const nombre = `Presupuesto-${[S.getAuto(d.autoId)?.patente, nroRemito(numero)].filter(Boolean).join('-')}.pdf`;
  return archivoPDF(dibujarRemito({ ...datosReporte(d), numero }), nombre);
}

// En el celular se comparte el PDF (Mail, Gmail…) y el mail del cliente queda copiado para pegarlo.
// En la compu se descarga el PDF y se abre el mail ya escrito, para adjuntarlo.
function enviarRemito(d, a, c, numero) {
  if (borradoEnOtro(d)) return;
  const t = S.db.taller || {};
  const patente = a.patente ? S.fmtPatente(a.patente) : '';
  const nro = nroRemito(numero);
  const file = remitoPDF(d, numero);
  const asunto = [`Presupuesto ${patente || a.modelo || ''}`.trim(), t.nombre].filter(Boolean).join(' · ');
  const auto = [S.nombreAuto(a), patente].filter(Boolean).join(' · ') || 'tu vehículo';
  const saludo = [
    `Hola${c.nombre ? ` ${c.nombre.trim().split(' ')[0]}` : ''},`,
    '',
    `Te paso el presupuesto de ${auto}. Va adjunto el remito N° ${nro}.`,
    '',
    [t.nombre, t.telefono, t.direccion].filter(Boolean).join('\n'),
  ].join('\n');
  const listo = (mensaje) => {
    S.numerarRemito(d, numero);
    d.enviado = Date.now();
    d.enviadoPor = 'email';
    diagEditable = null;
    S.save();
    volver(`/auto/${a.id}/diagnostico/${d.id}`);
    snack(mensaje);
  };
  const aMano = () => {
    descargar(file);
    location.href = `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(saludo.replace(/\n/g, '\r\n'))}`;
    listo('PDF descargado: adjuntalo al mail');
  };
  if (esCompu.matches || !navigator.canShare?.({ files: [file] })) return aMano();
  navigator.clipboard?.writeText(c.email).catch(() => {});
  // Sincrónico hasta share(): Safari exige que siga "dentro" del toque.
  navigator.share({ files: [file], title: asunto, text: saludo }).then(
    () => listo('Enviado'),
    (e) => {
      if (e.name !== 'AbortError') aMano();
    },
  );
}

// ---------- Envío

const datosReporte = (d, modo = 'diagnostico') => {
  const auto = S.getAuto(d.autoId);
  return { taller: S.db.taller, logo: logoImg, auto, cliente: S.getCliente(auto?.clienteId), diag: d, modo };
};

function descargar(file) {
  const url = URL.createObjectURL(file);
  // Sin agregarlo a la página: el nombre del archivo lleva la patente.
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// La imagen es cuadrada: entra entera en el chat. Si no entra todo en una, van varias numeradas.
function imagenes(datos, nombre) {
  const hojas = dibujarImagenes(datos);
  return hojas.map((cv, i) => archivoPNG(cv, hojas.length > 1 ? nombre.replace(/\.png$/, `-${i + 1}.png`) : nombre));
}

// En el celular abre el menú de compartir (WhatsApp aparece primero).
// En la compu descarga los archivos y abre el chat del cliente.
async function compartir(files, cliente) {
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return 'compartido';
    } catch (e) {
      if (e.name === 'AbortError') return null;
    }
  }
  for (const file of files) descargar(file);
  const wa = S.waNumber(cliente?.telefono);
  if (wa) window.open(`https://wa.me/${wa}`, '_blank', 'noopener');
  return 'descargado';
}

function borradoEnOtro(d) {
  if (S.getDiag(d.id) && S.getAuto(d.autoId)) return false;
  snack('Este diagnóstico se eliminó en otro dispositivo');
  volver('/');
  return true;
}

// Al cliente le llega el remito en PDF ('remito') o la imagen cuadrada ('png').
function enviar(d, formato = 'remito') {
  document.activeElement?.blur?.();
  if (borradoEnOtro(d)) return;
  if (S.vacio(d)) return snack('Agregá al menos una falla para poder enviarlo');
  // Todo sincrónico hasta share(): Safari exige que siga "dentro" del toque.
  const numero = d.remito || S.siguienteRemito();
  const a = S.getAuto(d.autoId);
  const files =
    formato === 'remito' ? [remitoPDF(d, numero)] : imagenes(datosReporte(d), `Presupuesto-${a?.patente || 'auto'}-${S.isoLocal(d.fecha)}.png`);
  const primeraVez = !d.enviado;
  compartir(files, S.getCliente(a?.clienteId)).then((r) => {
    if (!r) return;
    if (formato === 'remito') S.numerarRemito(d, numero);
    d.enviado = Date.now();
    d.enviadoPor = 'whatsapp';
    diagEditable = null;
    S.save();
    // La primera vez: la pantalla de enviado. Si se descargó (compu), además cómo seguir.
    if (primeraVez && a) {
      const ir = () => {
        go(`/auto/${a.id}/diagnostico/${d.id}/enviado`, { replace: true });
        if (r !== 'compartido') snack(formato === 'remito' ? 'PDF descargado. Adjuntalo en el chat del cliente.' : 'Imagen descargada. Adjuntala en el chat del cliente.');
      };
      return capa ? cerrarCapa(ir) : ir();
    }
    // Queda "Enviado": se redibuja para que se vea.
    const aviso = () => {
      refrescar();
      snack(
        r === 'compartido'
          ? 'Enviado'
          : formato === 'remito'
            ? 'PDF descargado. Adjuntalo en el chat del cliente.'
            : files.length > 1
              ? 'Imágenes descargadas. Adjuntalas en el chat del cliente.'
              : 'Imagen descargada. Adjuntala en el chat del cliente.',
      );
    };
    capa ? cerrarCapa(aviso) : aviso();
  });
}

// Vista previa en la compu: lo mismo que va a recibir el cliente.
let formatoPrevia = 'remito';
const esCompu = matchMedia('(min-width: 1024px)');

function pintarOpciones(el, repintar) {
  fill(
    el,
    [
      ['remito', 'Remito'],
      ['png', 'Imagen'],
    ].map(([f, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(formatoPrevia === f),
          onclick: () => {
            formatoPrevia = f;
            repintar();
          },
        },
        label,
      ),
    ),
  );
}

// ---------- Vehículo: sus datos, el cliente, el trabajo (Diagnóstico y Reparación) y el historial

function vehiculo(id, tab, diagId, paso) {
  const a = S.getAuto(id);
  if (!a) return null;
  if (tab === 'reparacion') return pantallaReparacion(a);
  if (tab === 'diagnostico') {
    const d = diagId ? S.getDiag(diagId) : S.diagsDe(a.id)[0];
    if (d && d.autoId === a.id) {
      if (paso === 'enviado' && d.enviado) return pantallaEnviado(d, a);
      if (paso === 'km' && !d.enviado && !S.vacio(d)) return pantallaKm(d, a);
      if (paso === 'enviar' && !d.enviado && !S.vacio(d)) return pantallaEnviar(d, a);
      return pantallaDiagnostico(d, a);
    }
    if (diagId) return null;
  }
  if (tab === 'historial') {
    const g = diagId && visitasDe(a).find((x) => x.clave === diagId);
    return g ? pantallaVisita(a, g) : pantallaHistorial(a);
  }
  return pantallaAuto(a);
}

// Las dos partes del trabajo, siempre en el mismo lugar y con su nombre.
function pasosAuto(a) {
  const d = S.diagsDe(a.id).find((x) => !S.vacio(x));
  if (!d) return null;
  const pend = S.pendientesAuto(a.id).length;
  const hechos = S.hechosAuto(a.id).length;
  const aviso = S.avisoAuto(a.id);
  const fila = (ic, nombre, estado, ir) =>
    h(
      'button',
      { class: 'paso', type: 'button', onclick: () => go(ir) },
      h('span', { class: 'paso-icono' }, icon(ic)),
      h('span', { class: 'paso-texto' }, h('b', null, nombre), estado),
      icon('chevron'),
    );
  const sub = (t) => h('small', null, t);
  return h(
    'nav',
    { class: 'pasos', 'aria-label': 'Trabajo' },
    fila(
      'clipboard',
      'Diagnóstico',
      d.enviado ? sub(`Enviado el ${S.fmtFecha(d.enviado)}`) : h('em', { class: 'aviso-chico', 'data-aviso': 'enviar' }, 'Sin enviar'),
      `/auto/${a.id}/diagnostico/${d.id}`,
    ),
    fila(
      'wrench',
      'Reparación',
      aviso?.clave === 'fallas'
        ? h('em', { class: 'aviso-chico' }, aviso.texto)
        : sub(pend ? (pend === 1 ? '1 falla sin reparar' : `${pend} fallas sin reparar`) : hechos ? 'Todo hecho' : 'Nada para hacer'),
      `/auto/${a.id}/reparacion`,
    ),
  );
}

function pantallaAuto(a) {
  const c = S.getCliente(a.clienteId);
  const km = S.ultimoKm(a.id);
  const nuevoDiag = () => go(`/auto/${a.id}/diagnostico/${nuevoDiagnostico(a).id}`);
  const ultimo = S.diagsDe(a.id).find((x) => !S.vacio(x));
  // Si el de hoy todavía no se envió, se sigue ese: no hace falta otro.
  const hayDeHoy = ultimo && !ultimo.enviado && S.isoLocal(ultimo.fecha) === S.isoLocal(Date.now());
  const autosDelCliente = c ? S.autosDe(c.id).length : 0;
  const falta = [
    a.modelo ? null : h('button', { class: 'chip-add', type: 'button', onclick: () => editarDatos(a, 'auto') }, icon('add'), 'Auto'),
    a.patente ? null : h('button', { class: 'chip-add', type: 'button', onclick: () => editarDatos(a, 'patente') }, icon('add'), 'Patente'),
  ].filter(Boolean);
  return h(
    'div',
    { class: 'screen vehiculo auto-pantalla' },
    cabAuto(a, {
      titulo: 'h1',
      alVolver: () => volver('/'),
      extra: km ? h('span', { class: 'cab-km' }, `${S.fmtKm(km)} km`) : null,
      derecha: iconBtn('edit', 'Datos del auto y del cliente', () => editarDatos(a)),
    }),
    falta.length ? h('div', { class: 'faltan-datos' }, falta) : null,
    h(
      'section',
      { class: 'tarjeta cliente-del-auto sube', 'aria-label': 'Cliente' },
      c
        ? h(
            'button',
            { class: 'cliente-fila', type: 'button', onclick: () => go('/cliente/' + c.id) },
            h('span', { class: 'inicial' }, (c.nombre || '?').charAt(0).toUpperCase()),
            h('b', null, c.nombre || 'Cliente sin nombre'),
            autosDelCliente > 1 ? h('span', null, `${autosDelCliente} autos`) : null,
            icon('chevron'),
          )
        : h(
            'button',
            { class: 'cliente-fila', type: 'button', onclick: () => editarDatos(a, 'cliente') },
            h('span', { class: 'inicial' }, icon('add')),
            h('b', null, 'Agregar cliente'),
          ),
    ),
    pasosAuto(a),
    seccionHistorial(a),
    hayDeHoy
      ? null
      : h('div', { class: 'bottombar' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: nuevoDiag }, icon('add'), 'Nuevo diagnóstico')),
  );
}

// ---------- Historial clínico: un renglón por visita; al tocarlo se abre

// Una visita es un día: lo que se arregló y los diagnósticos que le tocan.
function visitasDe(a) {
  const dias = new Map();
  const dia = (ts) => {
    const k = S.isoLocal(ts);
    if (!dias.has(k)) dias.set(k, { clave: k.replace(/-/g, ''), ts, km: 0, hechos: [], diags: [] });
    return dias.get(k);
  };
  // El presupuesto va con el último día en que se arregló algo de él; si no se arregló nada, solo.
  const ultimoDia = new Map();
  for (const x of S.hechosAuto(a.id)) {
    const ts = x.it.resultadoFecha || x.diag.fecha;
    const g = dia(ts);
    g.hechos.push(x);
    g.km = Math.max(g.km, x.it.resultadoKm || 0);
    ultimoDia.set(x.diag.id, Math.max(ultimoDia.get(x.diag.id) || 0, ts));
  }
  for (const d of S.diagsDe(a.id).filter((x) => !S.vacio(x))) {
    const g = dia(ultimoDia.get(d.id) || d.fecha);
    g.diags.push(d);
    // Los km de un diagnóstico viejo no son los del día en que se arregló.
    if (g.ts - d.fecha <= S.VIGENCIA_DIAS * 864e5) g.km = Math.max(g.km, d.km || 0);
  }
  return [...dias.values()].sort((x, y) => y.clave.localeCompare(x.clave));
}

// El trabajo que le da nombre a la visita: el más caro; si no hay precios, el más urgente.
function tituloVisita(g) {
  if (!g.hechos.length) return g.diags.some((d) => S.conPrecio(d.items)) ? 'Solo presupuesto' : 'Solo diagnóstico';
  const [x] = [...g.hechos].sort(
    (p, q) => (q.it.precio || 0) - (p.it.precio || 0) || S.PRIORIDAD[p.it.estado] - S.PRIORIDAD[q.it.estado],
  );
  return x.it.texto.trim();
}

const filaVisita = (a, g) =>
  h(
    'button',
    { class: `hc-fila${g.hechos.length ? '' : ' sin-hechos'}`, type: 'button', onclick: () => go(`/auto/${a.id}/historial/${g.clave}`) },
    h('span', { class: 'hc-fecha' }, S.fmtDia(g.ts)),
    h('span', { class: 'hc-punto', 'aria-hidden': 'true' }),
    h('span', { class: 'hc-que' }, tituloVisita(g)),
    icon('chevron'),
  );

const listaVisitas = (a, visitas, cortada = false) =>
  h('div', { class: `hc${cortada ? ' cortada' : ''}` }, visitas.map((g) => filaVisita(a, g)));

// En la pantalla del auto van las últimas; el resto, en "Ver todo".
function seccionHistorial(a) {
  const visitas = visitasDe(a);
  const masVisitas = visitas.length > 3;
  return h(
    'div',
    { class: 'sec historial' },
    h(
      'div',
      { class: 'sec-head' },
      h('h2', null, 'Historial clínico'),
      masVisitas
        ? h('button', { class: 'hc-todo', type: 'button', onclick: () => go(`/auto/${a.id}/historial`) }, 'Ver todo', icon('chevron'))
        : null,
    ),
    visitas.length ? listaVisitas(a, visitas.slice(0, 3), masVisitas) : h('p', { class: 'vacio-sec' }, 'Todavía no hay arreglos'),
  );
}

function pantallaHistorial(a) {
  return h(
    'div',
    { class: 'screen vehiculo sin-cabecera diag angosto hist-clinico' },
    cabezaTrabajo(a, 'Historial clínico', null, null),
    listaVisitas(a, visitasDe(a)),
  );
}

function pantallaVisita(a, g) {
  const total = S.suma(g.hechos.map((x) => x.it));
  // Lo que quedó sin hacer, salvo que se haya arreglado más adelante en otra visita.
  const hechos = S.hechosAuto(a.id);
  const despues = (it, d) =>
    hechos.some((x) => S.fold(x.it.texto) === S.fold(it.texto) && (x.it.resultadoFecha || x.diag.fecha) >= d.fecha);
  const falta = S.porSemaforo(g.diags.flatMap((d) => S.aResolver(d).filter((it) => !S.hecho(it) && !despues(it, d))));
  // Los presupuestos de ese día y los de cada cosa que se arregló.
  const diags = [...new Set([...g.diags, ...g.hechos.map((x) => x.diag)])].sort((x, y) => y.fecha - x.fecha);
  const filaDiag = (d) => {
    const items = d.items.filter((i) => i.texto.trim());
    const suma = S.suma(items);
    return h(
      'button',
      { class: 'visita-diag', type: 'button', onclick: () => go(`/auto/${a.id}/diagnostico/${d.id}`) },
      h('span', null, suma ? 'Presupuesto' : 'Diagnóstico', diags.length > 1 ? h('small', null, S.fmtDia(d.fecha)) : null),
      suma ? h('b', null, S.fmtPrecio(suma)) : null,
      icon('chevron'),
    );
  };
  return h(
    'div',
    { class: 'screen vehiculo sin-cabecera diag angosto hist-clinico' },
    cabezaTrabajo(a, S.fmtDia(g.ts), g.km ? h('small', null, `${S.fmtKm(g.km)} km`) : null, null),
    g.hechos.length
      ? [
          h('h2', { class: 'grupo-tit' }, 'Hecho'),
          h(
            'section',
            { class: 'tarjeta-fallas', 'aria-label': 'Hecho' },
            g.hechos.map(({ it }) =>
              h(
                'div',
                { class: 'visita-fila' },
                icon('check'),
                h('span', null, it.texto.trim()),
                it.precio ? h('b', null, S.fmtPrecio(it.precio)) : null,
              ),
            ),
            total && g.hechos.length > 1
              ? h('div', { class: 'visita-total' }, h('span', null, 'Total'), h('b', null, S.fmtPrecio(total)))
              : null,
          ),
        ]
      : null,
    falta.length
      ? [
          h('h2', { class: 'grupo-tit' }, 'Sin hacer'),
          h(
            'section',
            { class: 'tarjeta-fallas', 'aria-label': 'Sin hacer' },
            falta.map((it) =>
              h(
                'div',
                { class: 'visita-fila', 'data-estado': it.estado },
                h('i', { class: 'dot', 'aria-hidden': 'true' }),
                h('span', null, it.texto.trim()),
                h('small', null, S.ESTADO_LABEL[it.estado]),
              ),
            ),
          ),
        ]
      : null,
    diags.length ? h('nav', { class: 'visita-diags', 'aria-label': 'Presupuesto' }, diags.map(filaDiag)) : null,
  );
}

// ---------- Resumen de lo arreglado (lo que se le manda al cliente al entregar el vehículo)

function datosResumen(a) {
  const hechos = S.hechosRecientes(a.id);
  if (!hechos.length) return null;
  // Lo pendiente va como pendiente, aunque antes se haya marcado "para después" o "no quiso".
  // Lo presupuestado hace mucho va sin precio: se vuelve a presupuestar.
  const pend = S.pendientesAuto(a.id).map((x) => ({ ...x.it, resultado: null, precio: S.vigente(x.diag) ? x.it.precio : null }));
  const items = [...hechos.map((x) => x.it), ...pend];
  const fecha = Math.max(...hechos.map((x) => x.it.resultadoFecha || 0));
  const km = Math.max(0, ...hechos.map((x) => x.it.resultadoKm || 0)) || S.ultimoKm(a.id);
  return {
    taller: S.db.taller,
    logo: logoImg,
    auto: a,
    cliente: S.getCliente(a.clienteId),
    diag: { fecha, km, nota: '', items },
    modo: 'trabajo',
  };
}

function enviarResumen(a) {
  document.activeElement?.blur?.();
  const datos = datosResumen(a);
  if (!datos) return snack('Marcá al menos un arreglo como hecho');
  const nombre = `Trabajo-realizado-${a.patente || 'vehiculo'}-${S.isoLocal(Date.now())}.png`;
  compartir(imagenes(datos, nombre), S.getCliente(a.clienteId)).then((r) => {
    if (!r) return;
    snack(r === 'compartido' ? 'Resumen enviado' : 'Imagen descargada. Adjuntala en el chat del cliente.');
  });
}

// Auto y cliente en una sola hoja. Todo es opcional: se completa cuando se tiene.
function editarDatos(a, foco = null) {
  refrescarListas();
  const c = S.getCliente(a.clienteId);
  const f = camposAuto({
    patente: S.fmtPatente(a.patente),
    auto: S.nombreAuto(a),
    nombre: c?.nombre,
    telefono: c?.telefono,
    email: c?.email,
    conSugerencias: !c,
  });
  const campos = { patente: f.pat, auto: f.auto, cliente: f.nom, wa: f.tel, email: f.em };
  hoja(
    'Datos',
    [
      f.lista,
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar'),
      h('button', { class: 'btn-text danger', type: 'button', onclick: () => cerrarCapa(() => borrarAutoUI(a)) }, 'Eliminar vehículo'),
    ],
    {
      onSubmit: () => {
        const p = S.normPatente(f.pat.value);
        if (p && S.db.autos.some((x) => x.patente === p && x.id !== a.id)) {
          sacudir(f.pat);
          return snack('Ya hay un vehículo con esa patente');
        }
        const nombre = f.nom.value.trim();
        const telefono = f.tel.value.trim();
        const email = f.em.value.trim().toLowerCase();
        if (email && !emailValido(email)) {
          sacudir(f.em);
          return snack('Revisá el mail');
        }
        a.patente = p;
        // Si el auto no se tocó, se guarda como estaba.
        if (f.auto.value.trim() !== S.nombreAuto(a)) Object.assign(a, S.separarAuto(f.auto.value));
        if (c) {
          if (nombre || telefono || email) {
            c.nombre = nombre;
            c.telefono = telefono;
            c.email = email;
          }
        } else {
          const nuevo = S.clientePara({ nombre, telefono, email });
          if (nuevo) a.clienteId = nuevo.id;
        }
        S.save();
        cerrarCapa(refrescar);
      },
    },
  );
  // En el mismo toque que abrió la hoja, así sube el teclado (iOS incluido).
  campos[foco]?.focus({ preventScroll: true });
}

function borrarAutoUI(a) {
  confirmarBorrado({
    titulo: 'Eliminar vehículo',
    texto: 'Se borra con todo su historial, en todos tus dispositivos.',
    boton: 'Eliminar vehículo',
    alConfirmar: () => {
      const deshacer = S.borrarAuto(a.id);
      S.save();
      volver('/');
      snack('Vehículo eliminado', 'Deshacer', () => {
        deshacer();
        refrescar();
      });
    },
  });
}

// ---------- Cliente

function fichaCliente(id) {
  const c = S.getCliente(id);
  if (!c) return null;
  const autos = S.autosDe(c.id)
    .map((a) => ({ a, t: S.ultimaActividad(a) }))
    .sort((x, y) => y.t - x.t);
  const wa = S.waNumber(c.telefono);
  const tel = (c.telefono || '').replace(/[^\d+]/g, '');
  const accion = (url, ic, texto) => enlace(url, { class: 'accion' }, h('span', { class: 'accion-circulo' }, icon(ic)), texto);
  const filaConMas = (a) =>
    h(
      'div',
      { class: 'auto-con-mas' },
      filaAuto(a, null),
      h('button', { class: 'auto-mas', type: 'button', 'aria-label': `Opciones de ${S.nombreAuto(a) || S.fmtPatente(a.patente) || 'este auto'}`, onclick: () => opcionesAutoDelCliente(a, c) }, icon('mas')),
    );
  return h(
    'div',
    { class: 'screen ficha-cliente angosta' },
    h('header', { class: 'cab-auto' }, backBtn('/'), h('div', { class: 'cab-textos' }, pildora('Cliente')), iconBtn('edit', 'Editar cliente', () => editarCliente(c))),
    h(
      'div',
      { class: 'cliente-cabeza sube' },
      h('span', { class: 'inicial grande', 'aria-hidden': 'true' }, (c.nombre || '?').charAt(0).toUpperCase()),
      h('h1', { class: 'cliente-nombre' }, c.nombre || 'Cliente sin nombre'),
      wa || tel || c.email
        ? h(
            'div',
            { class: 'cliente-acciones' },
            wa ? accion(`https://wa.me/${wa}`, 'wa', 'WhatsApp') : null,
            tel ? accion(`tel:${tel}`, 'phone', 'Llamar') : null,
            c.email ? accion(`mailto:${c.email}`, 'mail', 'Email') : null,
          )
        : null,
    ),
    h(
      'div',
      { class: 'autos' },
      autos.map(({ a }) => filaConMas(a)),
      h('button', { class: 'agregar-raya', type: 'button', onclick: () => agregarAuto(c) }, icon('add'), 'Agregar auto'),
    ),
  );
}

// Un auto del cliente: si en realidad es de otra persona que se llama igual, se separa.
function opcionesAutoDelCliente(a, c) {
  const titulo = [S.nombreAuto(a) || 'Auto', S.fmtPatente(a.patente)].filter(Boolean).join(' · ');
  hoja(titulo, [
    h(
      'button',
      {
        class: 'btn btn-primary block',
        type: 'button',
        onclick: () =>
          cerrarCapa(() => {
            const otro = S.clienteNuevo({ nombre: c.nombre });
            a.clienteId = otro.id;
            S.save();
            refrescar();
            snack(`Ahora es de otro ${c.nombre || 'cliente'}`, 'Deshacer', () => {
              a.clienteId = c.id;
              S.borrarCliente(otro.id);
              S.save();
              refrescar();
            });
          }),
      },
      `Es de otro ${c.nombre || 'cliente'}`,
    ),
    h('button', { class: 'btn btn-gris block', type: 'button', onclick: () => cerrarCapa(() => elegirOtroCliente(a)) }, 'Elegir otro cliente'),
  ]);
}

// Cambiar de quién es un auto: por el nombre, y si hay varios iguales, "¿Cuál?".
function elegirOtroCliente(a) {
  refrescarListas();
  let cual = '';
  const nom = input({ autocapitalize: 'words', placeholder: 'Nombre', list: 'dl-clientes', 'aria-label': 'Nombre' });
  const tel = input({ type: 'tel', inputmode: 'tel', placeholder: '351 555 0101' });
  const em = input({ type: 'email', inputmode: 'email', autocapitalize: 'off', placeholder: 'Opcional' });
  const nuevos = h('div', { class: 'fields' }, field('WhatsApp', tel), field('Email', em));
  const zona = h('div', { class: 'elegir-cliente' });
  const pintar = () => {
    const nombre = nom.value.trim();
    const r = elegirCliente(nombre, cual, (id) => ((cual = id), pintar()), { nuevos: nombre ? nuevos : null });
    fill(zona, r.nodos);
  };
  nom.addEventListener('input', () => {
    cual = '';
    pintar();
  });
  hoja('Cliente', [h('div', { class: 'fields' }, field('Nombre', nom)), zona, h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar')], {
    foco: true,
    onSubmit: () => {
      const nombre = nom.value.trim();
      const email = em.value.trim().toLowerCase();
      if (!nombre) return sacudir(nom);
      if (email && !emailValido(email)) return sacudir(em);
      if (S.clientesConNombre(nombre).length && !cual) return sacudir(zona);
      const c =
        cual && cual !== 'otro'
          ? S.getCliente(cual)
          : tel.value.trim() || email
            ? S.clientePara({ nombre, telefono: tel.value.trim(), email })
            : S.clienteNuevo({ nombre });
      a.clienteId = c.id;
      S.save();
      cerrarCapa(refrescar);
    },
  });
}

function agregarAuto(c) {
  const f = camposAuto({ patente: '', auto: '', cliente: false, conSugerencias: false });
  hoja('Agregar auto', [f.lista, h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar')], {
    foco: true,
    onSubmit: () => {
      const p = S.normPatente(f.pat.value);
      const { modelo, anio } = S.separarAuto(f.auto.value);
      if (!p && !modelo) return sacudir(f.pat);
      const existente = S.autoPorPatente(p);
      if (existente) existente.clienteId = c.id;
      else S.crearAuto({ patente: p, modelo, anio, clienteId: c.id });
      S.save();
      cerrarCapa(refrescar);
    },
  });
}

function editarCliente(c) {
  const nom = input({ value: c.nombre, autocapitalize: 'words' });
  const tel = input({ value: c.telefono, type: 'tel', inputmode: 'tel', placeholder: '351 555 0101' });
  const em = input({ value: c.email, type: 'email', inputmode: 'email', autocapitalize: 'off', placeholder: 'Opcional' });
  hoja(
    'Cliente',
    [
      h('div', { class: 'fields' }, field('Nombre', nom), field('WhatsApp', tel), field('Email', em)),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar'),
      h(
        'button',
        {
          class: 'btn-text danger',
          type: 'button',
          onclick: () =>
            cerrarCapa(() =>
              confirmarBorrado({
                titulo: 'Eliminar cliente',
                texto: 'Sus vehículos y su historial quedan guardados.',
                boton: 'Eliminar cliente',
                alConfirmar: () => {
                  const deshacer = S.borrarCliente(c.id);
                  S.save();
                  volver('/');
                  snack('Cliente eliminado', 'Deshacer', () => {
                    deshacer();
                    refrescar();
                  });
                },
              }),
            ),
        },
        'Eliminar cliente',
      ),
    ],
    {
      onSubmit: () => {
        if (!nom.value.trim() && !tel.value.trim() && !em.value.trim()) return sacudir(nom);
        if (em.value.trim() && !emailValido(em.value)) return sacudir(em);
        c.nombre = nom.value.trim();
        c.telefono = tel.value.trim();
        c.email = em.value.trim().toLowerCase();
        S.save();
        cerrarCapa(refrescar);
      },
    },
  );
}

// ---------- Ajustes

// El logo se guarda con su forma (no se recorta cuadrado) y con fondo transparente.
async function logoDesde(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const k = Math.min(1, 640 / img.naturalWidth, 320 / img.naturalHeight);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Elegir el logo desde cualquier pantalla (Ajustes o la vista previa).
function elegirLogo(luego) {
  const inp = h('input', {
    type: 'file',
    accept: 'image/*',
    hidden: true,
    onchange: async (e) => {
      const f = e.target.files[0];
      inp.remove();
      if (!f || !S.db.taller) return;
      try {
        S.db.taller.logo = await logoDesde(f);
        S.save();
        await cargarLogo();
        luego?.();
        snack('Logo guardado');
      } catch {
        snack('No se pudo usar esa imagen');
      }
    },
  });
  document.body.append(inp);
  inp.click();
}

// ---------- Equipo: quiénes están conectados al taller. El dueño suma y quita.

const TIPOS_DISPOSITIVO = { iphone: 'iPhone', android: 'Celular Android', compu: 'Compu' };

function seccionEquipo() {
  const caja = h('div', { class: 'equipo' }, h('p', { class: 'hint pad' }, 'Cargando el equipo…'));
  const pintar = () =>
    Sync.equipo()
      .then((eq) => {
        if (!caja.isConnected) return;
        const dueno = eq.rol === 'dueño';
        fill(
          caja,
          h('div', { class: 'card' }, eq.miembros.map((m) => filaMiembro(m, eq.yo, dueno, pintar))),
          dueno
            ? h(
                'div',
                { class: 'pad equipo-sumar' },
                h('button', { class: 'btn btn-primary block', type: 'button', onclick: sumarMecanico }, icon('qr'), 'Sumar un mecánico'),
              )
            : null,
        );
      })
      .catch(() => {
        if (caja.isConnected) fill(caja, h('p', { class: 'hint pad' }, 'Con internet acá ves quiénes están conectados al taller.'));
      });
  requestAnimationFrame(pintar);
  return caja;
}

function filaMiembro(m, yo, dueno, repintar) {
  const esYo = m.id === yo;
  const tipo = TIPOS_DISPOSITIVO[m.tipo] || 'Otro dispositivo';
  const nombre = esYo ? 'Vos' : m.nombre || tipo;
  const rol = m.rol === 'mecanico' ? 'Mecánico' : 'Dueño';
  const uso = m.ultimo_uso ? `usó la app ${S.hace(Date.parse(m.ultimo_uso))}` : 'todavía no entró';
  const sub = esYo ? `Este dispositivo · ${rol.toLowerCase()}` : `${rol} · ${uso}`;
  const editable = dueno && !esYo;
  const textos = [h('span', { class: 'row-title' }, nombre), h('span', { class: 'row-sub' }, sub)];
  return h(
    'div',
    { class: 'row miembro' },
    h(
      'span',
      { class: `avatar ${esYo ? 'yo' : m.rol === 'mecanico' ? 'mecanico' : ''}`, 'aria-hidden': 'true' },
      m.nombre && !esYo ? m.nombre.trim().charAt(0).toUpperCase() : icon(esYo ? 'persona' : m.tipo === 'compu' ? 'pc' : 'celu'),
    ),
    editable
      ? h('button', { class: 'row-main', type: 'button', 'aria-label': `Cambiar el nombre de ${nombre}`, onclick: () => nombrarMiembro(m, repintar) }, textos)
      : h('span', { class: 'row-main' }, textos),
    editable
      ? h('button', { class: 'btn-text danger', type: 'button', onclick: () => quitarMiembro(m, nombre, repintar) }, 'Quitar')
      : null,
  );
}

function nombrarMiembro(m, repintar) {
  const campo = input({ value: m.nombre || '', placeholder: 'Ej: Celular de Juan', autocapitalize: 'words', enterkeyhint: 'done', 'aria-label': 'Nombre' });
  const boton = h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar');
  hoja('Nombre del dispositivo', [field('Así lo vas a ver en la lista', campo), boton], {
    foco: true,
    onSubmit: async () => {
      boton.disabled = true;
      try {
        await Sync.nombrarDispositivo(m.id, campo.value);
        cerrarCapa(repintar);
      } catch {
        boton.disabled = false;
        snack('No se pudo guardar. Probá con internet.');
      }
    },
  });
}

function quitarMiembro(m, nombre, repintar) {
  confirmarBorrado({
    titulo: `¿Quitar ${nombre}?`,
    texto: 'No va a poder volver a entrar.',
    boton: 'Quitar del taller',
    alConfirmar: async () => {
      try {
        await Sync.quitarDispositivo(m.id);
        snack(`${nombre} ya no tiene acceso al taller`);
        repintar();
      } catch {
        snack('No se pudo quitar. Probá con internet.');
      }
    },
  });
}

// ---------- Taller: cinco renglones, cada uno con lo suyo

const filaTaller = (ic, texto, hacer, { fin = icon('chevron'), sub = '', cls = '' } = {}) =>
  h(
    'button',
    { class: `fila-taller ${cls}`, type: 'button', onclick: hacer },
    icon(ic),
    h('span', { class: 'fila-taller-texto' }, texto, sub ? h('small', null, sub) : null),
    fin ? h('span', { class: 'fila-taller-fin', 'aria-hidden': 'true' }, fin) : null,
  );

function ajustes() {
  return h(
    'div',
    { class: 'screen angosta taller' },
    bar(h('span', { class: 'solo-celu' }, backBtn('/')), h('h1', { class: 'bar-h1' }, 'Taller')),
    h(
      'div',
      { class: 'lista-taller' },
      filaTaller('taller', 'Datos del taller', () => go('/ajustes/datos')),
      filaTaller('equipo', 'Equipo', () => go('/ajustes/equipo')),
      filaAvisos(),
      esCelular() && !instalada() ? filaTaller('download', 'Instalar la app', instalar) : null,
      S.sync.email
        ? filaTaller('salir', 'Cerrar sesión', cerrarSesionUI, { fin: null, sub: S.sync.email })
        : filaTaller('mail', 'Ingresar con mail', ingresarConEmailHoja),
    ),
    estadoNube('solo-celu nube-ajustes'),
  );
}

// Notificaciones: se prende y se apaga con un toque.
function filaAvisos() {
  const llave = h('span', { class: 'llave' }, h('i'));
  let estado = null;
  const fila = filaTaller(
    'campana',
    'Notificaciones',
    async () => {
      if (estado === 'imposible') return instalar();
      if (estado === 'bloqueados') return snack('Están bloqueadas en los ajustes del celular');
      fila.disabled = true;
      try {
        if (estado === 'activos') {
          await Sync.desactivarAvisos();
          snack('Notificaciones apagadas');
        } else {
          await Sync.activarAvisos();
          snack('Notificaciones prendidas');
        }
      } catch (e) {
        snack(e.permiso ? 'El celular no dio permiso para los avisos' : 'No se pudieron prender');
      }
      fila.disabled = false;
      pintar();
    },
    { fin: llave },
  );
  fila.setAttribute('role', 'switch');
  fila.setAttribute('aria-checked', 'false');
  const pintar = async () => {
    estado = await Sync.estadoAvisos();
    // En el iPhone llegan solo con la app instalada; otros navegadores no los reciben.
    fila.hidden = estado === 'imposible' && !(/iPhone|iPad|iPod/.test(navigator.userAgent) && !instalada());
    fila.setAttribute('aria-checked', String(estado === 'activos'));
  };
  pintar();
  return fila;
}

function cerrarSesionUI() {
  const cerrar = async () => {
    // Primero se sube todo: nada se pierde al salir.
    await Sync.sincronizar();
    if (Object.keys(S.sync.sucios).length) return snack('Sin internet. Probá de nuevo.');
    await Sync.desactivarAvisos().catch(() => {});
    S.olvidarTodo();
    location.replace(location.pathname);
  };
  hoja(
    'Cerrar sesión',
    [
      h('button', { class: 'btn btn-peligro block', type: 'submit' }, icon('salir'), 'Cerrar sesión'),
      h('button', { class: 'btn btn-ghost block', type: 'button', onclick: () => cerrarCapa() }, 'Cancelar'),
    ],
    { onSubmit: () => cerrarCapa(cerrar) },
  );
}

const pantallaTaller = (tituloPantalla, ...kids) =>
  h('div', { class: 'screen angosta taller' }, bar(backBtn('/ajustes'), h('h1', { class: 'bar-h1' }, tituloPantalla)), ...kids);

function datosTaller() {
  const t = S.db.taller;
  const set = (k) => (e) => {
    t[k] = e.target.value.trim();
    S.save();
  };
  const nombre = input({
    value: t.nombre,
    autocapitalize: 'words',
    oninput: (e) => {
      if (!e.target.value.trim()) return;
      t.nombre = e.target.value.trim();
      S.save();
    },
    onblur: (e) => {
      e.target.value = t.nombre;
    },
  });
  const tel = input({ value: t.telefono, type: 'tel', inputmode: 'tel', placeholder: 'Opcional', oninput: set('telefono') });
  const dir = input({ value: t.direccion, autocapitalize: 'sentences', placeholder: 'Opcional', oninput: set('direccion') });
  return pantallaTaller(
    'Datos del taller',
    h(
      'div',
      { class: 'pad logo-bloque' },
      h(
        'button',
        { class: `logo-zona${t.logo ? ' con-logo' : ''}`, type: 'button', onclick: () => elegirLogo(refrescar) },
        t.logo ? h('img', { src: t.logo, alt: 'Logo del taller' }) : [icon('image'), h('span', null, 'Subir el logo')],
      ),
      t.logo
        ? h(
            'div',
            { class: 'logo-pie' },
            h('button', { class: 'btn-text', type: 'button', onclick: () => elegirLogo(refrescar) }, 'Cambiar logo'),
            h(
              'button',
              {
                class: 'btn-text danger',
                type: 'button',
                onclick: () => {
                  t.logo = null;
                  S.save();
                  cargarLogo();
                  refrescar();
                },
              },
              'Quitar logo',
            ),
          )
        : null,
    ),
    h('div', { class: 'fields pad' }, field('Nombre', nombre), field('WhatsApp', tel), field('Dirección', dir)),
  );
}

function equipoTaller() {
  return pantallaTaller('Equipo', seccionEquipo());
}

// ---------- Inicio

// Al tocar el link del mail se vuelve a la app con la sesión en la dirección.
function vueltaDelMail() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('access_token')) return { token: p.get('access_token') };
  if (p.get('error_code') || p.get('error')) return { error: true };
  return null;
}
const mail = vueltaDelMail();
if (mail) history.replaceState({ depth: 0 }, '', location.pathname + location.search + '#/');
if (!history.state) history.replaceState({ depth: 0 }, '', location.hash || '#/');
render();
// Arranque: el logo se queda un momento y, al irse, entra la pantalla de a partes.
{
  const splash = document.getElementById('splash');
  setTimeout(
    () => {
      splash?.classList.add('fuera');
      app.classList.add('arranque');
      setTimeout(() => {
        splash?.remove();
        // Ya entró: que no repita la aparición al sacar el modo arranque.
        app.querySelector('.screen')?.classList.add('quieta');
        app.classList.remove('arranque');
        arrancando = false;
      }, 900);
    },
    Math.max(0, 650 - performance.now()),
  );
}
if (mail?.token) {
  app.replaceChildren(esqueletoInicio());
  Sync.entrarConSesion(mail.token)
    .then(() => {
      render();
      snack('Listo. Ya estás en tu taller.');
    })
    .catch(() => {
      render();
      snack('No se pudo entrar. Pedí otro mail.');
    });
} else if (mail?.error) snack('El link venció o ya se usó. Pedí otro.');

// Si llega algo del otro dispositivo, se ve al toque (salvo que estén escribiendo).
let refrescoPendiente = false;
const escribiendo = () => document.activeElement?.matches?.('input, textarea');

// Con el teclado abierto, el menú de abajo se esconde: no ocupa lugar arriba del teclado.
const marcarTeclado = () =>
  document.body.classList.toggle(
    'teclado',
    esCelular() && !!document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea'),
  );
document.addEventListener('focusin', marcarTeclado);
document.addEventListener('focusout', () => setTimeout(marcarTeclado, 0));
Sync.alCambiarEstado((e) => e === 'sin-acceso' && render());
Sync.iniciar(() => {
  cargarLogo();
  if (capa || escribiendo()) refrescoPendiente = true;
  else render({ mantener: true });
});
document.addEventListener('focusout', () =>
  setTimeout(() => {
    if (refrescoPendiente && !capa && !escribiendo()) {
      refrescoPendiente = false;
      render({ mantener: true });
    }
  }, 300),
);

// Cuando la app ya está en pantalla, para no demorar el arranque.
setTimeout(iniciarClarity, 2500);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
