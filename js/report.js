// Arma lo que recibe el cliente: la imagen para WhatsApp y el remito en PDF (A4).
// Lo principal son las fallas y la plata. El taller se ve por su logo y su contacto.
import { fmtPatente, esPatenteVieja, fmtKm, fmtFechaLarga, nombreAuto, fmtPrecio, suma, conPrecio } from './store.js';

const C = {
  fondo: '#121212',
  tarjeta: '#1C1C1C',
  cabecera: '#202020',
  linea: '#2A2A2A',
  texto: '#F4F4EF',
  gris: '#A3A39C',
  suave: '#8C8C86',
  mosaico: '#F4F4EF',
  acento: '#E9F516',
  oscuro: '#121212',
  wa: '#25D366',
  azul: '#0C1F99',
};

// Semáforo sobre fondo oscuro (los mismos colores que la app).
const PRIO = {
  urgente: { label: 'Urgente', dot: '#FF5C50', bg: 'rgba(255,92,80,0.16)', text: '#FF8A80' },
  pronto: { label: 'Pendiente', dot: '#FFA43B', bg: 'rgba(255,164,59,0.16)', text: '#FFB862' },
  bien: { label: 'Buen estado', dot: '#43D17F', bg: 'rgba(67,209,127,0.16)', text: '#6FDC9C' },
};

const ORDEN = { urgente: 0, pronto: 1, bien: 2 };
const porPrioridad = (items) => [...items].sort((x, y) => ORDEN[x.estado] - ORDEN[y.estado]);
const fechaCorta = (ts) =>
  new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' }).format(new Date(ts)).replace(/\./g, '');
const ultimoHecho = (diag) => Math.max(0, ...diag.items.map((i) => i.resultadoFecha || 0)) || Date.now();

const SANS = '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const f = (w, s) => `${w} ${s}px ${SANS}`;
const fc = (w, s) => `${w} ${s}px "Saira Condensed", "Arial Narrow", sans-serif`;
const fx = (w, s) => `${w} ${s}px "Saira Extra Condensed", "Arial Narrow", sans-serif`;

// Se cargan al abrir la app, así la imagen sale con la letra correcta.
export const FUENTES = [f(400, 20), f(500, 20), f(600, 20), f(700, 20), f(800, 20), fc(600, 20), fc(700, 20), fx(600, 20), fx(700, 20)];

// ---------- Piezas de dibujo

