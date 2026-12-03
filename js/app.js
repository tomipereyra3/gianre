import * as S from './store.js';
import { h, fill, icon, plate, avatar, field, input, autosize, snack, cerrarSnackViejo } from './ui.js';
import { dibujarImagenes, dibujarPDF, dibujarRemito, archivoPNG, archivoPDF, FUENTES } from './report.js';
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
  [/^\/auto\/(\w+)(?:\/(resumen|diagnostico|reparacion|historial))?(?:\/(\w+))?$/, vehiculo],
  [/^\/cliente\/(\w+)$/, fichaCliente],
  [/^\/diag\/(\w+)$/, (id) => S.getDiag(id) && vehiculo(S.getDiag(id).autoId, 'diagnostico', id)],
  [/^\/mail\/(\w+)$/, pantallaMail],
  [/^\/ajustes$/, ajustes],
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
const seccionDe = (r) => (/^\/nuevo/.test(r || '') ? '/nuevo' : SECCIONES.includes(r) ? r : seccionBase);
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
  menuAuto = null;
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
  const menus = () => {
    pintarLateral(!v && !sinTaller);
    pintarMenu(!v && !sinTaller ? menuAuto : null);
  };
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
  // Vehículo: al bajar, el encabezado grande se va y queda una barra chica arriba.
  const veh = document.querySelector('.screen.vehiculo');
  // (En Diagnóstico no hay encabezado del auto, así que no hay barra chica.)
  if (veh?.querySelector('.veh-top')) {
    const mini = veh.querySelector('.veh-mini');
    const arriba = veh.querySelector('.veh-top')?.getBoundingClientRect().bottom ?? 0;
    const chico = scrollY > 4 && arriba <= (mini?.offsetHeight || 0) + 1;
    veh.classList.toggle('compacto', chico);
    if (mini) mini.inert = !chico;
  }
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

// ---------- Menú de abajo (celular): solo adentro de un auto, con sus secciones.
// En el inicio no hay menú: la lista de autos y el botón redondo para agregar.

const TABS_AUTO = [
  ['resumen', 'history', 'Resumen'],
  ['diagnostico', 'clipboard', 'Diagnóstico'],
  ['reparacion', 'wrench', 'Reparación'],
];
// Lo deja armado la pantalla del auto: { a, tab, pend }.
let menuAuto = null;
let menuApp = null;

const botonesTabs = (m) =>
  TABS_AUTO.map(([k, ic, texto]) =>
    h(
      'button',
      {
        type: 'button',
        'aria-current': m.tab === k ? 'page' : null,
        onclick: () => (m.tab === k ? scrollTo({ top: 0, behavior: 'smooth' }) : go(`/auto/${m.a.id}/${k}`, { replace: true })),
      },
      h(
        'span',
        { class: 'ic' },
        icon(ic),
        k === 'reparacion' && m.pend
          ? h('span', { class: 'badge', 'aria-label': m.pend === 1 ? '1 pendiente' : `${m.pend} pendientes` }, String(m.pend))
          : null,
      ),
      h('span', null, texto),
    ),
  );

function pintarMenu(m) {
  document.body.classList.toggle('con-menu-app', !!m);
  if (!m) {
    if (menuApp) menuApp.hidden = true;
    return;
  }
  if (!menuApp) {
    menuApp = h('nav', { class: 'menu-app', 'aria-label': 'Secciones del vehículo' });
    document.body.append(menuApp);
  }
  fill(menuApp, botonesTabs(m));
  menuApp.hidden = false;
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
const barTitulo = (t) => h('div', { class: 'bar-title' }, t);
const titulo = (t) => h('h2', { class: 'label' }, t);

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

function completarTelefono(nombre, tel) {
  nombre.addEventListener('change', () => {
    const c = S.db.clientes.find((x) => S.fold(x.nombre) === S.fold(nombre.value));
    if (c && !tel.value) tel.value = c.telefono || '';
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

// En qué paso está cada vehículo. Si no tiene nada pendiente, no lleva cartel.
const PASO = { enviar: 'Para enviar', espera: 'Esperando', repara: 'En reparación', pendientes: 'Con pendientes' };
const pillPaso = (paso, cls = '') =>
  PASO[paso] ? h('span', { class: `pill ${cls}`, 'data-paso': paso }, h('i', { class: 'dot' }), PASO[paso]) : null;

const mayusculas = (t) => t.trim().replace(/(^|\s)(\p{L})/gu, (_, s, l) => s + l.toUpperCase());

// Tarjeta de un auto: patente, modelo y cliente, y en qué paso está.
function filaAuto(a, c, cuando, onclick, cls = '') {
  const principal = S.nombreAuto(a) || c?.nombre;
  const sub = principal ? [S.nombreAuto(a) ? c?.nombre : null, cuando].filter(Boolean).join(' · ') : '';
  return h(
    'button',
    { class: `auto ${cls}`, type: 'button', onclick: onclick || (() => go('/auto/' + a.id)) },
    h('span', { class: 'auto-id' }, identidad(a, c)),
    h('span', { class: 'auto-titulo' }, principal || cuando.charAt(0).toUpperCase() + cuando.slice(1)),
    sub ? h('span', { class: 'auto-sub' }, sub) : null,
    pillPaso(S.pasoAuto(a.id)?.paso),
    h('span', { class: 'auto-go', 'aria-hidden': 'true' }, icon('arrow')),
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
      snack('Listo. Tus datos quedan guardados con tu email.');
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

function botonInstalar() {
  if (!esCelular() || instalada()) return null;
  return h('button', { class: 'btn-instalar', type: 'button', onclick: instalar }, icon('download'), 'Instalar app');
}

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
      snack(equipo ? `Iniciaste sesión en ${S.db.taller?.nombre || 'el taller'}` : 'Dispositivo conectado. Ya tenés los mismos datos.');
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

// Mientras bajan los datos del taller: la pantalla de vehículos con bloques que titilan.
function esqueletoInicio() {
  const sk = (ancho, alto, d = 0, cls = '') =>
    h('span', { class: `sk ${cls}`, style: `width:${ancho};height:${alto}px;animation-delay:${d}ms` });
  const anchos = [['78%', '52%'], ['62%', '40%'], ['84%', '58%'], ['68%', '46%'], ['58%', '50%'], ['74%', '42%']];
  return h(
    'div',
    { class: 'screen inicio cargando', 'aria-busy': 'true' },
    h('p', { class: 'solo-lector', role: 'status' }, 'Cargando vehículos…'),
    h(
      'header',
      { class: 'home-head' },
      h('img', { class: 'home-logo', src: 'logo-gianre.svg', alt: 'Gianre hnos', width: '124', height: '27' }),
      h('span', { class: 'icon-btn hueco', 'aria-hidden': 'true' }),
    ),
    h('div', { class: 'home-saludo' }, h('h1', null, 'Vehículos')),
    h(
      'div',
      { class: 'autos', 'aria-hidden': 'true' },
      anchos.map(([w1, w2], i) =>
        h(
          'div',
          { class: 'sk-fila' },
          sk('92px', 30, i * 70, 'claro'),
          h('span', { class: 'sk-textos' }, sk(w1, 13, i * 70, 'claro'), sk(w2, 10, i * 70, 'claro')),
          h('span', { class: 'sk-lado' }, sk('64px', 20, i * 70, 'claro'), sk('50px', 10, i * 70, 'claro')),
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

// Fila del Taller: Notificaciones, con un solo botón para activar o desactivar.
function filaAvisos() {
  const card = h('div', { class: 'card fila-avisos' });
  const fila = (accion) =>
    h(
      'div',
      { class: 'row' },
      h('span', { class: 'avatar mas' }, icon('campana')),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'Notificaciones')),
      accion,
    );
  const boton = (texto, onclick, cls = 'btn btn-gris btn-sm') => h('button', { class: cls, type: 'button', onclick }, texto);
  const pintar = async () => {
    const e = await Sync.estadoAvisos();
    if (e === 'imposible') {
      // En el iPhone llegan solo con la app instalada; otros navegadores no los reciben.
      const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !instalada();
      card.hidden = !iphone;
      return iphone && fill(card, fila(boton('Activar', instalar, 'btn btn-primary btn-sm')));
    }
    card.hidden = false;
    if (e === 'bloqueados')
      return fill(card, fila(boton('Activar', () => snack('Están bloqueadas en los ajustes del celular'), 'btn btn-primary btn-sm')));
    if (e === 'activos')
      return fill(
        card,
        fila(
          boton('Desactivar', async () => {
            await Sync.desactivarAvisos();
            snack('Notificaciones desactivadas');
            pintar();
          }),
        ),
      );
    const activar = boton('Activar', () => activarAvisosUI(activar), 'btn btn-primary btn-sm');
    fill(card, fila(activar));
  };
  pintar();
  return card;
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
  hoja('Sumar un mecánico', [cuerpo, h('button', { class: 'btn btn-ghost block', type: 'submit' }, 'Listo')], {
    onSubmit: () => cerrarCapa(),
  });
  Promise.all([Sync.codigoEquipo(), cargarQR()])
    .then(([codigo, qrcode]) => {
      const link = `${location.origin}${location.pathname}#/unirse/${codigo}`;
      const texto = `Entrá a ${S.db.taller?.nombre || 'nuestro taller'} en Gianre: ${link}`;
      fill(
        cuerpo,
        h('p', { class: 'vincular-texto' }, 'Escaneá este QR con el nuevo dispositivo para iniciar sesión'),
        dibujarQR(qrcode, link),
        h('span', { class: 'codigo-label' }, 'Código (opcional)'),
        h('div', { class: 'codigo-grande' }, `${codigo.slice(0, 4)} ${codigo.slice(4)}`),
        enlace(
          `https://wa.me/?text=${encodeURIComponent(texto)}`,
          { class: 'btn btn-wa block' },
          icon('wa'),
          'Mandarle el link por WhatsApp',
        ),
        h('p', { class: 'hint' }, 'El QR es válido para todo el equipo.'),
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
  const ayuda = h('p', { class: 'hint' }, 'o escribí el código que aparece abajo del QR');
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
      fill(estado, 'Apuntá al QR que te muestra el dueño del taller');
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
      fill(ayuda, 'Escribí el código que aparece abajo del QR');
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
        ayuda,
        campo,
        boton,
      ),
    ),
  );
}

// Lo que se escribió en el buscador de Vehículos queda al volver.
let busqueda = '';


// ---------- Vehículos: todos, con buscador y el paso de cada uno

// Desde el buscador de Vehículos: lo que no existe se crea directo (va a "Completar datos").
let nuevoCon = null;
let marcaFiltro = '';

// Marcas: solo si hay más de una. "Todas" primero, después las más cargadas.
function filtroMarcas(autos, alCambiar) {
  const cuenta = new Map();
  for (const a of autos) {
    const m = S.marcaDe(a);
    if (m) cuenta.set(m, (cuenta.get(m) || 0) + 1);
  }
  const marcas = [...cuenta].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  if (marcaFiltro && !cuenta.has(marcaFiltro)) marcaFiltro = '';
  const filtro = h('nav', { class: 'marcas', 'aria-label': 'Filtrar por marca', hidden: marcas.length < 2 });
  const pintarMarcas = () =>
    fill(
      filtro,
      [['', 'Todas', autos.length], ...marcas.map(([m, n]) => [m, m, n])].map(([m, label, n]) =>
        h(
          'button',
          {
            class: 'marca',
            type: 'button',
            'aria-pressed': String(marcaFiltro === m),
            onclick: () => {
              marcaFiltro = m;
              pintarMarcas();
              alCambiar();
            },
          },
          label,
          h('small', null, String(n)),
        ),
      ),
    );
  pintarMarcas();
  return filtro;
}

function vehiculos() {
  const autos = S.db.autos;
  const lista = h('div', { class: 'autos' });
  const filtro = filtroMarcas(autos, () => dibujar());

  const filaCrear = (t) => {
    const esPatente = S.parecePatente(t);
    const base = esPatente ? { patente: S.normPatente(t) } : { nombre: mayusculas(t) };
    return h(
      'button',
      {
        class: 'auto nueva',
        type: 'button',
        onclick: () => {
          nuevoCon = base;
          go('/nuevo');
        },
      },
      h('span', { class: 'auto-id' }, esPatente ? plate(base.patente) : h('span', { class: 'avatar persona-nueva' }, icon('personaMas'))),
      h('span', { class: 'auto-titulo' }, esPatente ? 'Agregar vehículo nuevo' : base.nombre),
      h('span', { class: 'auto-sub' }, esPatente ? 'Se crea con esta patente' : 'Agregar cliente nuevo'),
      h('span', { class: 'auto-go', 'aria-hidden': 'true' }, icon('add')),
    );
  };

  const dibujar = () => {
    if (!autos.length) return lista.replaceChildren(vacioInicio());
    const t = busqueda.trim();
    const res = S.buscarAutos(busqueda).filter(({ a }) => !marcaFiltro || S.marcaDe(a) === marcaFiltro);
    // Una patente completa que no está cargada también se ofrece para crear.
    const patenteNueva = S.parecePatente(t) && S.normPatente(t).length >= 6 && !S.autoPorPatente(t);
    const crear = t.length >= 2 && (!res.length || patenteNueva) ? filaCrear(t) : null;
    lista.replaceChildren(
      ...(res.length
        ? [crear, ...res.map(({ a, c, t: ts }) => filaAuto(a, c, S.hace(ts)))]
        : [
            h('p', { class: 'none' }, marcaFiltro && !t ? `No hay vehículos ${marcaFiltro}` : `No hay vehículos que coincidan con “${t}”`),
            crear,
          ]
      ).filter(Boolean),
    );
  };

  dibujar();

  return h(
    'div',
    { class: 'screen inicio vehiculos' },
    h(
      'header',
      { class: 'home-head' },
      h('img', { class: 'home-logo', src: 'logo-gianre.svg', alt: 'Gianre hnos', width: '124', height: '27' }),
      botonInstalar(),
      iconBtn('tune', 'Ajustes', () => go('/ajustes'), 'solo-celu'),
    ),
    h('div', { class: 'home-saludo' }, h('h1', null, 'Vehículos')),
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
              placeholder: 'Buscar patente, cliente o modelo',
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
    h('button', { class: 'fab', type: 'button', 'aria-label': 'Nuevo diagnóstico', onclick: () => go('/nuevo') }, icon('add')),
  );
}

function vacioInicio() {
  return h(
    'div',
    { class: 'empty' },
    h('h3', null, 'Todavía no hay vehículos'),
  );
}

// ---------- Nuevo diagnóstico: un solo dato (patente o cliente) y a escribir

function nuevo() {
  // Lo que ya se había escrito en el buscador sigue escrito.
  let q = busqueda;
  const desdeBuscador = !!nuevoCon;
  const pantalla = h('div', { class: 'screen nuevo-diag' });
  const resultados = h('div', { class: 'autos' });
  const filtro = filtroMarcas(S.db.autos, () => actualizar());

  const campo = h('input', {
    placeholder: 'Patente o nombre del cliente',
    maxlength: '40',
    autocapitalize: 'words',
    autocomplete: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    enterkeyhint: 'go',
    'aria-label': 'Patente o nombre del cliente',
    oninput: (e) => {
      q = e.target.value;
      // La patente se acomoda sola: AD 482 KJ / ABC 123.
      const f = S.fmtPatente(q);
      if (S.parecePatente(q) && f.includes(' ') && f !== q && e.target.selectionStart === q.length) {
        e.target.value = f;
      }
      actualizar();
    },
  });

  let primero = null; // lo que hace Enter: la primera fila de la lista
  enterPasaA(campo, () => primero?.());

  function actualizar() {
    const t = q.trim();
    const esPatente = S.parecePatente(t);
    const qp = S.normPatente(t);
    const exacto = esPatente
      ? S.autoPorPatente(qp)
      : S.buscarAutos(t).find(({ c }) => c && S.fold(c.nombre) === S.fold(t))?.a;
    const matches = S.buscarAutos(t).filter(({ a }) => !marcaFiltro || S.marcaDe(a) === marcaFiltro);
    if (exacto) matches.sort((x, y) => (y.a === exacto) - (x.a === exacto));

    const puedeCrear = t.length >= 2 && !(esPatente && exacto);
    const nueva = puedeCrear ? filaNueva(t, esPatente, qp, !!exacto) : null;

    const filas = matches.map(({ a, c, t: ts }) =>
      filaAuto(a, c, S.hace(ts), () => empezarCon(a), a === exacto ? 'exacto' : ''),
    );
    // Enter: el vehículo exacto si ya está cargado; si no, lo nuevo; si no, la primera coincidencia.
    primero = exacto ? () => empezarCon(exacto) : puedeCrear ? crear : matches.length ? () => empezarCon(matches[0].a) : null;

    // Primero, agregar lo nuevo. Abajo, lo que ya está cargado.
    resultados.replaceChildren(...[nueva, ...filas].filter(Boolean));
  }

  // Patente: se ve la patente. Nombre: una persona para sumar como cliente.
  function filaNueva(t, esPatente, qp, yaEsCliente) {
    return h(
      'button',
      { class: 'auto nueva', type: 'button', onclick: crear },
      h('span', { class: 'auto-id' }, esPatente ? plate(qp) : h('span', { class: 'avatar persona-nueva' }, icon('personaMas'))),
      h('span', { class: 'auto-titulo' }, esPatente ? 'Agregar vehículo nuevo' : mayusculas(t)),
      h(
        'span',
        { class: 'auto-sub' },
        esPatente ? 'Se crea con esta patente' : yaEsCliente ? 'Agregar otro vehículo' : 'Agregar cliente nuevo',
      ),
      h('span', { class: 'auto-go', 'aria-hidden': 'true' }, icon('add')),
    );
  }

  function empezarCon(a) {
    busqueda = '';
    const d = S.nuevoDiag(a.id);
    go(`/auto/${a.id}/diagnostico/${d.id}`, { replace: true });
  }

  function crear() {
    const t = q.trim();
    if (t.length < 2) return sacudir(campo);
    pasoDatos(S.parecePatente(t) ? { patente: S.normPatente(t) } : { nombre: mayusculas(t) });
  }

  function pasoBuscar() {
    // Es la misma pantalla del buscador: cambia el título y aparece la flecha.
    pantalla.classList.remove('angosta');
    pantalla.classList.add('inicio', 'vehiculos');
    fill(
      pantalla,
      h('header', { class: 'home-head' }, backBtn('/')),
      h('div', { class: 'home-saludo con-volver' }, iconBtn('back', 'Volver', () => volver('/'), 'solo-compu'), h('h1', null, 'Agregar vehículo')),
      h('div', { class: 'search' }, h('label', null, icon('search'), campo)),
      filtro,
      resultados,
    );
    actualizar();
  }

  // Lo mínimo del vehículo y del cliente. Todo se puede omitir y completar después.
  function pasoDatos(base) {
    refrescarListas();
    const pat = base.patente ? null : input({ autocapitalize: 'characters', maxlength: '10', placeholder: 'Ej: AB 123 CD' });
    const mod = input({ autocapitalize: 'words', placeholder: 'Ej: Fiat Cronos' });
    const an = input({ inputmode: 'numeric', maxlength: '4' });
    const nom = input({ value: base.nombre, autocapitalize: 'words', placeholder: 'Ej: Martín Gómez', list: 'dl-clientes' });
    const tel = input({ type: 'tel', inputmode: 'tel', placeholder: 'Ej: 11 2345 6789' });
    const em = input({ value: '', type: 'email', inputmode: 'email', autocomplete: 'off', autocapitalize: 'off', placeholder: 'Ej: martin@gmail.com', enterkeyhint: 'go' });
    if (pat) sugerirAnio(pat, an);
    else {
      const x = S.anioPorPatente(base.patente);
      if (x) an.placeholder = `≈ ${x}`;
    }
    completarTelefono(nom, tel);
    const orden = [pat, mod, an, nom, tel, em].filter(Boolean);
    orden.forEach((el, i) => enterPasaA(el, orden[i + 1] || (() => terminar(true))));

    function terminar(conDatos) {
      const v = (el) => (conDatos && el ? el.value.trim() : '');
      const p = base.patente || S.normPatente(v(pat));
      const c = S.clientePara({ nombre: v(nom) || base.nombre || '', telefono: v(tel), email: v(em) });
      let a = p ? S.autoPorPatente(p) : null;
      if (a) {
        if (c) a.clienteId = c.id;
        a.modelo ||= v(mod);
        a.anio ||= v(an);
      } else {
        a = S.crearAuto({ patente: p, modelo: v(mod), anio: v(an), clienteId: c?.id || null });
      }
      S.save();
      empezarCon(a);
    }

    pantalla.classList.remove('inicio', 'vehiculos');
    pantalla.classList.add('angosta');
    fill(
      pantalla,
      bar(
        iconBtn('back', 'Volver', () => {
          // Si se vino desde el buscador del inicio, se vuelve ahí.
          if (desdeBuscador) return volver('/');
          pasoBuscar();
          campo.focus({ preventScroll: true });
        }),
        barTitulo('Nuevo diagnóstico'),
        hueco(),
      ),
      h(
        'div',
        { class: 'nuevo-titulo' },
        h(
          'div',
          { class: 'datos-id' },
          base.patente
            ? plate(base.patente, 'sm')
            : [h('span', { class: 'avatar persona-nueva sm' }, icon('persona')), h('b', null, base.nombre)],
        ),
        h('h1', null, 'Completar datos'),
      ),
      h(
        'div',
        { class: 'datos-form' },
        h(
          'section',
          { class: 'datos-grupo' },
          h('h2', { class: 'datos-sub' }, 'Vehículo'),
          h(
            'div',
            { class: 'fields' },
            pat ? field('Patente', pat) : null,
            h('div', { class: 'fields-row' }, field('Marca y modelo', mod), field('Año', an, 'w-anio')),
          ),
        ),
        h(
          'section',
          { class: 'datos-grupo' },
          h('h2', { class: 'datos-sub' }, 'Cliente'),
          h('div', { class: 'fields' }, field('Nombre y apellido', nom), field('Número de WhatsApp', tel), field('Email', em)),
        ),
      ),
      h(
        'div',
        { class: 'bottombar' },
        h('button', { class: 'btn btn-gris omitir', type: 'button', onclick: () => terminar(false) }, 'Omitir'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => terminar(true) }, 'Continuar', icon('flecha')),
      ),
    );
    scrollTo(0, 0);
    // En el mismo toque: así el teclado sigue arriba (iOS incluido).
    orden[0].focus({ preventScroll: true });
  }

  if (nuevoCon) {
    const base = nuevoCon;
    nuevoCon = null;
    q = base.patente ? S.fmtPatente(base.patente) : base.nombre;
    campo.value = q;
    pasoDatos(base);
    enfocar = pantalla.querySelector('.datos-form input');
  } else {
    campo.value = q;
    pasoBuscar();
    enfocar = campo;
  }
  return pantalla;
}

// ---------- Diagnóstico: se escribe como un mensaje de WhatsApp, una falla por renglón
// Vive dentro de la sección "Diagnóstico" del vehículo.

// Un diagnóstico enviado queda cerrado; "Editar" lo abre hasta que se vuelve a enviar o se sale.
let diagEditable = null;

function editorPartes(d, a) {
  if (d.enviado && diagEditable !== d.id) return diagnosticoCerrado(d, a);
  refrescarListas();
  salir = () => {
    confirmar();
    if (S.vacio(d)) S.borrarDiag(d.id);
    S.save();
    diagEditable = null;
  };
  // Se guarda solo con cada cambio; la marca "Guardado" lo hace visible.
  const marcaGuardado = h('span', { class: 'guardado', hidden: true }, icon('check'), 'Guardado');
  const guardar = () => {
    S.save();
    marcaGuardado.hidden = false;
    programarPrevia();
  };
  const lista = h('div', { class: 'items' });
  const filas = new Map();

  const nuevoItem = h('input', {
    placeholder: 'Agregar falla detectada',
    list: 'dl-items',
    autocomplete: 'off',
    autocapitalize: 'sentences',
    enterkeyhint: 'enter',
    'aria-label': 'Agregar falla detectada',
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

  function agregar(texto, estado, precio = null) {
    const it = { id: S.uid(), texto, estado, precio, resultado: null, resultadoFecha: null };
    d.items.push(it);
    guardar();
    lista.append(filaItem(it, true));
    // Si vuelve una falla que ya tenía precio, se muestran los precios.
    if (precio) activarPrecios();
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
        'aria-label': 'Falla detectada',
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
    // La prioridad cambia con un toque: Pendiente → Urgente → Buen estado.
    const chip = h(
      'button',
      {
        class: 'chip',
        type: 'button',
        'data-estado': it.estado,
        'aria-label': `Prioridad ${S.ESTADO_LABEL[it.estado]}. Tocá para cambiar.`,
        onclick: () => {
          it.estado = S.SIGUIENTE[it.estado];
          chip.dataset.estado = it.estado;
          chip.lastChild.textContent = S.ESTADO_LABEL[it.estado];
          chip.setAttribute('aria-label', `Prioridad ${S.ESTADO_LABEL[it.estado]}. Tocá para cambiar.`);
          chip.classList.remove('tap');
          void chip.offsetWidth;
          chip.classList.add('tap');
          guardar();
        },
      },
      h('i', { class: 'dot' }),
      h('span', null, S.ESTADO_LABEL[it.estado]),
    );
    const precio = h('input', {
      class: 'precio',
      inputmode: 'numeric',
      autocomplete: 'off',
      placeholder: 'Precio',
      'aria-label': `Precio de ${it.texto}`,
      value: it.precio ? Number(it.precio).toLocaleString('es-AR') : '',
      oninput: (e) => {
        const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
        it.precio = Number.isFinite(n) && n > 0 ? n : null;
        e.target.value = it.precio ? it.precio.toLocaleString('es-AR') : '';
        guardar();
        sumar();
      },
    });
    enterPasaA(precio, () => precio.blur());
    const row = h(
      'div',
      { class: `item${animar ? ' nuevo' : ''}` },
      chip,
      h(
        'div',
        { class: 'item-cuerpo' },
        txt,
        h('label', { class: 'precio-fila' }, h('span', null, '$'), precio),
        // Lo que ya se arregló lo dice acá también.
        S.hecho(it)
          ? h(
              'span',
              { class: 'res-tag res-hecho' },
              `Hecho${it.resultadoFecha ? ` el ${S.fmtFecha(it.resultadoFecha)}` : ''}${it.resultadoKm ? ` · ${S.fmtKm(it.resultadoKm)} km` : ''}`,
            )
          : null,
      ),
      h(
        'button',
        {
          class: 'x',
          type: 'button',
          'aria-label': 'Quitar falla',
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
        icon('close'),
      ),
    );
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


  // Kilometraje y observaciones: solo si los quieren, escondidos detrás de un "+".
  const km = h('input', {
    inputmode: 'numeric',
    placeholder: '0',
    autocomplete: 'off',
    value: S.fmtKm(d.km),
    'aria-label': 'Kilometraje',
    oninput: (e) => {
      const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
      d.km = Number.isFinite(n) && n > 0 ? n : null;
      e.target.value = S.fmtKm(d.km);
      guardar();
    },
  });
  enterPasaA(km, () => km.blur());
  const kmBox = h('label', { class: 'km', hidden: !d.km }, h('span', null, 'Kilometraje'), km, h('span', { class: 'unit' }, 'km'));

  const nota = autosize(
    h('textarea', {
      class: 'input nota',
      rows: '2',
      placeholder: 'Observaciones para el cliente',
      'aria-label': 'Observaciones para el cliente',
      value: d.nota || '',
      oninput: (e) => {
        d.nota = e.target.value;
        guardar();
      },
    }),
  );
  const notaBox = h('div', { class: 'nota-box', hidden: !(d.nota || '').trim() }, nota);

  const extra = (label, box, foco) => {
    const b = h(
      'button',
      {
        class: 'chip-add',
        type: 'button',
        hidden: !box.hidden,
        onclick: () => {
          box.hidden = false;
          b.hidden = true;
          foco.focus();
        },
      },
      icon('add'),
      label,
    );
    return b;
  };

  function eliminar() {
    const borrar = () => {
      const tenia = !S.vacio(d);
      const deshacer = S.borrarDiag(d.id);
      S.save();
      salir = null;
      go(`/auto/${a.id}`, { replace: true });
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

  // Precios: aparecen cuando el mecánico ya los averiguó (presupuesto).
  let conPrecios = !!d.precios || S.conPrecio(d.items);
  const totales = [];
  function sumar() {
    const vivos = d.items.filter((i) => i.texto.trim());
    const t = S.suma(vivos);
    for (const el of totales) {
      fill(
        el,
        h('span', null, vivos.length === 1 ? 'Presupuesto · 1 falla' : `Presupuesto · ${vivos.length} fallas`),
        h('b', null, S.fmtPrecio(t)),
      );
      el.hidden = !conPrecios || !t;
    }
  }
  // La tarjeta de abajo: total y enviar.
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
          { class: 'btn btn-wa', type: 'button', onclick: () => enviar(d, enCelu ? 'png' : formatoPrevia) },
          icon('wa'),
          d.enviado ? 'Enviar de nuevo' : conPrecios ? 'Enviar presupuesto' : 'Enviar diagnóstico',
        ),
        botonMail(d),
        botonImprimir(d),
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
    if (S.vacio(d))
      return fill(previaHojas);
    const datos = datosReporte(d);
    const hojas = formatoPrevia === 'pdf' ? dibujarPDF(datos) : dibujarImagenes(datos);
    fill(
      previaHojas,
      S.db.taller?.logo
        ? null
        : h('button', { class: 'sumar-logo', type: 'button', onclick: () => elegirLogo(pintarPrevia) }, icon('image'), 'Agregar el logo del taller'),
      h('div', { class: `hojas ${formatoPrevia}` }, hojas),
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

  function activarPrecios() {
    if (conPrecios) return;
    conPrecios = d.precios = true;
    guardar();
    cuerpo.classList.add('con-precios');
    btnPrecios.hidden = true;
    btnSinPrecios.hidden = false;
    sumar();
  }
  // Borrar todos los precios de una vez (con Deshacer).
  function quitarPrecios() {
    const antes = d.items.map((i) => [i, i.precio]);
    for (const i of d.items) i.precio = null;
    d.precios = false;
    S.save();
    refrescar();
    snack('Precios quitados', 'Deshacer', () => {
      if (!S.getDiag(d.id)) return;
      for (const [i, p] of antes) i.precio = p;
      d.precios = true;
      S.save();
      refrescar();
    });
  }
  const btnSinPrecios = h(
    'button',
    { class: 'chip-add quitar', type: 'button', hidden: !conPrecios, onclick: quitarPrecios },
    icon('close'),
    'Quitar precios',
  );
  const btnPrecios = h(
    'button',
    {
      class: 'chip-add',
      type: 'button',
      hidden: conPrecios,
      onclick: () => {
        activarPrecios();
        lista.querySelector('.precio')?.focus();
      },
    },
    icon('add'),
    'Agregar precios',
  );

  // Diagnóstico nuevo: el teclado ya abierto, listo para escribir.
  if (!d.items.length) enfocar = nuevoItem;

  // Arriba: cuál es (el de hoy o uno anterior) y si ya se le mandó al cliente.
  const ultimo = S.diagsDe(a.id)[0];
  const crearNuevo = () => {
    const nd = S.nuevoDiag(a.id);
    go(`/auto/${a.id}/diagnostico/${nd.id}`, { replace: true });
  };
  const cabeza = h(
    'div',
    { class: 'sec' },
    h(
      'div',
      { class: 'sec-head' },
      volverDiag(),
      h(
        'div',
        { class: 'sec-tit' },
        h('h2', null, 'Diagnóstico'),
        h('small', null, h('span', null, S.fmtFecha(d.fecha, true)), marcaGuardado),
      ),
      h('span', { class: `estado-diag${d.enviado ? ' enviado' : ''}` }, d.enviado ? `Enviado el ${S.fmtFecha(d.enviado)}` : 'Sin enviar'),
    ),
    d.enviado
      ? h(
          'div',
          { class: 'editando' },
          h('span', null, icon('edit'), 'Editando'),
          h(
            'button',
            {
              class: 'btn-text',
              type: 'button',
              onclick: () => {
                confirmar();
                S.save();
                diagEditable = null;
                refrescar();
              },
            },
            'Listo',
          ),
        )
      : null,
    d.enviado || ultimo !== d
      ? h('button', { class: 'btn btn-gris block', type: 'button', onclick: crearNuevo }, icon('add'), 'Crear diagnóstico nuevo')
      : null,
  );

  const cuerpo = h(
    'div',
    { class: `editor-cols${conPrecios ? ' con-precios' : ''}` },
    h(
      'div',
      { class: 'editor-main' },
      h(
        'section',
        { class: 'lista-fallas', 'aria-label': 'Fallas' },
        lista,
        h('label', { class: 'add' }, h('span', { class: 'plus' }, icon('add')), nuevoItem),
      ),
      h('div', { class: 'extras' }, btnPrecios, btnSinPrecios, extra('Agregar kilometraje', kmBox, km), extra('Agregar observaciones', notaBox, nota)),
      kmBox,
      notaBox,
      h('div', { class: 'sec-pie' }, h('button', { class: 'btn-text danger', type: 'button', onclick: eliminar }, 'Eliminar este diagnóstico')),
    ),
    h(
      'aside',
      { class: 'previa', 'aria-label': 'Vista previa' },
      h('div', { class: 'previa-head' }, h('h2', null, 'Vista previa para el cliente'), previaOpciones),
      previaHojas,
      tarjetaEnvio(false),
    ),
  );
  const abajo = tarjetaEnvio(true);
  sumar();
  return { cuerpo: [cabeza, cuerpo], abajo, clase: 'editor' };
}

// Diagnóstico ya enviado: se ve como lo recibió el cliente, cerrado, con "Editar".
function diagnosticoCerrado(d, a) {
  salir = () => (diagEditable = null);
  const items = S.porSemaforo(d.items.filter((i) => i.texto.trim()));
  const total = S.suma(items);
  const crearNuevo = () => {
    const nd = S.nuevoDiag(a.id);
    go(`/auto/${a.id}/diagnostico/${nd.id}`, { replace: true });
  };
  const editar = () => {
    diagEditable = d.id;
    refrescar();
  };
  const cabeza = h(
    'div',
    { class: 'sec' },
    h(
      'div',
      { class: 'sec-head' },
      volverDiag(),
      h(
        'div',
        { class: 'sec-tit' },
        h('h2', null, 'Diagnóstico'),
        h('small', null, S.fmtFecha(d.fecha, true)),
      ),
      h('button', { class: 'lapiz', type: 'button', 'aria-label': 'Editar diagnóstico', title: 'Editar diagnóstico', onclick: editar }, icon('edit')),
    ),
    h(
      'p',
      { class: 'enviado-linea' },
      icon('check'),
      `Enviado ${d.enviadoPor === 'email' ? 'por email' : 'por WhatsApp'} el ${S.fmtFecha(d.enviado)}`,
    ),
    h('button', { class: 'btn btn-gris block', type: 'button', onclick: crearNuevo }, icon('add'), 'Crear diagnóstico nuevo'),
  );
  const cuerpo = h(
    'div',
    { class: 'editor-cols cerrado-cols' },
    h(
      'div',
      { class: 'editor-main' },
      h(
        'section',
        { class: 'lista-fallas', 'aria-label': 'Ítems' },
        h(
          'div',
          { class: 'items solo-lectura' },
          items.map((it) =>
            h(
              'div',
              { class: 'item' },
              h('span', { class: 'chip', 'data-estado': it.estado }, S.ESTADO_LABEL[it.estado]),
              h(
                'div',
                { class: 'item-cuerpo' },
                h('p', { class: 'item-texto' }, it.texto.trim()),
                it.precio ? h('span', { class: 'item-precio' }, S.fmtPrecio(it.precio)) : null,
                S.hecho(it)
                  ? h('span', { class: 'res-tag res-hecho' }, `Hecho${it.resultadoFecha ? ` el ${S.fmtFecha(it.resultadoFecha)}` : ''}`)
                  : null,
              ),
            ),
          ),
        ),
      ),
      (d.nota || '').trim()
        ? h('div', { class: 'nota-cerrada' }, h('small', null, 'Observaciones'), h('p', null, d.nota.trim()))
        : null,
    ),
  );
  const abajo = h(
    'div',
    { class: 'envio' },
    total
      ? h(
          'div',
          { class: 'envio-total' },
          h('span', null, items.length === 1 ? 'Presupuesto · 1 ítem' : `Presupuesto · ${items.length} ítems`),
          h('b', null, S.fmtPrecio(total)),
        )
      : null,
    h(
      'div',
      { class: 'envio-botones' },
      h('button', { class: 'btn btn-wa', type: 'button', onclick: () => enviar(d, esCompu.matches ? formatoPrevia : 'png') }, icon('wa'), 'Enviar de nuevo'),
      botonMail(d),
      botonImprimir(d),
    ),
  );
  return { cuerpo: [cabeza, cuerpo], abajo, clase: 'editor cerrado-diag' };
}

// En Diagnóstico y Reparación no está el encabezado del auto: la flecha para volver va al lado del título.
const volverDiag = () => iconBtn('back', 'Volver', () => volver(seccionBase), 'volver-diag');

// El botón redondo del email, al lado del de WhatsApp.
const botonMail = (d) =>
  h(
    'button',
    { class: 'btn-circulo envio-mail', type: 'button', 'aria-label': 'Enviar por email', title: 'Enviar por email', onclick: () => enviarPorEmail(d) },
    icon('mail'),
  );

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
    bar(backBtn(`/auto/${a.id}/diagnostico`)),
    h('div', { class: 'tab-titulo' }, h('h1', null, 'Enviar por mail')),
    h('div', { class: 'fields pad' }, field('Mail del cliente', campo)),
    h('div', { class: 'pad' }, h('p', { class: 'label-chico' }, 'Así lo recibe'), hojas),
    h('div', { class: 'bottombar' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: enviarlo }, icon('mail'), 'Enviar presupuesto'), botonImprimir(d)),
  );
}

// En el celular se comparte el PDF (Mail, Gmail…) y el mail del cliente queda copiado para pegarlo.
// En la compu se descarga el PDF y se abre el mail ya escrito, para adjuntarlo.
function enviarRemito(d, a, c, numero) {
  if (borradoEnOtro(d)) return;
  const t = S.db.taller || {};
  const patente = a.patente ? S.fmtPatente(a.patente) : '';
  const nro = String(numero).padStart(5, '0');
  const nombre = `Presupuesto-${[a.patente, nro].filter(Boolean).join('-')}.pdf`;
  const file = archivoPDF(dibujarRemito({ ...datosReporte(d), numero }), nombre);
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
    volver(`/auto/${a.id}/diagnostico`);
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
    () => listo('Enviado. Quedó guardado en el historial'),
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

function nombreArchivo(d, ext, modo = 'diagnostico') {
  const a = S.getAuto(d.autoId);
  const que = modo === 'trabajo' ? 'Trabajo-realizado' : 'Diagnostico';
  return `${que}-${a?.patente || 'auto'}-${S.isoLocal(modo === 'trabajo' ? Date.now() : d.fecha)}.${ext}`;
}

function descargar(file) {
  const url = URL.createObjectURL(file);
  // Sin agregarlo a la página: el nombre del archivo lleva la patente.
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// La imagen es cuadrada: entra entera en el chat. Si no entra todo en una, van varias numeradas.
function archivos(datos, formato, nombre) {
  if (formato === 'pdf') return [archivoPDF(dibujarPDF(datos), nombre)];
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

// modo 'diagnostico': lo que hay que hacer. modo 'trabajo': lo que se hizo y lo que queda.
function borradoEnOtro(d) {
  if (S.getDiag(d.id) && S.getAuto(d.autoId)) return false;
  snack('Este diagnóstico se eliminó en otro dispositivo');
  volver('/');
  return true;
}

function enviar(d, formato, modo = 'diagnostico') {
  document.activeElement?.blur?.();
  if (borradoEnOtro(d)) return;
  if (S.vacio(d)) return snack('Agregá al menos una falla para poder enviarlo');
  // Todo sincrónico hasta share(): Safari exige que siga "dentro" del toque.
  const datos = datosReporte(d, modo);
  const nombre = nombreArchivo(d, formato, modo);
  const files = archivos(datos, formato, nombre);
  const cliente = S.getCliente(S.getAuto(d.autoId)?.clienteId);
  compartir(files, cliente).then((r) => {
    if (!r) return;
    if (modo === 'trabajo') d.trabajoEnviado = Date.now();
    else {
      d.enviado = Date.now();
      d.enviadoPor = 'whatsapp';
      diagEditable = null;
    }
    S.save();
    // El vehículo pasa a "Esperando respuesta": se redibuja para que se vea.
    const aviso = () => {
      refrescar();
      snack(
        r === 'compartido'
          ? 'Enviado. Quedó guardado en el historial'
          : formato === 'pdf'
            ? 'PDF descargado. Adjuntalo en el chat del cliente.'
            : files.length > 1
              ? 'Imágenes descargadas. Adjuntalas en el chat del cliente.'
              : 'Imagen descargada. Adjuntala en el chat del cliente.',
      );
    };
    capa ? cerrarCapa(aviso) : aviso();
  });
}

// Vista previa: lo mismo que va a recibir el cliente, como imagen o como PDF.
let formatoPrevia = 'png';
const esCompu = matchMedia('(min-width: 1024px)');

function pintarOpciones(el, repintar) {
  fill(
    el,
    [
      ['png', 'Imagen'],
      ['pdf', 'PDF'],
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

// ---------- Vehículo: tres secciones con el menú de abajo
// Diagnóstico (fallas y presupuesto) → Reparación (marcar lo hecho) → Historial (todo lo hecho y lo que falta).

function vehiculo(id, tab, diagId) {
  const a = S.getAuto(id);
  if (!a) return null;
  const c = S.getCliente(a.clienteId);
  const pend = S.pendientesAuto(a.id);
  // Al entrar a un auto que ya existía se ve el Resumen. Un auto recién creado
  // entra directo al Diagnóstico (lo manda "Nuevo diagnóstico"); al salir y volver, Resumen.
  if (tab === 'historial') tab = 'resumen';
  if (!tab) {
    tab = 'resumen';
    rutaActual = `/auto/${a.id}/${tab}`;
    history.replaceState(history.state, '', '#' + rutaActual);
  }
  const partes =
    tab === 'diagnostico' ? seccionDiagnostico(a, diagId) : tab === 'reparacion' ? seccionReparacion(a, pend) : seccionResumen(a, pend);
  if (!partes) return null;
  menuAuto = { a, tab, pend: pend.length };
  return h(
    'div',
    { class: `screen vehiculo tab-${tab}${tab === 'resumen' ? '' : ' sin-cabecera'} ${partes.clase || ''}` },
    // Los datos del auto (patente, modelo, cliente, km y contacto) van solo en Resumen.
    tab === 'resumen' ? cabeceraVehiculo(a, c) : null,
    // En la compu las secciones van arriba; en el celular, en el menú de abajo.
    h('nav', { class: 'veh-tabs', 'aria-label': 'Secciones del vehículo' }, botonesTabs(menuAuto)),
    partes.cuerpo,
    partes.abajo ? h('div', { class: 'bottombar' }, partes.abajo) : null,
  );
}

// Arriba de todo: el encabezado grande. Al bajar se va y aparece una barra chica, sin transparencia.
function cabeceraVehiculo(a, c) {
  const nombre = S.nombreAuto(a);
  const km = S.ultimoKm(a.id);
  const wa = S.waNumber(c?.telefono);
  const botonWa = () =>
    enlace(
      `https://wa.me/${wa}`,
      {
        class: 'btn-circulo chico wa',
        'aria-label': 'Abrir chat de WhatsApp con el cliente',
        title: 'Abrir chat de WhatsApp',
      },
      icon('wa'),
    );
  const botonMail = () =>
    enlace(
      `mailto:${c.email}`,
      {
        class: 'btn-circulo chico mail',
        'aria-label': 'Escribirle un email al cliente',
        title: 'Escribir un email',
      },
      icon('mail'),
    );
  const contacto = () =>
    wa || c?.email ? h('div', { class: 'veh-contacto' }, c?.email ? botonMail() : null, wa ? botonWa() : null) : null;
  // Lo que falta, a un toque: abre la hoja con ese dato listo para escribir.
  const faltan = [
    !wa && ['wa', 'Agregar WhatsApp', 'wa'],
    !c?.email && ['mail', 'Agregar email', 'email'],
    !a.patente && ['add', 'Patente', 'patente'],
    !a.anio && ['add', 'Año', 'anio'],
  ].filter(Boolean);
  const mini = h(
    'div',
    { class: 'veh-mini' },
    iconBtn('back', 'Volver', () => volver(seccionBase)),
    h(
      'button',
      { class: 'bar-veh', type: 'button', 'aria-label': 'Datos del vehículo y del cliente', onclick: () => editarDatos(a) },
      identidad(a, c, 'xs'),
      h(
        'span',
        { class: 'bar-veh-texto' },
        h('b', null, nombre || c?.nombre || 'Vehículo'),
        h('small', null, [nombre ? c?.nombre : null, km ? `${S.fmtKm(km)} km` : null].filter(Boolean).join(' · ')),
      ),
    ),
    contacto(),
  );
  mini.inert = true;
  return [
    mini,
    h(
      'div',
      { class: 'veh-top' },
      bar(
        iconBtn('back', 'Volver', () => volver(seccionBase)),
        h('div', { class: 'bar-centro' }, identidad(a, c, 'sm')),
        iconBtn('edit', 'Datos del vehículo y del cliente', () => editarDatos(a)),
      ),
      h(
        'div',
        { class: 'veh-datos' },
      h(
        'div',
        { class: 'veh-texto' },
        a.modelo
          ? h('h1', null, nombre)
          : h('button', { class: 'h1-falta', type: 'button', onclick: () => editarDatos(a, 'modelo') }, 'Agregar marca y modelo'),
        h(
          'p',
          { class: 'veh-sub' },
          c
            ? h('button', { class: 'veh-cliente', type: 'button', onclick: () => go('/cliente/' + c.id) }, c.nombre || 'Cliente sin nombre')
            : h('button', { class: 'veh-cliente', type: 'button', onclick: () => editarDatos(a, 'cliente') }, 'Agregar cliente'),
          !a.modelo && a.anio ? h('span', null, `· ${a.anio}`) : null,
          km ? h('span', null, `· ${S.fmtKm(km)} km`) : null,
        ),
        faltan.length
          ? h(
              'div',
              { class: 'faltan' },
              faltan.map(([ic, label, foco]) =>
                h(
                  'button',
                  { class: `chip-add falta-${foco}`, type: 'button', onclick: () => editarDatos(a, foco) },
                  icon(ic),
                  label,
                ),
              ),
            )
          : null,
      ),
      contacto(),
      ),
    ),
  ];
}

function seccionDiagnostico(a, diagId) {
  const d = diagId ? S.getDiag(diagId) : S.diagsDe(a.id)[0];
  if (d && d.autoId === a.id) return editorPartes(d, a);
  if (diagId) return null;
  return {
    cuerpo: h(
      'div',
      { class: 'sec vacio-sec' },
      h('h2', null, 'Todavía no hay diagnósticos'),
      h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          onclick: () => {
            const nd = S.nuevoDiag(a.id);
            go(`/auto/${a.id}/diagnostico/${nd.id}`, { replace: true });
          },
        },
        icon('add'),
        'Crear diagnóstico',
      ),
    ),
  };
}

// "de hoy", "del 19 nov" (la última visita) o "desde el 12 mar" (una visita anterior).
function origen(diag, ultimo) {
  if (S.isoLocal(diag.fecha) === S.isoLocal(Date.now())) return 'de hoy';
  return diag === ultimo ? `del ${S.fmtFecha(diag.fecha)}` : `desde el ${S.fmtFecha(diag.fecha)}`;
}

// Lo presupuestado hace poco lleva su precio. Lo viejo, solo de qué diagnóstico viene:
// ese precio ya no vale y se vuelve a presupuestar.
const detallePendiente = (it, diag, ultimo) =>
  (S.vigente(diag)
    ? [it.precio ? S.fmtPrecio(it.precio) : null, origen(diag, ultimo)]
    : [`diagnóstico del ${S.fmtFecha(diag.fecha, true)}`]
  )
    .filter(Boolean)
    .map((t) => ` · ${t}`)
    .join('');

// Vehículo sin trabajo en curso (por ejemplo, uno que vuelve): lo que quedó pendiente,
// un diagnóstico nuevo y, abajo, todo su historial.
function seccionResumen(a, pend) {
  const ultimo = S.diagsDe(a.id).find((d) => !S.vacio(d));
  // Lo pendiente entra al diagnóstico nuevo sin precio: se vuelve a presupuestar.
  const nuevoDiag = () => {
    const actual = S.diagsDe(a.id)[0];
    const d = actual && !actual.enviado && S.isoLocal(actual.fecha) === S.isoLocal(Date.now()) ? actual : S.nuevoDiag(a.id);
    for (const { it } of pend) {
      if (d.items.some((i) => S.fold(i.texto) === S.fold(it.texto))) continue;
      d.items.push({ id: S.uid(), texto: it.texto.trim(), estado: it.estado, precio: null, resultado: null, resultadoFecha: null });
    }
    S.save();
    go(`/auto/${a.id}/diagnostico/${d.id}`, { replace: true });
  };
  return {
    cuerpo: [
      h(
        'div',
        { class: 'sec resumen' },
        pend.length
          ? [
              h('div', { class: 'sec-head' }, h('h2', null, 'Quedó pendiente'), h('small', null, String(pend.length))),
              pend.map(({ it, diag }) =>
                h(
                  'div',
                  { class: 'pend', 'data-estado': it.estado },
                  h('i', { class: 'dot' }),
                  h(
                    'div',
                    { class: 'pend-texto' },
                    h('b', null, it.texto.trim()),
                    h('small', null, h('em', null, S.ESTADO_LABEL[it.estado]), detallePendiente(it, diag, ultimo)),
                  ),
                ),
              ),
            ]
          : null,
        h('button', { class: 'btn btn-primary block', type: 'button', onclick: nuevoDiag }, icon('add'), 'Nuevo diagnóstico'),
        pend.length ? h('p', { class: 'resumen-nota' }, 'Lo pendiente entra sin precio, para presupuestarlo de nuevo.') : null,
      ),
      seccionHistorial(a).cuerpo,
    ],
  };
}

const cuandoHecho = (it) =>
  [S.isoLocal(it.resultadoFecha || 0) === S.isoLocal(Date.now()) ? 'Hoy' : S.fmtFecha(it.resultadoFecha), it.resultadoKm ? `${S.fmtKm(it.resultadoKm)} km` : null]
    .filter(Boolean)
    .join(' · ');

function seccionReparacion(a, pend) {
  const ultimo = S.diagsDe(a.id).find((d) => !S.vacio(d));
  const recientes = S.hechosRecientes(a.id);
  const falta = S.suma(pend.filter((x) => S.vigente(x.diag)).map((x) => x.it));
  const cobrado = S.suma(recientes.map((x) => x.it));
  const deshacer = (it) => {
    it.resultado = null;
    it.resultadoFecha = null;
    it.resultadoKm = null;
    S.save();
    refrescar();
  };
  const cuerpo = h(
    'div',
    { class: 'sec' },
    h('div', { class: 'sec-head' }, volverDiag(), h('div', { class: 'sec-tit' }, h('h2', null, 'Reparación'))),
    h(
      'div',
      { class: 'sec-head' },
      h('h2', { class: 'sec-sub' }, 'Para hacer'),
      pend.length ? h('small', null, [pend.length, falta ? S.fmtPrecio(falta) : null].filter(Boolean).join(' · ')) : null,
    ),
    pend.length
      ? [
          pend.map(({ it, diag }) =>
            h(
              'div',
              { class: 'pend', 'data-estado': it.estado },
              h('i', { class: 'dot' }),
              h(
                'div',
                { class: 'pend-texto' },
                h('b', null, it.texto.trim()),
                h('small', null, h('em', null, S.ESTADO_LABEL[it.estado]), detallePendiente(it, diag, ultimo)),
              ),
              h('button', { class: 'btn-hecho', type: 'button', onclick: () => marcarHecho(a, it, diag, ultimo) }, icon('check'), 'Hecho'),
            ),
          ),
        ]
      : h('p', { class: 'vacio-sec' }, recientes.length ? 'No queda nada pendiente. ¡Todo hecho!' : 'No hay arreglos pendientes.'),
    recientes.length
      ? [
          h('h2', { class: 'sec-sub' }, 'Hecho'),
          recientes.map(({ it }) =>
            h(
              'div',
              { class: 'hecho-card' },
              h('span', { class: 'tilde', 'aria-hidden': 'true' }, icon('check')),
              h(
                'div',
                { class: 'pend-texto' },
                h('b', null, it.texto.trim()),
                h('small', null, [cuandoHecho(it), it.precio ? S.fmtPrecio(it.precio) : null].filter(Boolean).join(' · ')),
              ),
              h('button', { class: 'btn-text', type: 'button', onclick: () => deshacer(it) }, 'Deshacer'),
            ),
          ),
        ]
      : null,
  );
  const abajo =
    recientes.length || falta
      ? h(
          'div',
          { class: 'envio' },
          cobrado || falta
            ? h(
                'div',
                { class: 'envio-total' },
                recientes.length ? h('span', { class: 'hecho' }, 'Hecho: ', h('b', null, S.fmtPrecio(cobrado))) : h('span'),
                falta ? h('span', { class: 'queda' }, 'Falta: ', h('b', null, S.fmtPrecio(falta))) : null,
              )
            : null,
          recientes.length
            ? h(
                'div',
                { class: 'envio-botones' },
                h('button', { class: 'btn btn-wa', type: 'button', onclick: () => enviarResumen(a) }, icon('wa'), 'Enviar resumen de lo arreglado'),
              )
            : null,
        )
      : null;
  return { cuerpo, abajo };
}

// Al terminar un arreglo: la fecha, el kilometraje y lo que se cobró.
function marcarHecho(a, it, diag, ultimo) {
  const hoy = Date.now();
  let fecha = hoy;
  const otraFecha = h('input', {
    class: 'input',
    type: 'date',
    max: S.isoLocal(hoy),
    hidden: true,
    'aria-label': 'Fecha del arreglo',
    onchange: (e) => {
      const [y, m, dd] = e.target.value.split('-').map(Number);
      if (y) fecha = new Date(y, m - 1, dd, 12).getTime();
    },
  });
  const opciones = h('div', { class: 'chips-fecha', role: 'radiogroup', 'aria-label': 'Fecha del arreglo' });
  const pintarFechas = (elegida) =>
    fill(
      opciones,
      [
        ['hoy', `Hoy, ${S.fmtFecha(hoy)}`, hoy],
        ['ayer', 'Ayer', hoy - 864e5],
        ['otra', 'Otra fecha', null],
      ].map(([k, label, ts]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(elegida === k),
            onclick: () => {
              otraFecha.hidden = k !== 'otra';
              if (ts) fecha = ts;
              else otraFecha.focus();
              pintarFechas(k);
            },
          },
          label,
        ),
      ),
    );
  pintarFechas('hoy');
  const km = input({ inputmode: 'numeric', value: S.fmtKm(S.ultimoKm(a.id)), placeholder: '0', 'aria-label': 'Kilometraje' });
  km.addEventListener('input', () => {
    const n = parseInt(km.value.replace(/\D/g, ''), 10);
    km.value = Number.isFinite(n) && n > 0 ? S.fmtKm(n) : '';
  });
  const precio = input({
    inputmode: 'numeric',
    value: it.precio ? Number(it.precio).toLocaleString('es-AR') : '',
    placeholder: 'Opcional',
    'aria-label': 'Precio cobrado',
  });
  precio.addEventListener('input', () => {
    const n = parseInt(precio.value.replace(/\D/g, ''), 10);
    precio.value = Number.isFinite(n) && n > 0 ? n.toLocaleString('es-AR') : '';
  });
  hoja(
    'Marcar como hecho',
    [
      h(
        'div',
        { class: 'pend', 'data-estado': it.estado },
        h('i', { class: 'dot' }),
        h('div', { class: 'pend-texto' }, h('b', null, it.texto.trim()), h('small', null, h('em', null, S.ESTADO_LABEL[it.estado]), ` · ${origen(diag, ultimo)}`)),
      ),
      h('div', { class: 'field' }, h('span', null, 'Fecha del arreglo'), opciones, otraFecha),
      h('div', { class: 'fields-row' }, field('Kilometraje', km), field('Precio cobrado ($)', precio)),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, icon('check'), 'Guardar como hecho'),
      h('button', { class: 'btn btn-ghost block', type: 'button', onclick: () => cerrarCapa() }, 'Cancelar'),
    ],
    {
      onSubmit: () => {
        const nKm = parseInt(km.value.replace(/\D/g, ''), 10);
        const nPrecio = parseInt(precio.value.replace(/\D/g, ''), 10);
        it.resultado = 'hecho';
        it.resultadoFecha = fecha;
        it.resultadoKm = Number.isFinite(nKm) && nKm > 0 ? nKm : null;
        if (Number.isFinite(nPrecio) && nPrecio > 0) it.precio = nPrecio;
        S.save();
        cerrarCapa(() => {
          refrescar();
          snack(`Hecho: ${it.texto.trim()}`, 'Deshacer', () => {
            it.resultado = null;
            it.resultadoFecha = null;
            it.resultadoKm = null;
            S.save();
            refrescar();
          });
        });
      },
    },
  );
}

function seccionHistorial(a) {
  const diags = S.diagsDe(a.id).filter((d) => !S.vacio(d));
  const hechos = S.hechosAuto(a.id);
  const anioAprox = !a.anio && a.patente ? S.anioPorPatente(a.patente) : null;

  // Línea de tiempo: cada día con su kilometraje, lo arreglado y los diagnósticos.
  const dias = new Map();
  const dia = (ts) => {
    const k = S.isoLocal(ts);
    if (!dias.has(k)) dias.set(k, { ts, km: 0, hechos: [], diags: [] });
    return dias.get(k);
  };
  for (const x of hechos) {
    const g = dia(x.it.resultadoFecha || x.diag.fecha);
    g.hechos.push(x.it);
    g.km = Math.max(g.km, x.it.resultadoKm || 0);
  }
  for (const d of diags) {
    const g = dia(d.fecha);
    g.diags.push(d);
    g.km = Math.max(g.km, d.km || 0);
  }
  const grupos = [...dias.values()].sort((x, y) => y.ts - x.ts);
  const titulo = (ts) => {
    const k = S.isoLocal(ts);
    if (k === S.isoLocal(Date.now())) return `Hoy, ${S.fmtFecha(ts, true)}`;
    if (k === S.isoLocal(Date.now() - 864e5)) return `Ayer, ${S.fmtFecha(ts, true)}`;
    return S.fmtFecha(ts, true);
  };
  const abrirDiag = (d) => go(`/auto/${a.id}/diagnostico/${d.id}`, { replace: true });

  return {
    cuerpo: h(
      'div',
      { class: 'sec historial' },
      h(
        'div',
        { class: 'sec-head' },
        h('h2', null, 'Historial clínico'),
        grupos.length
          ? h(
              'small',
              null,
              [
                diags.length === 1 ? '1 diagnóstico' : `${diags.length} diagnósticos`,
                hechos.length === 1 ? '1 arreglo' : `${hechos.length} arreglos`,
              ].join(' · '),
            )
          : null,
      ),
      grupos.length
        ? h(
            'div',
            { class: 'linea-tiempo' },
            grupos.map((g) =>
              h(
                'div',
                { class: 'dia' },
                h('span', { class: 'dia-marca', 'aria-hidden': 'true' }),
                h(
                  'div',
                  { class: 'dia-cuerpo' },
                  h('div', { class: 'dia-cab' }, h('b', null, titulo(g.ts)), g.km ? h('span', null, `${S.fmtKm(g.km)} km`) : null),
                  g.hechos.map((it) =>
                    h(
                      'div',
                      { class: 'evento' },
                      h('span', { class: 'tilde', 'aria-hidden': 'true' }, icon('check')),
                      h('span', { class: 'evento-texto' }, h('b', null, it.texto.trim()), h('small', null, 'Arreglo hecho')),
                      it.precio ? h('span', { class: 'evento-der' }, S.fmtPrecio(it.precio)) : null,
                    ),
                  ),
                  g.diags.map((d) => {
                    const n = d.items.filter((i) => i.texto.trim()).length;
                    const total = S.suma(d.items.filter((i) => i.texto.trim()));
                    return h(
                      'button',
                      { class: 'evento', type: 'button', onclick: () => abrirDiag(d) },
                      h('span', { class: 'ic-diag', 'aria-hidden': 'true' }, icon('clipboard')),
                      h(
                        'span',
                        { class: 'evento-texto' },
                        h('b', null, ['Diagnóstico', n === 1 ? '1 falla' : `${n} fallas`, total ? S.fmtPrecio(total) : null].filter(Boolean).join(' · ')),
                        h('small', null, d.enviado ? (d.enviadoPor === 'email' ? 'Enviado por email' : 'Enviado por WhatsApp') : 'Sin enviar'),
                      ),
                      h('span', { class: 'evento-der link' }, 'Abrir'),
                    );
                  }),
                ),
              ),
            ),
          )
        : h('p', { class: 'vacio-sec' }, 'Todavía no hay diagnósticos ni arreglos.'),
      anioAprox
        ? h(
            'p',
            { class: 'hero-anio' },
            `Año aproximado: ${anioAprox}, según la patente`,
            h(
              'button',
              {
                class: 'btn-text',
                type: 'button',
                onclick: () => {
                  a.anio = String(anioAprox);
                  S.save();
                  refrescar();
                  snack(`Año ${anioAprox} guardado`);
                },
              },
              'Confirmar año',
            ),
          )
        : null,
    ),
  };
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

function enviarResumen(a, formato = 'png') {
  document.activeElement?.blur?.();
  const datos = datosResumen(a);
  if (!datos) return snack('Marcá al menos un arreglo como hecho');
  const nombre = `Trabajo-realizado-${a.patente || 'vehiculo'}-${S.isoLocal(Date.now())}.${formato}`;
  compartir(archivos(datos, formato, nombre), S.getCliente(a.clienteId)).then((r) => {
    if (!r) return;
    snack(r === 'compartido' ? 'Resumen enviado' : 'Imagen descargada. Adjuntala en el chat del cliente.');
  });
}

// En el campo Año se sugiere el que corresponde a la patente (se ve como ejemplo, no se guarda solo).
function sugerirAnio(pat, an) {
  const poner = () => {
    const x = S.anioPorPatente(pat.value);
    an.placeholder = x ? `≈ ${x}` : '';
    an.title = x ? `Según la patente, aproximadamente ${x}` : '';
  };
  pat.addEventListener('input', poner);
  poner();
}

// Vehículo y cliente en una sola hoja. Todo es opcional: se completa cuando se tiene.
function editarDatos(a, foco = null) {
  refrescarListas();
  const c = S.getCliente(a.clienteId);
  const pat = input({ value: S.fmtPatente(a.patente), autocapitalize: 'characters', maxlength: '10', placeholder: 'Ej: AB 123 CD' });
  const mod = input({ value: a.modelo, autocapitalize: 'words', placeholder: 'Ej: Fiat Cronos' });
  const an = input({ value: a.anio, inputmode: 'numeric', maxlength: '4' });
  const nom = input({ value: c?.nombre, autocapitalize: 'words', placeholder: 'Ej: Martín Gómez', list: c ? null : 'dl-clientes' });
  const tel = input({ value: c?.telefono, type: 'tel', inputmode: 'tel', placeholder: 'Ej: 11 2345 6789' });
  const em = input({ value: c?.email, type: 'email', inputmode: 'email', autocomplete: 'off', autocapitalize: 'off', placeholder: 'Ej: martin@gmail.com' });
  sugerirAnio(pat, an);
  if (!c) completarTelefono(nom, tel);
  const campos = { patente: pat, modelo: mod, anio: an, cliente: nom, wa: tel, email: em };
  hoja(
    'Datos del vehículo',
    [
      h(
        'div',
        { class: 'fields' },
        field('Patente', pat),
        h('div', { class: 'fields-row' }, field('Marca y modelo', mod), field('Año', an, 'w-anio')),
      ),
      h('h3', { class: 'datos-sub' }, 'Cliente'),
      h('div', { class: 'fields' }, field('Nombre y apellido', nom), field('Número de WhatsApp', tel), field('Email', em)),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar cambios'),
      h(
        'button',
        { class: 'btn-text danger', type: 'button', onclick: () => cerrarCapa(() => borrarAutoUI(a)) },
        'Eliminar vehículo',
      ),
    ],
    {
      onSubmit: () => {
        const p = S.normPatente(pat.value);
        if (p && S.db.autos.some((x) => x.patente === p && x.id !== a.id)) {
          sacudir(pat);
          return snack('Ya hay un vehículo con esa patente');
        }
        a.patente = p;
        a.modelo = mod.value.trim();
        a.anio = an.value.trim();
        const nombre = nom.value.trim();
        const telefono = tel.value.trim();
        const email = em.value.trim().toLowerCase();
        if (email && !emailValido(email)) {
          sacudir(em);
          return snack('Revisá el email');
        }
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

// ---------- Ficha del cliente

function fichaCliente(id) {
  const c = S.getCliente(id);
  if (!c) return null;
  const autos = S.autosDe(c.id)
    .map((a) => ({ a, t: S.ultimaActividad(a) }))
    .sort((x, y) => y.t - x.t);
  const wa = S.waNumber(c.telefono);
  const tel = (c.telefono || '').replace(/[^\d+]/g, '');
  return h(
    'div',
    { class: 'screen ficha-cliente' },
    bar(backBtn('/'), barTitulo('Ficha del cliente'), iconBtn('edit', 'Editar cliente', () => editarCliente(c))),
    h(
      'section',
      { class: 'hero' },
      avatar(c, 'lg'),
      h('h1', null, c.nombre || 'Cliente sin nombre'),
      c.telefono ? h('p', null, c.telefono) : null,
      c.email ? h('p', null, c.email) : null,
      tel || c.email
        ? h(
            'div',
            { class: 'acciones' },
            wa
              ? enlace(`https://wa.me/${wa}`, { class: 'btn btn-wa' }, icon('wa'), 'Abrir WhatsApp')
              : null,
            tel ? enlace(`tel:${tel}`, { class: 'btn btn-gris' }, icon('phone'), 'Llamar al cliente') : null,
            c.email ? enlace(`mailto:${c.email}`, { class: 'btn btn-gris' }, icon('mail'), 'Email') : null,
          )
        : null,
    ),
    titulo('Vehículos del cliente'),
    h(
      'div',
      { class: 'autos' },
      autos.map(({ a, t }) => filaAuto(a, null, S.hace(t))),
      h(
        'button',
        { class: 'auto nueva', type: 'button', onclick: () => agregarAuto(c) },
        h('span', { class: 'auto-id' }, h('span', { class: 'avatar mas' }, icon('add'))),
        h('span', { class: 'auto-titulo' }, 'Agregar vehículo'),
      ),
    ),
  );
}

function agregarAuto(c) {
  const pat = input({ autocapitalize: 'characters', maxlength: '10', placeholder: 'Ej: AB 123 CD' });
  const mod = input({ autocapitalize: 'words', placeholder: 'Ej: Fiat Cronos' });
  const an = input({ inputmode: 'numeric', maxlength: '4' });
  sugerirAnio(pat, an);
  hoja(
    'Agregar vehículo',
    [
      h(
        'div',
        { class: 'fields' },
        field('Patente', pat),
        h('div', { class: 'fields-row' }, field('Marca y modelo', mod), field('Año', an, 'w-anio')),
      ),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar vehículo'),
    ],
    {
      foco: true,
      onSubmit: () => {
        const p = S.normPatente(pat.value);
        if (!p && !mod.value.trim()) return sacudir(pat);
        const existente = S.autoPorPatente(p);
        if (existente) existente.clienteId = c.id;
        else S.crearAuto({ patente: p, modelo: mod.value, anio: an.value, clienteId: c.id });
        S.save();
        cerrarCapa(refrescar);
      },
    },
  );
}

function editarCliente(c) {
  const nom = input({ value: c.nombre, autocapitalize: 'words' });
  const tel = input({ value: c.telefono, type: 'tel', inputmode: 'tel', placeholder: 'Ej: 11 2345 6789' });
  const em = input({ value: c.email, type: 'email', inputmode: 'email', autocomplete: 'off', autocapitalize: 'off', placeholder: 'Ej: martin@gmail.com' });
  hoja(
    'Editar cliente',
    [
      h('div', { class: 'fields' }, field('Nombre y apellido', nom), field('Número de WhatsApp', tel), field('Email', em)),
      h('button', { class: 'btn btn-primary block', type: 'submit' }, 'Guardar cambios'),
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
        snack('Logo guardado. Ya aparece en los presupuestos.');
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
  return [titulo('Equipo'), caja];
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
    texto: 'Deja de ver los autos del taller. El QR cambia para que no pueda volver a entrar; los demás siguen conectados.',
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

function ajustes() {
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

  return h(
    'div',
    { class: 'screen angosta taller' },
    // En el celular se entra desde Hoy (arriba a la derecha) y se vuelve con la flecha.
    h('header', { class: 'bar solo-celu' }, backBtn('/')),
    h('div', { class: 'tab-titulo' }, h('h1', null, 'Taller')),
    seccionEquipo(),
    titulo('Datos del taller'),
    h(
      'div',
      { class: 'pad logo-bloque' },
      h(
        'button',
        { class: `logo-zona${t.logo ? ' con-logo' : ''}`, type: 'button', onclick: () => elegirLogo(refrescar) },
        t.logo ? h('img', { src: t.logo, alt: 'Logo del taller' }) : [icon('image'), h('span', null, 'Subir el logo del taller')],
      ),
      h(
        'div',
        { class: 'logo-pie' },
        h('span'),
        t.logo
          ? h(
              'span',
              { class: 'logo-botones' },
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
    ),
    h('div', { class: 'fields pad' }, field('Nombre del taller', nombre), field('WhatsApp del taller', tel), field('Dirección', dir)),
    filaAvisos(),
    titulo('Cuenta'),
    h(
      'div',
      { class: 'card' },
      S.sync.email
        ? h(
            'div',
            { class: 'row' },
            h('span', { class: 'avatar mas' }, icon('check')),
            h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, S.sync.email), h('span', { class: 'row-sub' }, 'Email de la cuenta')),
          )
        : h(
            'button',
            { class: 'row', type: 'button', onclick: ingresarConEmailHoja },
            h('span', { class: 'avatar mas' }, icon('add')),
            h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'Ingresar con email')),
            h('span', { class: 'go' }, icon('chevron')),
          ),
    ),
    estadoNube('solo-celu nube-ajustes'),
  );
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