function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (let w of para.split(/\s+/).filter(Boolean)) {
      // Una palabra más larga que el renglón se corta, así no se sale ni pisa el precio.
      while (w.length > 1 && ctx.measureText(w).width > maxW) {
        let n = w.length - 1;
        while (n > 1 && ctx.measureText(w.slice(0, n)).width > maxW) n--;
        if (line) out.push(line);
        line = '';
        out.push(w.slice(0, n));
        w = w.slice(n);
      }
      const t = line ? `${line} ${w}` : w;
      if (!line || ctx.measureText(t).width <= maxW) line = t;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

function espaciado(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

function texto(ctx, t, x, y, fuente, color, alinear = 'left', ls = 0, base = 'top') {
  ctx.font = fuente;
  espaciado(ctx, ls);
  ctx.fillStyle = color;
  ctx.textAlign = alinear;
  ctx.textBaseline = base;
  // Con espaciado, la última letra deja un hueco: se corrige al centrar o alinear a la derecha.
  const corr = alinear === 'center' ? ls / 2 : alinear === 'right' ? ls : 0;
  ctx.fillText(t, x + corr, y);
  espaciado(ctx, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

function ancho(ctx, t, fuente, ls = 0) {
  ctx.font = fuente;
  espaciado(ctx, ls);
  const w = ctx.measureText(t).width;
  espaciado(ctx, 0);
  return w;
}

function punto(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function tilde(ctx, x, y, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.5);
  ctx.lineTo(x + s * 0.35, y + s * 0.85);
  ctx.lineTo(x + s, y + s * 0.1);
  ctx.stroke();
  ctx.restore();
}

const WA =
  'M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.28-.2-.57-.35m-5.42 7.4h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.17-3.48-8.41z';
let waPath = null;
function glifoWA(ctx, x, y, s) {
  waPath ||= new Path2D(WA);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 24, s / 24);
  ctx.fillStyle = C.wa;
  ctx.fill(waPath);
  ctx.restore();
}

// Píldora del semáforo: fondo suave, punto y nombre. Devuelve el ancho.
function pildora(ctx, x, y, p, label, fs, ls = 0) {
  const alto = fs * 2.25;
  const d = fs * 0.62;
  const padX = fs * 1.1;
  const gap = fs * 0.6;
  const tw = ancho(ctx, label, f(800, fs), ls) - ls;
  const w = padX + d + gap + tw + padX;
  rr(ctx, x, y, w, alto, alto / 2);
  ctx.fillStyle = p.bg;
  ctx.fill();
  punto(ctx, x + padX + d / 2, y + alto / 2, d / 2, p.dot);
  texto(ctx, label, x + padX + d + gap, y + alto / 2 + fs * 0.04, f(800, fs), p.text, 'left', ls, 'middle');
  return w;
}

// ---------- Patente argentina (mismo dibujo que en la app)

const ESTRELLAS = [
  'M19 1.3 19.62 2.88 21.2 3.5 19.62 4.12 19 5.7 18.38 4.12 16.8 3.5 18.38 2.88Z',
  'M24.5 5.2 25 6.5 26.3 7 25 7.5 24.5 8.8 24 7.5 22.7 7 24 6.5Z',
  'M20.5 10 21.06 11.44 22.5 12 21.06 12.56 20.5 14 19.94 12.56 18.5 12 19.94 11.44Z',
  'M15 6.9 15.45 8.05 16.6 8.5 15.45 8.95 15 10.1 14.55 8.95 13.4 8.5 14.55 8.05Z',
];

// Mercosur 400×130 mm; la anterior 294×129 mm.
const medidaPatente = (patente, alto) => alto * (esPatenteVieja(patente) ? 20 / 8.6 : 20 / 6.5);

function letrasPatente(ctx, txt, cx, cy, fuente, ls, color) {
  ctx.font = fuente;
  espaciado(ctx, ls);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(txt);
  ctx.fillStyle = color;
  // Centrado por la tinta de las letras, no por la caja de la fuente.
  const base = cy + ((m.actualBoundingBoxAscent || 0) - (m.actualBoundingBoxDescent || 0)) / 2;
  ctx.fillText(txt, cx + ls / 2, base);
  espaciado(ctx, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  return base;
}

function dibujarPatente(ctx, patente, x, y, alto) {
  const w = medidaPatente(patente, alto);
  const e = w / 20;
  const txt = fmtPatente(patente);
  ctx.save();
  if (esPatenteVieja(patente)) {
    const b = 0.08 * e;
    rr(ctx, x, y, w, alto, 0.6 * e);
    ctx.fillStyle = '#BDBDB8';
    ctx.fill();
    rr(ctx, x + b, y + b, w - 2 * b, alto - 2 * b, 0.55 * e);
    ctx.fillStyle = '#EFEFEC';
    ctx.fill();
    const ix = x + b;
    const iy = y + b;
    const iw = w - 2 * b;
    const ih = alto - 2 * b;
    // Escudo
    ctx.save();
    ctx.translate(ix + 0.6 * e, iy + 0.22 * e);
    ctx.scale((0.95 * e) / 20, (1.25 * e) / 26);
    ctx.beginPath();
    ctx.ellipse(10, 15, 7, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#1F5FA0';
    ctx.stroke();
    ctx.fillStyle = '#74ACDF';
    ctx.fill(new Path2D('M3 15A7 9 0 0 1 17 15Z'));
    ctx.fillStyle = '#C8102E';
    ctx.fill(new Path2D('M7 6.5Q10 2.5 13 6.5Z'));
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#3E8E41';
    ctx.stroke(new Path2D('M2.5 16Q2 22 9 24.5M17.5 16Q18 22 11 24.5'));
    ctx.restore();
    // Ranuras
    ctx.fillStyle = '#D3D3CE';
    for (const [rx, ry] of [
      [ix + 5.2 * e, iy + 0.42 * e],
      [ix + iw - 5.2 * e - 1.15 * e, iy + 0.42 * e],
      [ix + 5.2 * e, iy + ih - 0.22 * e - 0.36 * e],
      [ix + iw - 5.2 * e - 1.15 * e, iy + ih - 0.22 * e - 0.36 * e],
    ]) {
      rr(ctx, rx, ry, 1.15 * e, 0.36 * e, 0.18 * e);
      ctx.fill();
    }
    texto(ctx, 'ARGENTINA', ix + iw / 2, iy + 0.98 * e, fc(700, 1.22 * e), '#3E9FDB', 'center', 0.05 * e, 'middle');
    // Panel negro con las letras en relieve
    const px = ix + 0.28 * e;
    const py = iy + 1.72 * e;
    const pw = iw - 0.56 * e;
    const ph = ih - 1.72 * e - 0.85 * e;
    rr(ctx, px, py, pw, ph, 0.45 * e);
    ctx.fillStyle = '#0B0B0B';
    ctx.fill();
    const fs = 6.1 * e;
    const cx = px + pw / 2;
    const cy = py + ph / 2;
    letrasPatente(ctx, txt, cx + 0.018 * fs, cy + 0.022 * fs, fx(600, fs), 0.05 * fs, 'rgba(0,0,0,0.95)');
    letrasPatente(ctx, txt, cx - 0.012 * fs, cy - 0.012 * fs, fx(600, fs), 0.05 * fs, 'rgba(255,255,255,0.85)');
    letrasPatente(ctx, txt, cx, cy, fx(600, fs), 0.05 * fs, '#ECECE8');
  } else {
    const b = 0.18 * e;
    rr(ctx, x, y, w, alto, 0.42 * e);
    ctx.fillStyle = '#0B0B0B';
    ctx.fill();
    const ix = x + b;
    const iy = y + b;
    const iw = w - 2 * b;
    const ih = alto - 2 * b;
    rr(ctx, ix, iy, iw, ih, 0.26 * e);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = C.azul;
    ctx.fillRect(ix, iy, iw, 1.5 * e);
    // Logo del Mercosur
    ctx.save();
    ctx.translate(ix + 0.5 * e, iy + 0.1 * e);
    ctx.scale(0.05 * e, 0.05 * e);
    ctx.fillStyle = '#FFFFFF';
    for (const s of ESTRELLAS) ctx.fill(new Path2D(s));
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#3FAF6A';
    ctx.stroke(new Path2D('M5 18.5Q20 13 35 17'));
    ctx.font = fc(600, 6.2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('MERCOSUR', 20, 25);
    ctx.restore();
    // Ranuras y país
    ctx.fillStyle = '#FFFFFF';
    rr(ctx, ix + 5.5 * e, iy + 0.14 * e, 1.25 * e, 0.34 * e, 0.17 * e);
    ctx.fill();
    rr(ctx, ix + iw - 5.5 * e - 1.25 * e, iy + 0.14 * e, 1.25 * e, 0.34 * e, 0.17 * e);
    ctx.fill();
    texto(ctx, 'REPÚBLICA ARGENTINA', ix + iw / 2, iy + 0.94 * e, fc(700, 0.92 * e), '#FFFFFF', 'center', 0.02 * e, 'middle');
    // Bandera
    const bx = ix + iw - 0.5 * e - 1.25 * e;
    const by = iy + 0.18 * e;
    rr(ctx, bx, by, 1.25 * e, 1.08 * e, 0.18 * e);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#74ACDF';
    ctx.fillRect(bx, by, 1.25 * e, 1.08 * e);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx, by + 0.36 * e, 1.25 * e, 0.36 * e);
    ctx.restore();
    punto(ctx, bx + 0.625 * e, by + 0.54 * e, 0.11 * e, '#F6B40E');
    const fs = 5.1 * e;
    letrasPatente(ctx, txt, ix + iw / 2, iy + 1.5 * e + (ih - 1.5 * e) / 2, fx(700, fs), 0.06 * fs, '#0B0B0B');
    ctx.restore();
  }
  ctx.restore();
  return w;
}

// ---------- Bloques del PDF

// Arriba: el logo del taller y su contacto.
// Debajo, grande, qué es el documento y la fecha; al lado, el vehículo en chico.
function encabezado(ctx, { x, y, ancho: an, k, angosto, taller, logo, titulo, fecha, auto, cliente, diag }) {
  // El logo va sin recuadro, como en la imagen; solo un logo oscuro lleva recuadro claro.
  const listo = prepararLogo(logo);
  const tel = (taller?.telefono || '').trim();
  const dir = (taller?.direccion || '').trim();
  let altoFila = 0;
  let anchoLogo = 0;
  if (listo) {
    const km = Math.min((150 * k) / listo.w, (34 * k) / listo.h);
    const m = { w: listo.w * km, h: listo.h * km };
    const pad = listo.recuadro ? 8 * k : 0;
    anchoLogo = m.w + 2 * pad;
    if (listo.recuadro) {
      rr(ctx, x, y, anchoLogo, m.h + 2 * pad, 10 * k);
      ctx.fillStyle = C.mosaico;
      ctx.fill();
    }
    ctx.drawImage(listo.img, x + pad, y + pad, m.w, m.h);
    altoFila = m.h + 2 * pad;
  }
  if (tel || dir) {
    const fs = 9.5 * k;
    const lh = 13.5 * k;
    const g = fs * 1.3;
    const max = an - anchoLogo - 24 * k;
    ctx.font = f(500, fs);
    const lineas = [];
    if (tel) lineas.push([tel, true]);
    if (dir) for (const l of wrap(ctx, dir, max).slice(0, 2)) lineas.push([l, false]);
    const top = y + Math.max(0, (altoFila - lineas.length * lh) / 2);
    const der = x + an;
    lineas.forEach(([t, wa], i) => {
      const cy = top + i * lh + lh / 2;
      texto(ctx, t, der, cy, f(500, fs), C.gris, 'right', 0, 'middle');
      if (wa) glifoWA(ctx, der - ancho(ctx, t, f(500, fs)) - g - 5 * k, cy - g / 2, g);
    });
    altoFila = Math.max(altoFila, lineas.length * lh);
  }
  if (altoFila) y += altoFila + 26 * k;

  const tarjeta = tarjetaVehiculo(ctx, { ancho: angosto ? an : Math.min(260 * k, an * 0.48), k, auto, cliente, diag });
  const fsT = 30 * k;
  const maxTitulo = angosto || !tarjeta ? an : an - tarjeta.ancho - 20 * k;
  ctx.font = f(800, fsT);
  const lineas = wrap(ctx, titulo, maxTitulo);
  const altoTitulo = lineas.length * fsT * 1.08 + 8 * k + 11 * k * 1.3;
  const pintarTitulo = (ty) => {
    for (const l of lineas) {
      texto(ctx, l, x, ty, f(800, fsT), C.texto);
      ty += fsT * 1.08;
    }
    texto(ctx, fecha, x, ty + 8 * k, f(500, 11 * k), C.gris);
  };
  if (!tarjeta) {
    pintarTitulo(y);
    return y + altoTitulo + 26 * k;
  }
  if (angosto) {
    pintarTitulo(y);
    y += altoTitulo + 18 * k;
    tarjeta.dibujar(x, y);
    return y + tarjeta.alto + 30 * k;
  }
  const alto = Math.max(altoTitulo, tarjeta.alto);
  pintarTitulo(y + (alto - altoTitulo) / 2);
  tarjeta.dibujar(x + an - tarjeta.ancho, y + (alto - tarjeta.alto) / 2);
  return y + alto + 26 * k;
}

// El vehículo, en una tarjeta chica: patente, modelo, kilometraje y cliente.
function tarjetaVehiculo(ctx, { ancho: an, k, auto, cliente, diag }) {
  const conPatente = !!auto?.patente;
  const modelo = nombreAuto(auto || {});
  const km = diag.km ? `${fmtKm(diag.km)} km` : '';
  const nombreCli = (cliente?.nombre || '').trim();
  if (!conPatente && !modelo && !km && !nombreCli) return null;
  const pad = 12 * k;
  const altoPat = 24 * k;
  const wPat = conPatente ? medidaPatente(auto.patente, altoPat) : 0;
  const tx = pad + (conPatente ? wPat + 12 * k : 0);
  const tw = an - tx - pad;
  ctx.font = f(700, 11.5 * k);
  const l1 = modelo || nombreCli ? wrap(ctx, modelo || nombreCli, tw).slice(0, 2) : [];
  const sub = [km, modelo ? nombreCli : ''].filter(Boolean).join(' · ');
  ctx.font = f(500, 9.5 * k);
  const l2 = sub ? wrap(ctx, sub, tw).slice(0, 2) : [];
  const lh1 = 14.5 * k;
  const lh2 = 12.5 * k;
  const textH = l1.length * lh1 + l2.length * lh2 + (l1.length && l2.length ? 2 * k : 0);
  const alto = Math.max(conPatente ? altoPat : 0, textH) + 2 * pad;
  return {
    ancho: an,
    alto,
    dibujar(x, y) {
      rr(ctx, x, y, an, alto, 12 * k);
      ctx.fillStyle = C.tarjeta;
      ctx.fill();
      if (conPatente) dibujarPatente(ctx, auto.patente, x + pad, y + (alto - altoPat) / 2, altoPat);
      let ty = y + (alto - textH) / 2;
      for (const l of l1) {
        texto(ctx, l, x + tx, ty, f(700, 11.5 * k), C.texto);
        ty += lh1;
      }
      if (l1.length && l2.length) ty += 2 * k;
      for (const l of l2) {
        texto(ctx, l, x + tx, ty, f(500, 9.5 * k), C.gris);
        ty += lh2;
      }
    },
  };
}

// Qué suma cada parte. Diagnóstico: urgente y pronto. Trabajo: lo hecho, lo que queda y lo que no se hizo.
function cuentas(trabajo, vivos, aResolver, manoObra = 0) {
  if (trabajo) {
    const hechos = aResolver.filter((i) => i.resultado === 'hecho');
    const queda = suma(aResolver.filter((i) => i.resultado !== 'hecho'));
    const renglones = [[hechos.length === 1 ? '1 arreglo hecho' : `${hechos.length} arreglos hechos`, suma(hechos), PRIO.bien.dot]];
    if (queda) renglones.push(['Queda pendiente', queda, PRIO.pronto.dot]);
    return { renglones, etiqueta: 'TOTAL A PAGAR', total: suma(hechos) };
  }
  // La mano de obra va en un renglón aparte: así se ve cuánto es de las fallas y cuánto de la mano de obra.
  if (manoObra) {
    const renglones = [['Fallas', suma(vivos), PRIO.pronto.dot], ['Mano de obra', manoObra, PRIO.bien.dot]].filter(([, v]) => v);
    return { renglones, etiqueta: 'TOTAL', total: suma(vivos) + manoObra };
  }
  const partes = ['urgente', 'pronto']
    .map((k) => [PRIO[k].label, suma(vivos.filter((i) => i.estado === k)), PRIO[k].dot])
    .filter(([, v]) => v);
  return { renglones: partes.length > 1 ? partes : [], etiqueta: 'TOTAL', total: suma(vivos) };
}

// Subtotales y el TOTAL, grande y en amarillo.
function bloqueTotales(ctx, { ancho: an, k, renglones, etiqueta, total }) {
  const alto = renglones.length * 20 * k + (renglones.length ? 6 * k : 0) + 54 * k;
  return {
    alto,
    dibujar(x, y) {
      let ty = y;
      for (const [lbl, valor, color] of renglones) {
        const cy = ty + 10 * k;
        punto(ctx, x + 14 * k + 3.5 * k, cy, 3.5 * k, color);
        texto(ctx, lbl, x + 14 * k + 13 * k, cy, f(500, 11 * k), C.gris, 'left', 0, 'middle');
        texto(ctx, fmtPrecio(valor), x + an - 14 * k, cy, f(600, 11 * k), C.texto, 'right', 0, 'middle');
        ty += 20 * k;
      }
      if (renglones.length) ty += 6 * k;
      const h = 54 * k;
      rr(ctx, x, ty, an, h, 14 * k);
      ctx.fillStyle = C.acento;
      ctx.fill();
      const wE = ancho(ctx, etiqueta, f(800, 9 * k), 1.5 * k);
      const wT = ancho(ctx, fmtPrecio(total), f(800, 24 * k));
      const partida = wE + wT + 44 * k > an && etiqueta.includes(' ');
      const lineas = partida ? [etiqueta.slice(0, etiqueta.lastIndexOf(' ')), etiqueta.slice(etiqueta.lastIndexOf(' ') + 1)] : [etiqueta];
      lineas.forEach((l, i) =>
        texto(ctx, l, x + 16 * k, ty + h / 2 + 0.5 * k + (i - (lineas.length - 1) / 2) * 12 * k, f(800, 9 * k), C.oscuro, 'left', 1.5 * k, 'middle'),
      );
      texto(ctx, fmtPrecio(total), x + an - 16 * k, ty + h / 2 + 0.5 * k, f(800, 24 * k), C.oscuro, 'right', 0, 'middle');
    },
  };
}

function bloquePendientes(ctx, { ancho: an, k, items }) {
  const pad = 14 * k;
  const fs = 11.5 * k;
  const lh = 15 * k;
  const filas = items.map((it) => {
    const precio = it.precio && it.estado !== 'bien' ? fmtPrecio(it.precio) : '';
    const wp = precio ? ancho(ctx, precio, f(600, fs)) + 12 * k : 0;
    ctx.font = f(500, fs);
    return { it, precio, lineas: wrap(ctx, it.texto.trim(), an - 2 * pad - 14 * k - wp) };
  });
  const altoFilas = filas.reduce((s, x) => s + x.lineas.length * lh, 0) + filas.length * 8 * k;
  const alto = 2 * pad + 7.5 * k + 12 * k + altoFilas + 16 * k;
  return {
    alto,
    dibujar(x, y) {
      rr(ctx, x, y, an, alto, 12 * k);
      ctx.fillStyle = C.tarjeta;
      ctx.fill();
      ctx.lineWidth = 1.2 * k;
      ctx.strokeStyle = 'rgba(255,164,59,0.45)';
      ctx.stroke();
      texto(ctx, 'QUEDA PENDIENTE', x + pad, y + pad, f(800, 7.5 * k), PRIO.pronto.text, 'left', 1.3 * k);
      let ty = y + pad + 7.5 * k + 12 * k;
      for (const fila of filas) {
        punto(ctx, x + pad + 4 * k, ty + lh / 2, 3.5 * k, (PRIO[fila.it.estado] || PRIO.pronto).dot);
        fila.lineas.forEach((l, i) => texto(ctx, l, x + pad + 14 * k, ty + i * lh + lh / 2, f(500, fs), C.texto, 'left', 0, 'middle'));
        if (fila.precio) texto(ctx, fila.precio, x + an - pad, ty + lh / 2, f(600, fs), C.texto, 'right', 0, 'middle');
        ty += fila.lineas.length * lh + 8 * k;
      }
      texto(ctx, 'Te lo recomendamos para la próxima visita.', x + pad, ty + 2 * k, f(500, 9.5 * k), C.gris);
    },
  };
}

function bloqueBuenEstado(ctx, { ancho: an, k, items }) {
  ctx.font = f(500, 11 * k);
  const lineas = wrap(ctx, items.map((i) => i.texto.trim()).join(', '), an);
  const lh = 15 * k;
  return {
    alto: 7.5 * k + 8 * k + lineas.length * lh,
    dibujar(x, y) {
      punto(ctx, x + 3.5 * k, y + 3.9 * k, 3.5 * k, PRIO.bien.dot);
      texto(ctx, 'REVISADO Y EN BUEN ESTADO', x + 13 * k, y, f(800, 7.5 * k), PRIO.bien.text, 'left', 1.3 * k);
      lineas.forEach((l, i) => texto(ctx, l, x, y + 15.5 * k + i * lh, f(500, 11 * k), C.gris));
    },
  };
}

function bloqueNota(ctx, { ancho: an, k, nota }) {
  const pad = 13 * k;
  ctx.font = f(500, 11 * k);
  const lineas = wrap(ctx, nota, an - 2 * pad);
  const lh = 15.5 * k;
  const alto = pad + 7.5 * k + 8 * k + lineas.length * lh + pad - 3 * k;
  return {
    alto,
    dibujar(x, y) {
      rr(ctx, x, y, an, alto, 12 * k);
      ctx.fillStyle = C.tarjeta;
      ctx.fill();
      texto(ctx, 'OBSERVACIONES', x + pad, y + pad, f(800, 7.5 * k), C.suave, 'left', 1.3 * k);
      lineas.forEach((l, i) => texto(ctx, l, x + pad, y + pad + 15.5 * k + i * lh, f(500, 11 * k), C.texto));
    },
  };
}

function preparar({ diag, modo = 'diagnostico' }) {
  const trabajo = modo === 'trabajo';
  const vivos = diag.items.filter((i) => i.texto.trim());
  const aResolver = porPrioridad(vivos.filter((i) => i.estado !== 'bien'));
  const manoObra = trabajo ? 0 : Number(diag.manoObra) || 0;
  const precios = conPrecio(trabajo ? aResolver : vivos) || manoObra > 0;
  return {
    trabajo,
    manoObra,
    vivos,
    aResolver,
    hechos: aResolver.filter((i) => i.resultado === 'hecho').sort((x, y) => (x.resultadoFecha || 0) - (y.resultadoFecha || 0)),
    pendientes: aResolver.filter((i) => i.resultado !== 'hecho'),
    enBuenEstado: trabajo ? [] : vivos.filter((i) => i.estado === 'bien'),
    nota: trabajo ? '' : (diag.nota || '').trim(),
    precios,
    titulo: trabajo ? 'Trabajo realizado' : precios ? 'Presupuesto' : 'Diagnóstico',
    fecha: trabajo ? `Entregado el ${fmtFechaLarga(ultimoHecho(diag))}` : fmtFechaLarga(diag.fecha),
  };
}

// ---------- Logo del taller
// Si trae fondo blanco (un JPG), se le saca. recuadro: es oscuro (sobre negro no se vería).
const logosListos = new WeakMap();
function prepararLogo(logo) {
  if (!logo?.complete || !logo.naturalWidth) return null;
  if (logosListos.has(logo)) return logosListos.get(logo);
  let listo = { img: logo, w: logo.naturalWidth, h: logo.naturalHeight, recuadro: false };
  try {
    const { w, h } = listo;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.drawImage(logo, 0, 0);
    const im = c.getImageData(0, 0, w, h);
    const px = im.data;
    const luz = (i) => (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    const blanco = (p) => {
      const i = p * 4;
      const gris = Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) < 40;
      return px[i + 3] > 200 && gris && luz(i) > 0.86;
    };
    // ¿Tiene fondo blanco? Casi todo el borde es blanco y opaco.
    const borde = [];
    for (let x = 0; x < w; x++) borde.push(x, (h - 1) * w + x);
    for (let y = 1; y < h - 1; y++) borde.push(y * w, y * w + w - 1);
    let cambio = false;
    if (borde.filter(blanco).length / borde.length > 0.9) {
      // Se borra solo el blanco pegado al borde: lo blanco de adentro del logo queda.
      const visto = new Uint8Array(w * h);
      const pila = borde;
      while (pila.length) {
        const p = pila.pop();
        if (visto[p] || !blanco(p)) continue;
        visto[p] = 1;
        const i = p * 4;
        px[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (1 - luz(i)) / 0.14)));
        const x = p % w;
        if (x > 0) pila.push(p - 1);
        if (x < w - 1) pila.push(p + 1);
        if (p >= w) pila.push(p - w);
        if (p < w * (h - 1)) pila.push(p + w);
      }
      c.putImageData(im, 0, 0);
      cambio = true;
    }
    // Qué tan claro es lo que se ve del logo.
    let suma = 0;
    let peso = 0;
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3] / 255;
      if (a < 0.2) continue;
      suma += luz(i) * a;
      peso += a;
    }
    listo = { img: cambio ? cv : logo, w, h, recuadro: (peso ? suma / peso : 1) < 0.42 };
  } catch {
    listo.recuadro = true;
  }
  logosListos.set(logo, listo);
  return listo;
}

// ---------- Imagen para WhatsApp: un remito blanco y vertical (1080 de ancho, el alto que pida).
// Arriba el logo, la X y el número; el vehículo en un recuadro gris con la patente;
// las fallas con su estado en una píldora; las cuentas con el total en amarillo;
// lo que está bien en etiquetas verdes y el contacto del taller en una franja negra.
// Si es muy largo sale en varias imágenes ("Hoja 1 de 2") y el total va en la última.

const IW = 1080;
const IESC = 1.5; // 1620 px: se lee bien al ampliarla.
const IMAX = 1920; // más alta, WhatsApp la achica y no se lee: se parte en hojas
const IP = 64; // margen de los costados
const IGAP = 40; // entre partes
const IN = { tinta: '#141414', gris: '#66665F', raya: '#E3E3DD', panel: '#F3F3EF', numero: '#C8102E', grupo: '#9A5300' };
const IPRIO = {
  urgente: { label: 'Urgente', punto: '#C8102E', fondo: '#FCE9EB', texto: '#A50D26' },
  pronto: { label: 'Pendiente', punto: '#E08300', fondo: '#FFF1DE', texto: '#8A4D00' },
  hecho: { label: 'Hecho', punto: '#1E8E4E', fondo: '#E4F4EA', texto: '#13603A' },
};
const TILDE_PATH = 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z';
let tildePath = null;
const dosCifras = (v) => String(v).padStart(2, '0');
const fechaNumeros = (ts) => {
  const d = new Date(ts);
  return `${dosCifras(d.getDate())}/${dosCifras(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// Cada parte sabe su alto y se dibuja con dibujar(c, y). Se mide en un lienzo chico.
function piezasImagen(ctx, datos) {
  const { taller, auto, cliente, diag, numero } = datos;
  const p = preparar(datos);
  const W = IW - 2 * IP;
  const x0 = IP;
  const x1 = IW - IP;
  // Letra que se achica hasta entrar en su lugar.
  const entra = (t, peso, fs, max, fuente = f, min = 14) => {
    let s = fs;
    while (s > min && ancho(ctx, t, fuente(peso, s)) > max) s -= 1;
    return s;
  };
  const recortar = (t, fuente, max) => {
    if (ancho(ctx, t, fuente) <= max) return t;
    let s = t;
    while (s.length > 1 && ancho(ctx, `${s}…`, fuente) > max) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  };

  // --- Encabezado: logo · X · título, número y fecha.
  const colW = (W - 170) / 2;
  const logo = prepararLogo(datos.logo);
  const nombreTaller = (taller?.nombre || '').trim();
  let marca = null;
  if (logo && logo.recuadro) {
    // Un logo oscuro va directo sobre el blanco.
    const k = Math.min(84 / logo.h, colW / logo.w);
    marca = { alto: logo.h * k, dibujar: (c, y) => c.drawImage(logo.img, x0, y, logo.w * k, logo.h * k) };
  } else if (logo) {
    // Uno claro, sobre un recuadro negro.
    const k = Math.min(60 / logo.h, (colW - 52) / logo.w);
    const lw = logo.w * k;
    const lh = logo.h * k;
    marca = {
      alto: lh + 44,
      dibujar(c, y) {
        rr(c, x0, y, lw + 52, lh + 44, 22);
        c.fillStyle = IN.tinta;
        c.fill();
        c.drawImage(logo.img, x0 + 26, y + 22, lw, lh);
      },
    };
  } else if (nombreTaller) {
    ctx.font = f(800, 36);
    const lineas = wrap(ctx, nombreTaller, colW).slice(0, 2);
    marca = { alto: lineas.length * 40, dibujar: (c, y) => lineas.forEach((l, i) => texto(c, l, x0, y + i * 40, f(800, 36), IN.tinta)) };
  }
  const titulo = p.trabajo ? 'Trabajo realizado' : 'Presupuesto';
  const fsTitulo = entra(titulo, 800, p.trabajo ? 46 : 54, colW, f, 30);
  const num = numero ? `N° ${String(numero).padStart(5, '0')}` : '';
  const fecha = fechaNumeros(p.trabajo ? ultimoHecho(diag) : diag.fecha);
  const altoDer = fsTitulo * 1.05 + (num ? 6 + 42 : 0) + 6 + 24 * 1.2;
  const altoCab = Math.max(marca ? marca.alto : 0, 92 + 10 + 2 * 18.75, altoDer);
  const cab = {
    alto: altoCab + 36 + 3,
    dibujar(c, y, hoja) {
      if (marca) marca.dibujar(c, y);
      const cx = x0 + colW + 85;
      rr(c, cx - 44.5, y + 1.5, 89, 89, 16.5);
      c.lineWidth = 3;
      c.strokeStyle = IN.tinta;
      c.stroke();
      texto(c, 'X', cx, y + 48, f(800, 62), IN.tinta, 'center', 0, 'middle');
      ['Documento no válido', 'como factura'].forEach((l, i) => texto(c, l, cx, y + 102 + i * 18.75 + 9.4, f(600, 15), IN.gris, 'center', 0, 'middle'));
      let ty = y;
      texto(c, titulo, x1, ty, f(800, fsTitulo), IN.tinta, 'right', -0.02 * fsTitulo);
      ty += fsTitulo * 1.05 + 6;
      if (num) {
        texto(c, num, x1, ty, fc(700, 40), IN.numero, 'right', 1.6);
        ty += 42 + 6;
      }
      texto(c, hoja ? `${fecha} · ${hoja}` : fecha, x1, ty, f(600, 24), IN.gris, 'right');
      c.fillStyle = IN.tinta;
      c.fillRect(x0, y + altoCab + 36, W, 3);
    },
  };

  // --- El vehículo: patente, modelo, cliente y kilómetros, en un recuadro gris.
  const PAT = 76;
  const conPatente = !!auto?.patente;
  const anchoPat = conPatente ? medidaPatente(auto.patente, PAT) : 0;
  const modelo = nombreAuto(auto || {});
  const nombreCli = (cliente?.nombre || '').trim();
  const km = diag.km ? fmtKm(diag.km) : '';
  const tx = x0 + 36 + (conPatente ? anchoPat + 36 : 0);
  const tw = x1 - 36 - tx;
  ctx.font = f(800, 34);
  const lineasVeh = modelo ? wrap(ctx, modelo, tw).slice(0, 2) : [];
  const conFila2 = !!(nombreCli || km);
  const altoVeh = lineasVeh.length ? 19 * 1.2 + 4 + lineasVeh.length * 34 * 1.15 : 0;
  const altoFila2 = conFila2 ? 19 * 1.2 + 4 + 27 * 1.2 : 0;
  const altoTxt = altoVeh + (altoVeh && altoFila2 ? 20 : 0) + altoFila2;
  const anchoKm = km ? Math.max(ancho(ctx, km, f(600, 27)), ancho(ctx, 'Kilómetros', f(600, 19))) + 32 : 0;
  const cliTexto = nombreCli ? recortar(nombreCli, f(600, 27), tw - anchoKm) : '';
  const panel =
    conPatente || altoTxt
      ? {
          alto: Math.max(conPatente ? PAT : 0, altoTxt) + 64,
          dibujar(c, y) {
            rr(c, x0, y, W, this.alto, 28);
            c.fillStyle = IN.panel;
            c.fill();
            if (conPatente) dibujarPatente(c, auto.patente, x0 + 36, y + (this.alto - PAT) / 2, PAT);
            let ty = y + (this.alto - altoTxt) / 2;
            if (lineasVeh.length) {
              texto(c, 'Vehículo', tx, ty, f(600, 19), IN.gris);
              ty += 19 * 1.2 + 4;
              for (const l of lineasVeh) {
                texto(c, l, tx, ty, f(800, 34), IN.tinta, 'left', -0.34);
                ty += 34 * 1.15;
              }
              ty += 20;
            }
            if (cliTexto) {
              texto(c, 'Cliente', tx, ty, f(600, 19), IN.gris);
              texto(c, cliTexto, tx, ty + 19 * 1.2 + 4, f(600, 27), IN.tinta);
            }
            if (km) {
              texto(c, 'Kilómetros', x1 - 36, ty, f(600, 19), IN.gris, 'right');
              texto(c, km, x1 - 36, ty + 19 * 1.2 + 4, f(600, 27), IN.tinta, 'right');
            }
          },
        }
      : null;

  // --- La lista: cada falla con su estado, el detalle y el importe.
  const tabla = {
    alto: 18 * 1.2 + 14 + 2,
    dibujar(c, y) {
      texto(c, 'DETALLE', x0 + 2, y, f(700, 18), IN.gris, 'left', 1.8);
      if (p.precios) texto(c, 'IMPORTE', x1 - 2, y, f(700, 18), IN.gris, 'right', 1.8);
      c.fillStyle = IN.tinta;
      c.fillRect(x0, y + 18 * 1.2 + 14, W, 2);
    },
  };
  const pildoraEstado = (c, x, y, s) => {
    const w = 14 + 11 + 9 + ancho(c, s.label, f(700, 20)) + 16;
    rr(c, x, y, w, 42, 21);
    c.fillStyle = s.fondo;
    c.fill();
    punto(c, x + 14 + 5.5, y + 21, 5.5, s.punto);
    texto(c, s.label, x + 14 + 11 + 9, y + 21.5, f(700, 20), s.texto, 'left', 0, 'middle');
  };
  const fila = (it, s) => {
    const precio = p.precios && it.precio && it.estado !== 'bien' ? fmtPrecio(it.precio) : '';
    const wPrecio = precio ? ancho(ctx, precio, f(700, 30)) + 24 : 0;
    const xd = x0 + 2 + 172 + 24;
    ctx.font = f(500, 29);
    const lineas = wrap(ctx, it.texto.trim(), x1 - 2 - wPrecio - xd);
    const alto = Math.max(92, lineas.length * 36.25 + 32);
    return {
      tipo: 'fila',
      alto,
      dibujar(c, y) {
        const my = y + alto / 2;
        pildoraEstado(c, x0 + 2, my - 21, s);
        lineas.forEach((l, i) => texto(c, l, xd, my + (i - (lineas.length - 1) / 2) * 36.25, f(500, 29), IN.tinta, 'left', 0, 'middle'));
        if (precio) texto(c, precio, x1 - 2, my, f(700, 30), IN.tinta, 'right', 0, 'middle');
        c.fillStyle = IN.raya;
        c.fillRect(x0, y + alto - 1.5, W, 1.5);
      },
    };
  };
  const grupo = (t) => ({ tipo: 'grupo', alto: 30 + 18 * 1.2 + 10, dibujar: (c, y) => texto(c, t.toUpperCase(), x0 + 2, y + 30, f(700, 18), IN.grupo, 'left', 1.8) });
  const filas = [];
  if (p.trabajo) {
    for (const it of p.hechos) filas.push(fila(it, IPRIO.hecho));
    if (p.pendientes.length) {
      filas.push(grupo('Quedó pendiente'));
      for (const it of p.pendientes) filas.push(fila(it, IPRIO[it.estado] || IPRIO.pronto));
    }
  } else for (const it of p.aResolver) filas.push(fila(it, IPRIO[it.estado] || IPRIO.pronto));

  // --- Abajo: observaciones a la izquierda; las cuentas y el total a la derecha.
  const cuenta = p.precios ? cuentas(p.trabajo, p.vivos, p.aResolver, p.manoObra) : null;
  const CW = 400;
  const anchoIzq = cuenta ? W - CW - 40 : W;
  ctx.font = f(500, 26);
  const lineasNota = p.nota ? wrap(ctx, p.nota, anchoIzq) : [];
  const altoIzq = lineasNota.length ? 19 * 1.2 + 8 + lineasNota.length * 26 * 1.4 : 0;
  let der = null;
  if (cuenta) {
    // Un solo renglón igual al total no suma nada: va solo el total.
    const renglones = cuenta.renglones.length > 1 ? cuenta.renglones : [];
    const etiqueta = p.trabajo ? 'Total a pagar' : 'Total';
    const monto = fmtPrecio(cuenta.total);
    const fsEtiqueta = 26;
    // Si al lado de la etiqueta el monto queda chico, va abajo, a lo ancho.
    const enFila = entra(monto, 800, 54, CW - 56 - ancho(ctx, etiqueta, f(800, fsEtiqueta)) - 16, f, 30) >= 46;
    const fsMonto = enFila ? entra(monto, 800, 54, CW - 56 - ancho(ctx, etiqueta, f(800, fsEtiqueta)) - 16, f, 30) : entra(monto, 800, 54, CW - 56, f, 30);
    const altoCaja = enFila ? 102 : 140;
    const fsRenglon = Math.min(24, ...renglones.map(([t, v]) => entra(`${t}${fmtPrecio(v)}`, 600, 24, CW - 12 - 16, f, 16)));
    const altoRenglones = renglones.length * fsRenglon * 1.2 + Math.max(0, renglones.length - 1) * 14;
    der = {
      alto: altoRenglones + (renglones.length ? 20 : 0) + altoCaja,
      dibujar(c, y) {
        const x = x1 - CW;
        for (const [t, v] of renglones) {
          const my = y + (fsRenglon * 1.2) / 2;
          texto(c, t, x + 6, my, f(500, fsRenglon), IN.tinta, 'left', 0, 'middle');
          texto(c, fmtPrecio(v), x1 - 6, my, f(700, fsRenglon), IN.tinta, 'right', 0, 'middle');
          y += fsRenglon * 1.2 + 14;
        }
        if (renglones.length) y += 6;
        rr(c, x, y, CW, altoCaja, 24);
        c.fillStyle = C.acento;
        c.fill();
        if (enFila) {
          texto(c, etiqueta, x + 28, y + 51, f(800, fsEtiqueta), IN.tinta, 'left', 0, 'middle');
          texto(c, monto, x1 - 28, y + 52, f(800, fsMonto), IN.tinta, 'right', -0.02 * fsMonto, 'middle');
        } else {
          texto(c, etiqueta, x + 28, y + 24 + 13, f(800, 22), IN.tinta, 'left', 0, 'middle');
          texto(c, monto, x1 - 28, y + altoCaja - 22 - fsMonto / 2, f(800, fsMonto), IN.tinta, 'right', -0.02 * fsMonto, 'middle');
        }
      },
    };
  }
  const pie =
    altoIzq || der
      ? {
          alto: Math.max(altoIzq, der ? der.alto : 0),
          dibujar(c, y) {
            if (lineasNota.length) {
              texto(c, 'Observaciones', x0, y, f(600, 19), IN.gris);
              lineasNota.forEach((l, i) => texto(c, l, x0, y + 19 * 1.2 + 8 + i * 26 * 1.4, f(500, 26), IN.tinta));
            }
            if (der) der.dibujar(c, y);
          },
        }
      : null;

  // --- Lo que está en buen estado: etiquetas verdes, una al lado de la otra.
  let bien = null;
  if (p.enBuenEstado.length) {
    const xEt = x0 + ancho(ctx, 'En buen estado', f(600, 19)) + 20;
    const chips = [];
    let cx = xEt;
    let linea = 0;
    for (const it of p.enBuenEstado) {
      const t = recortar(it.texto.trim(), f(600, 21), W - 62);
      const w = 12 + 24 + 8 + ancho(ctx, t, f(600, 21)) + 18;
      if (cx > xEt && cx + w > x1) {
        linea++;
        cx = x0;
      }
      chips.push({ t, x: cx, w, linea });
      cx += w + 12;
    }
    const lineas = linea + 1;
    bien = {
      alto: 1.5 + 28 + lineas * 44 + (lineas - 1) * 12,
      dibujar(c, y) {
        c.fillStyle = IN.raya;
        c.fillRect(x0, y, W, 1.5);
        const top = y + 1.5 + 28;
        texto(c, 'En buen estado', x0, top + 22, f(600, 19), IN.gris, 'left', 0, 'middle');
        tildePath ||= new Path2D(TILDE_PATH);
        for (const ch of chips) {
          const cy = top + ch.linea * 56;
          rr(c, ch.x, cy, ch.w, 44, 22);
          c.fillStyle = IPRIO.hecho.fondo;
          c.fill();
          c.save();
          c.translate(ch.x + 12, cy + 10);
          c.fillStyle = IPRIO.hecho.punto;
          c.fill(tildePath);
          c.restore();
          texto(c, ch.t, ch.x + 12 + 24 + 8, cy + 22.5, f(600, 21), IPRIO.hecho.texto, 'left', 0, 'middle');
        }
      },
    };
  }

  // --- Franja negra: dirección y WhatsApp del taller.
  const dir = (taller?.direccion || '').trim();
  const tel = (taller?.telefono || '').trim();
  let franja = null;
  if (dir || tel) {
    const anchoTel = tel ? 28 + 12 + ancho(ctx, tel, f(600, 23)) : 0;
    const dirTexto = dir ? recortar(dir, f(600, 23), W - anchoTel - (tel ? 40 : 0)) : '';
    franja = {
      alto: 88,
      dibujar(c, y) {
        c.fillStyle = IN.tinta;
        c.fillRect(0, y, IW, 88);
        if (dirTexto) texto(c, dirTexto, x0, y + 44, f(600, 23), '#FFFFFF', 'left', 0, 'middle');
        if (tel) {
          texto(c, tel, x1, y + 44, f(600, 23), '#FFFFFF', 'right', 0, 'middle');
          glifoWA(c, x1 - ancho(c, tel, f(600, 23)) - 12 - 28, y + 30, 28);
        }
      },
    };
  }

  return { cab, panel, tabla, filas, pie, bien, franja };
}

const sumarAltos = (lista) => lista.reduce((s, x) => s + x.alto, 0);

// Reparte los renglones en hojas: el total y lo de abajo van en la última.
function hojasImagen(P) {
  const arriba = 60 + P.cab.alto + (P.panel ? IGAP + P.panel.alto : 0) + IGAP + P.tabla.alto;
  const abajo = P.franja ? 56 + P.franja.alto : 64;
  const cola = (P.pie ? IGAP + P.pie.alto : 0) + (P.bien ? IGAP + P.bien.alto : 0);
  const SIGUE = 50;
  const capUltima = IMAX - arriba - cola - abajo;
  const capSigue = IMAX - arriba - SIGUE - abajo;
  const { filas } = P;
  const total = sumarAltos(filas);
  const listo = (hojas) => ({ hojas, arriba, abajo, cola, SIGUE });
  if (total <= capUltima || capSigue <= 0 || filas.length < 2) return listo([filas]);
  // Con la menor cantidad de hojas posible, y parejas: no queda una hoja con un solo renglón.
  for (let n = 2; n <= filas.length; n++) {
    const enUltima = Math.min(capUltima, total / n);
    const porHoja = Math.min(capSigue, (total - enUltima) / (n - 1));
    const hojas = [];
    let i = 0;
    for (let h = 0; h < n - 1 && i < filas.length - 1; h++) {
      const hoja = [];
      while (i < filas.length - 1 && (!hoja.length || sumarAltos(hoja) + filas[i].alto <= porHoja)) hoja.push(filas[i++]);
      // El nombre de un grupo no queda solo al final de una hoja.
      if (hoja.length > 1 && hoja.at(-1).tipo === 'grupo') {
        hoja.pop();
        i--;
      }
      hojas.push(hoja);
    }
    const ultima = filas.slice(i);
    if (sumarAltos(ultima) <= capUltima) return listo([...hojas, ultima]);
  }
  return listo([filas]);
}

// Devuelve una o más imágenes (canvas), de 1080 de ancho y el alto que pida lo que llevan.
export function dibujarImagenes(datos) {
  const medir = document.createElement('canvas');
  medir.width = medir.height = 1;
  const P = piezasImagen(medir.getContext('2d'), datos);
  const { hojas, arriba, abajo, cola, SIGUE } = hojasImagen(P);
  const n = hojas.length;
  return hojas.map((filas, i) => {
    const ultima = i === n - 1;
    const conFilas = filas.length > 0;
    const contenido = arriba - (conFilas ? 0 : IGAP + P.tabla.alto) + sumarAltos(filas) + (ultima ? cola : SIGUE) + abajo;
    const alto = Math.ceil(contenido);
    const cv = document.createElement('canvas');
    cv.width = IW * IESC;
    cv.height = Math.ceil(alto * IESC);
    const c = cv.getContext('2d');
    c.scale(IESC, IESC);
    c.fillStyle = '#FFFFFF';
    c.fillRect(0, 0, IW, alto);
    let y = 60;
    P.cab.dibujar(c, y, n > 1 ? `Hoja ${i + 1} de ${n}` : '');
    y += P.cab.alto;
    if (P.panel) {
      y += IGAP;
      P.panel.dibujar(c, y);
      y += P.panel.alto;
    }
    if (conFilas) {
      y += IGAP;
      P.tabla.dibujar(c, y);
      y += P.tabla.alto;
      for (const e of filas) {
        e.dibujar(c, y);
        y += e.alto;
      }
    }
    if (!ultima) texto(c, `Sigue en la hoja ${i + 2}`, IW - IP, y + 22, f(600, 22), IN.gris, 'right');
    else {
      if (P.pie) {
        y += IGAP;
        P.pie.dibujar(c, y);
        y += P.pie.alto;
      }
      if (P.bien) {
        y += IGAP;
        P.bien.dibujar(c, y);
      }
    }
    if (P.franja) P.franja.dibujar(c, alto - P.franja.alto);
    return cv;
  });
}

// ---------- Archivos

function bytesDe(dataURL) {
  const bin = atob(dataURL.slice(dataURL.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const archivoPNG = (cv, nombre) =>
  new File([bytesDe(cv.toDataURL('image/png'))], nombre, { type: 'image/png' });

// ---------- PDF: documento A4 oscuro (encabezado, tabla de fallas, totales)

const A4 = { w: 595.28, h: 841.89 };
const ESCALA = 3; // ~216 ppp: nítido en pantalla e impreso
const M = 40;
const PIE = 34;

export function dibujarPDF(datos) {
  const { taller, logo, auto, cliente, diag } = datos;
  const p = preparar(datos);
  const an = A4.w - 2 * M;
  const paginas = [];
  let ctx;
  let y;

  // Columnas de la tabla
  // En el resumen de lo arreglado: tilde, fecha, arreglo e importe.
  const colPrio = M + 14;
  const colFecha = M + 14 + 30;
  const colDet = p.trabajo ? M + 14 + 30 + 66 : M + 14 + 96;
  const anchoImporte = p.precios ? 90 : 0;
  const finDet = A4.w - M - 14 - anchoImporte - (anchoImporte ? 12 : 0);

  function nuevaPagina() {
    const cv = document.createElement('canvas');
    cv.width = Math.round(A4.w * ESCALA);
    cv.height = Math.round(A4.h * ESCALA);
    ctx = cv.getContext('2d');
    ctx.scale(ESCALA, ESCALA);
    ctx.fillStyle = C.fondo;
    ctx.fillRect(0, 0, A4.w, A4.h);
    ctx.textBaseline = 'top';
    paginas.push(cv);
    y = M;
  }

  // Encabezado corto de las páginas siguientes
  function membreteCorto() {
    texto(ctx, `${p.titulo} · continuación`, M, y, f(700, 10), C.gris);
    y += 18;
    ctx.fillStyle = C.linea;
    ctx.fillRect(M, y, an, 0.75);
    y += 16;
  }

  const limite = () => A4.h - PIE - 16;
  function asegurar(alto) {
    if (y + alto <= limite()) return false;
    nuevaPagina();
    membreteCorto();
    return true;
  }

  function encabezadoTabla() {
    rr(ctx, M, y, an, 30, 9);
    ctx.fillStyle = C.cabecera;
    ctx.fill();
    const ly = y + 15.5;
    const E = (t, x, al = 'left') => texto(ctx, t, x, ly, f(800, 7.5), C.suave, al, 1.3, 'middle');
    if (p.trabajo) E('FECHA', colFecha);
    else E('PRIORIDAD', colPrio);
    E(p.trabajo ? 'ARREGLO HECHO' : 'FALLA DETECTADA', colDet);
    if (p.precios) E('IMPORTE', A4.w - M - 14, 'right');
    y += 30;
  }

  function fila(it) {
    ctx.font = f(500, 12);
    const lineas = wrap(ctx, it.texto.trim(), finDet - colDet);
    const lh = 15.5;
    const alto = Math.max(44, lineas.length * lh + 27);
    if (asegurar(alto)) encabezadoTabla();
    const s = PRIO[it.estado];
    pildora(ctx, colPrio, y + 12.5, s, s.label, 8.5);
    lineas.forEach((l, i) => texto(ctx, l, colDet, y + 14 + i * lh, f(500, 12), C.texto));
    if (p.precios && it.precio && it.estado !== 'bien') texto(ctx, fmtPrecio(it.precio), A4.w - M - 14, y + 14, f(700, 12), C.texto, 'right');
    y += alto;
    ctx.fillStyle = C.linea;
    ctx.fillRect(M, y - 0.75, an, 0.75);
  }

  // Un arreglo hecho: tilde verde, fecha, detalle con el kilometraje e importe.
  function filaHecho(it) {
    ctx.font = f(500, 12);
    const lineas = wrap(ctx, it.texto.trim(), finDet - colDet);
    const lh = 15.5;
    const km = it.resultadoKm ? `${fmtKm(it.resultadoKm)} km` : '';
    const alto = Math.max(46, lineas.length * lh + (km ? 14 : 0) + 27);
    if (asegurar(alto)) encabezadoTabla();
    punto(ctx, colPrio + 9, y + 22, 9, PRIO.bien.dot);
    tilde(ctx, colPrio + 4.5, y + 18, 9, C.fondo);
    if (it.resultadoFecha) texto(ctx, fechaCorta(it.resultadoFecha), colFecha, y + 15, f(500, 10.5), C.gris);
    lineas.forEach((l, i) => texto(ctx, l, colDet, y + 14 + i * lh, f(600, 12), C.texto));
    if (km) texto(ctx, km, colDet, y + 14 + lineas.length * lh + 1, f(500, 9.5), C.suave);
    if (p.precios && it.precio && it.estado !== 'bien') texto(ctx, fmtPrecio(it.precio), A4.w - M - 14, y + 14, f(700, 12), C.texto, 'right');
    y += alto;
    ctx.fillStyle = C.linea;
    ctx.fillRect(M, y - 0.75, an, 0.75);
  }

  // Abajo: a la izquierda lo revisado y la nota; a la derecha, los totales.
  function cierre() {
    const anchoDer = p.precios ? 230 : 0;
    const anchoIzq = anchoDer ? an - anchoDer - 26 : an;
    const izq = [];
    if (p.trabajo && p.pendientes.length) izq.push(bloquePendientes(ctx, { ancho: anchoIzq, k: 1, items: p.pendientes }));
    if (p.enBuenEstado.length) izq.push(bloqueBuenEstado(ctx, { ancho: anchoIzq, k: 1, items: p.enBuenEstado }));
    if (p.nota) izq.push(bloqueNota(ctx, { ancho: anchoIzq, k: 1, nota: p.nota }));
    const der = anchoDer ? bloqueTotales(ctx, { ancho: anchoDer, k: 1, ...cuentas(p.trabajo, p.vivos, p.aResolver, p.manoObra) }) : null;
    if (!izq.length && !der) return;
    const altoIzq = izq.reduce((s, b) => s + b.alto, 0) + Math.max(0, izq.length - 1) * 16;
    const altoDer = der ? der.alto : 0;
    const junto = Math.max(altoIzq, altoDer);
    if (junto <= limite() - M - 60) {
      asegurar(junto + 22);
      y += 22;
      if (der) der.dibujar(A4.w - M - anchoDer, y);
      let ly = y;
      for (const b of izq) {
        b.dibujar(M, ly);
        ly += b.alto + 16;
      }
      y += junto;
      return;
    }
    // Nota muy larga: uno debajo del otro.
    if (der) {
      asegurar(altoDer + 22);
      y += 22;
      der.dibujar(A4.w - M - anchoDer, y);
      y += altoDer;
    }
    for (const b of izq) {
      asegurar(b.alto + 16);
      y += 16;
      b.dibujar(M, y);
      y += b.alto;
    }
  }

  // Número de página, solo si hay más de una.
  function pies() {
    if (paginas.length < 2) return;
    paginas.forEach((cv, i) => {
      ctx = cv.getContext('2d');
      texto(ctx, `Página ${i + 1} de ${paginas.length}`, A4.w - M, A4.h - PIE + 12, f(500, 8.5), C.suave, 'right', 0, 'middle');
    });
  }

  nuevaPagina();
  y = encabezado(ctx, { x: M, y, ancho: an, k: 1, angosto: false, taller, logo, titulo: p.titulo, fecha: p.fecha, auto, cliente, diag });
  const filasTabla = p.trabajo ? p.hechos : p.aResolver;
  if (filasTabla.length) {
    encabezadoTabla();
    filasTabla.forEach(p.trabajo ? filaHecho : fila);
  }
  cierre();
  pies();
  return paginas;
}

// ---------- Remito: lo que se entrega por mail (PDF A4 blanco, con forma de talonario)
// bn = true: para imprimir en blanco y negro, sin manchas de tinta.

const RW = 794;
const RH = 1123;
const RM = 40;
const RAN = RW - 2 * RM;
const RESC = 2.25; // ~216 ppp: nítido en pantalla e impreso
const RT = { tinta: '#141414', gris: '#4A4A4A', linea: '#C4C4BE', banda: '#EDEDE9', numero: '#C8102E' };
const RPRIO = {
  urgente: { label: 'Urgente', punto: '#C8102E', texto: '#A50D26' },
  pronto: { label: 'Pendiente', punto: '#D97A00', texto: '#8A4D00' },
};
const RCAB = 172; // encabezado
const RDATOS = 114; // cliente y vehículo
const RTIT = 38; // títulos de las columnas
const RFILA = 43.6; // renglón: entran 13 en una hoja
const RPRE = 286; // columna del total

// El logo para imprimir: negro sobre blanco. Si es una foto o no tiene transparencia, en grises.
function logoNegro(logo) {
  const m = prepararLogo(logo);
  if (!m) return null;
  const cv = document.createElement('canvas');
  cv.width = m.w;
  cv.height = m.h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.drawImage(m.img, 0, 0);
  try {
    const im = c.getImageData(0, 0, m.w, m.h);
    const px = im.data;
    let vacios = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 30) vacios++;
    const silueta = !m.recuadro && vacios / (px.length / 4) > 0.15;
    for (let i = 0; i < px.length; i += 4) {
      const g = silueta ? 20 : Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
      px[i] = px[i + 1] = px[i + 2] = g;
    }
    c.putImageData(im, 0, 0);
  } catch {}
  return { img: cv, w: m.w, h: m.h, recuadro: true };
}

export function dibujarRemito(datos) {
  const { taller, logo, auto, cliente, diag, numero, bn = false } = datos;
  const p = preparar(datos);
  const medir = document.createElement('canvas');
  medir.width = medir.height = 1;
  let ctx = medir.getContext('2d');

  const x0 = RM;
  const x1 = RW - RM;
  const yFin = RH - RM;
  const yFilas = RM + RCAB + RDATOS + RTIT;
  const colDet = x0 + 136;
  const colImp = p.precios ? x1 - 144 : x1;

  // Texto que se achica hasta entrar en su casillero.
  const justo = (t, x, y, w, peso, fs, color, al = 'left', fuente = f) => {
    let s = fs;
    while (s > 8 && ancho(ctx, t, fuente(peso, s)) > w) s -= 0.5;
    texto(ctx, t, x, y, fuente(peso, s), color, al, 0, 'middle');
  };
  const raya = (xa, ya, xb, yb, grosor, color = RT.tinta) => {
    ctx.fillStyle = color;
    if (ya === yb) ctx.fillRect(xa, ya - grosor / 2, xb - xa, grosor);
    else ctx.fillRect(xa - grosor / 2, ya, grosor, yb - ya);
  };

  // --- Renglones: cada falla con su alto (el texto largo ocupa más de uno).
  ctx.font = f(500, 16);
  const filas = p.aResolver.map((it) => {
    const lineas = wrap(ctx, it.texto.trim(), colImp - colDet - 32);
    return { it, lineas, alto: Math.max(RFILA, lineas.length * 19.5 + 14) };
  });

  // --- Pie: observaciones y buen estado a la izquierda. La letra se achica si no entra.
  const anchoPie = (p.precios ? RAN - RPRE : RAN) - 36;
  const partes = [
    ['Observaciones', p.nota],
    ['Revisado y en buen estado', p.enBuenEstado.map((i) => i.texto.trim()).join(', ')],
  ].filter(([, t]) => t);
  let fsPie = 15;
  let bloques;
  let altoPie;
  for (;;) {
    ctx.font = f(500, fsPie);
    bloques = partes.map(([titulo, t]) => ({ titulo, lineas: wrap(ctx, t, anchoPie) }));
    altoPie = bloques.reduce((s, b) => s + 18 + b.lineas.length * fsPie * 1.35, 0) + Math.max(0, bloques.length - 1) * 10 + 28;
    if (altoPie <= 480 || fsPie <= 8) break;
    fsPie -= 0.5;
  }
  altoPie = Math.max(152, altoPie);

  // --- Hojas: el total va en la última.
  const suma_ = (l) => l.reduce((s, x) => s + x.alto, 0);
  const capSigue = yFin - 56 - yFilas;
  const capUltima = yFin - altoPie - yFilas;
  const hojas = [[]];
  for (const fila of filas) {
    const actual = hojas.at(-1);
    const queda = filas.slice(filas.indexOf(fila));
    // Si lo que falta entra entero con el total, se queda en esta hoja.
    const cabeTodo = suma_(actual) + suma_(queda) <= capUltima + 0.5;
    if (actual.length && !cabeTodo && suma_(actual) + fila.alto > capSigue) hojas.push([fila]);
    else actual.push(fila);
  }
  if (suma_(hojas.at(-1)) > capUltima + 0.5) {
    const ultima = hojas.at(-1);
    const pasa = [];
    while (ultima.length > 1 && pasa.length < Math.ceil(filas.length / 4) && suma_(pasa) + ultima.at(-1).alto <= capUltima) pasa.unshift(ultima.pop());
    hojas.push(pasa);
  }

  const total = cuentas(false, p.vivos, p.aResolver, p.manoObra);
  const fecha = new Date(diag.fecha);
  const dos = (v) => String(v).padStart(2, '0');
  const marca = bn ? logoNegro(logo) : prepararLogo(logo);

  function pintarHoja(lista, i) {
    const n = hojas.length;
    const esUltima = i === n - 1;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, RW, RH);
    ctx.save();
    rr(ctx, x0, RM, RAN, yFin - RM, 12);
    ctx.clip();

    // Encabezado: logo sobre negro, la X y el número con la fecha.
    const anchoCol = (RAN - 104) / 2;
    const xX = x0 + anchoCol;
    const xD = xX + 104;
    const clara = bn || marca?.recuadro; // logo oscuro, o para imprimir: la franja va blanca
    ctx.fillStyle = clara ? '#FFFFFF' : '#121212';
    ctx.fillRect(x0, RM, anchoCol, 92);
    const cxLogo = x0 + anchoCol / 2;
    if (marca) {
      const k = Math.min(228 / marca.w, 56 / marca.h);
      ctx.drawImage(marca.img, cxLogo - (marca.w * k) / 2, RM + 46 - (marca.h * k) / 2, marca.w * k, marca.h * k);
    } else justo((taller?.nombre || '').trim(), cxLogo, RM + 46, anchoCol - 36, 800, 28, clara ? RT.tinta : '#FFFFFF', 'center');
    if (clara) raya(x0, RM + 92, xX, RM + 92, 1);
    ctx.font = f(500, 14);
    const contacto = [
      ...((taller?.direccion || '').trim() ? wrap(ctx, taller.direccion.trim(), anchoCol - 36).slice(0, 2) : []),
      ...((taller?.telefono || '').trim() ? [`WhatsApp ${taller.telefono.trim()}`] : []),
    ];
    contacto.forEach((l, j) => texto(ctx, l, x0 + 18, RM + 132 + (j - (contacto.length - 1) / 2) * 21, f(500, 14), RT.tinta, 'left', 0, 'middle'));

    texto(ctx, 'X', xX + 52, RM + 48, f(800, 56), RT.tinta, 'center', 0, 'middle');
    raya(xX, RM + 92, xD, RM + 92, 2);
    ['Documento', 'no válido', 'como factura'].forEach((l, j) => texto(ctx, l, xX + 52, RM + 118 + j * 15, f(600, 12), RT.tinta, 'center', 0, 'middle'));
    raya(xX, RM, xX, RM + RCAB, 2);
    raya(xD, RM, xD, RM + RCAB, 2);

    justo('Presupuesto', xD + 18, RM + 36, anchoCol - 36, 800, 34, RT.tinta);
    if (numero) texto(ctx, `N° ${String(numero).padStart(5, '0')}`, xD + 18, RM + 72, fc(700, 26), bn ? RT.tinta : RT.numero, 'left', 1, 'middle');
    if (n > 1) texto(ctx, `Hoja ${i + 1} de ${n}`, x1 - 18, RM + 72, f(500, 13), RT.gris, 'right', 0, 'middle');
    const yF = RM + RCAB - 16 - 48;
    const wF = anchoCol - 36;
    ctx.lineWidth = 1;
    ctx.strokeStyle = RT.tinta;
    rr(ctx, xD + 18, yF, wF, 48, 8);
    ctx.stroke();
    [
      ['Día', dos(fecha.getDate()), 0, 64],
      ['Mes', dos(fecha.getMonth() + 1), 64, 64],
      ['Año', String(fecha.getFullYear()), 128, wF - 128],
    ].forEach(([t, v, dx, w], j) => {
      const cx = xD + 18 + dx + w / 2;
      if (j) raya(xD + 18 + dx, yF, xD + 18 + dx, yF + 48, 1);
      texto(ctx, t, cx, yF + 14, f(500, 12), RT.gris, 'center', 0, 'middle');
      texto(ctx, v, cx, yF + 33, f(700, 17), RT.tinta, 'center', 0, 'middle');
    });
    raya(x0, RM + RCAB, x1, RM + RCAB, 2);

    // Cliente y vehículo.
    const celda = (x, y, w, t, v, peso) => {
      texto(ctx, t, x + 18, y + 17, f(500, 12), RT.gris, 'left', 0, 'middle');
      if (v) justo(v, x + 18, y + 39, w - 36, peso, 17, RT.tinta);
    };
    const y1 = RM + RCAB;
    const y2 = y1 + 57;
    const wTel = 236;
    celda(x0, y1, RAN - wTel, 'Cliente', (cliente?.nombre || '').trim(), 700);
    celda(x1 - wTel, y1, wTel, 'Teléfono', (cliente?.telefono || '').trim(), 600);
    raya(x1 - wTel, y1, x1 - wTel, y2, 1);
    raya(x0, y2, x1, y2, 1);
    const xKm = x1 - 152;
    const xPat = xKm - 172;
    celda(x0, y2, xPat - x0, 'Vehículo', nombreAuto(auto || {}), 700);
    celda(xPat, y2, 172, 'Patente', auto?.patente ? fmtPatente(auto.patente) : '', 700);
    celda(xKm, y2, 152, 'Kilómetros', diag.km ? fmtKm(diag.km) : '', 600);
    raya(xPat, y2, xPat, y1 + RDATOS, 1);
    raya(xKm, y2, xKm, y1 + RDATOS, 1);

    // Títulos de las columnas.
    const yT = y1 + RDATOS;
    ctx.fillStyle = RT.banda;
    ctx.fillRect(x0, yT, RAN, RTIT);
    raya(x0, yT, x1, yT, 2);
    raya(x0, yT + RTIT, x1, yT + RTIT, 1);
    texto(ctx, 'Prioridad', x0 + 18, yT + RTIT / 2, f(700, 14), RT.tinta, 'left', 0, 'middle');
    texto(ctx, 'Detalle', colDet + 16, yT + RTIT / 2, f(700, 14), RT.tinta, 'left', 0, 'middle');
    if (p.precios) texto(ctx, 'Importe', x1 - 18, yT + RTIT / 2, f(700, 14), RT.tinta, 'right', 0, 'middle');

    // Renglones; los que sobran quedan en blanco, como en un talonario.
    const finFilas = esUltima ? yFin - altoPie : yFin - 56;
    let y = yFilas;
    for (const { it, lineas, alto } of lista) {
      const s = RPRIO[it.estado] || RPRIO.pronto;
      const my = y + alto / 2;
      // Sin color, lo urgente va con el punto lleno y lo pendiente con el punto vacío.
      punto(ctx, x0 + 18 + 4.5, my, 4.5, bn ? RT.tinta : s.punto);
      if (bn && it.estado !== 'urgente') punto(ctx, x0 + 18 + 4.5, my, 3, '#FFFFFF');
      texto(ctx, s.label, x0 + 35, my, f(700, 15), bn ? RT.tinta : s.texto, 'left', 0, 'middle');
      lineas.forEach((l, j) => texto(ctx, l, colDet + 16, my + (j - (lineas.length - 1) / 2) * 19.5, f(500, 16), RT.tinta, 'left', 0, 'middle'));
      if (p.precios && it.precio && it.estado !== 'bien') justo(fmtPrecio(it.precio), x1 - 18, my, 108, 700, 16, RT.tinta, 'right');
      y += alto;
      if (y < finFilas - 2) raya(x0, y, x1, y, 1, RT.linea);
    }
    for (y += RFILA; y < finFilas - 2; y += RFILA) raya(x0, y, x1, y, 1, RT.linea);
    raya(colDet, yT, colDet, finFilas, 1);
    if (p.precios) raya(colImp, yT, colImp, finFilas, 1);
    raya(x0, finFilas, x1, finFilas, 2);

    if (!esUltima) {
      texto(ctx, `Sigue en la hoja ${i + 2}`, x1 - 18, finFilas + 28, f(600, 15), RT.tinta, 'right', 0, 'middle');
    } else {
      let py = finFilas + 14;
      for (const b of bloques) {
        texto(ctx, b.titulo, x0 + 18, py + 7, f(500, 12), RT.gris, 'left', 0, 'middle');
        py += 18;
        for (const l of b.lineas) {
          texto(ctx, l, x0 + 18, py + (fsPie * 1.35) / 2, f(500, fsPie), RT.tinta, 'left', 0, 'middle');
          py += fsPie * 1.35;
        }
        py += 10;
      }
      if (p.precios) {
        const xT = x1 - RPRE;
        const yTot = finFilas + altoPie - 76;
        raya(xT, finFilas, xT, finFilas + altoPie, 2);
        total.renglones.forEach(([t, v], j) => {
          const ry = (finFilas + yTot) / 2 + (j - (total.renglones.length - 1) / 2) * 24;
          texto(ctx, t, xT + 18, ry, f(500, 15), RT.tinta, 'left', 0, 'middle');
          justo(fmtPrecio(v), x1 - 18, ry, 140, 700, 15, RT.tinta, 'right');
        });
        ctx.fillStyle = bn ? '#FFFFFF' : C.acento;
        ctx.fillRect(xT, yTot, RPRE, 76);
        raya(xT, yTot, x1, yTot, 2);
        texto(ctx, 'Total', xT + 18, yTot + 38, f(800, 16), RT.tinta, 'left', 0, 'middle');
        justo(fmtPrecio(total.total), x1 - 18, yTot + 38, RPRE - 36 - 58, 800, 32, RT.tinta, 'right');
      }
    }
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = RT.tinta;
    rr(ctx, x0, RM, RAN, yFin - RM, 12);
    ctx.stroke();
  }

  return hojas.map((lista, i) => {
    const cv = document.createElement('canvas');
    cv.width = Math.round(RW * RESC);
    cv.height = Math.round(RH * RESC);
    ctx = cv.getContext('2d');
    ctx.scale(RESC, RESC);
    pintarHoja(lista, i);
    return cv;
  });
}

// PDF con una imagen por página (A4).
export function archivoPDF(paginas, nombre) {
  const lista = Array.isArray(paginas) ? paginas : [paginas];
  const enc = new TextEncoder();
  const parts = [];
  const offs = [];
  let len = 0;
  const push = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    len += b.length;
  };
  const obj = (n, body) => {
    offs[n] = len;
    push(`${n} 0 obj\n${body}\nendobj\n`);
  };
  const n = lista.length;
  // Objetos: 1 catálogo, 2 páginas, y por cada página: página, imagen, contenido.
  const idPagina = (i) => 3 + i * 3;
  push('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${lista.map((_, i) => `${idPagina(i)} 0 R`).join(' ')}] /Count ${n} >>`);
  lista.forEach((cv, i) => {
    const p = idPagina(i);
    const pw = 595.28;
    const ph = +((pw * cv.height) / cv.width).toFixed(2);
    const jpg = bytesDe(cv.toDataURL('image/jpeg', 0.9));
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im${i} ${p + 1} 0 R >> >> /Contents ${p + 2} 0 R >>`);
    offs[p + 1] = len;
    push(
      `${p + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
    );
    push(jpg);
    push('\nendstream\nendobj\n');
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im${i} Do Q`;
    obj(p + 2, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  const total = 3 + n * 3;
  const xref = len;
  let t = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) t += `${String(offs[i]).padStart(10, '0')} 00000 n \n`;
  t += `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  push(t);
  return new File(parts, nombre, { type: 'application/pdf' });
}
