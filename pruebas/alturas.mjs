// Las filas de las listas miden siempre lo mismo, tengan o no datos de más (aviso, mail, precio)
// o un nombre largo: alto fijo y cada renglón en una sola línea, cortado con "…".
// Uso: node pruebas/alturas.mjs  (desde la carpeta del proyecto)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { leerCss } from './css.mjs';

const raiz = process.argv[2] || process.cwd();
const props = leerCss(raiz);
const app = readFileSync(`${raiz}/js/app.js`, 'utf8');

// Fila → los renglones de texto que tiene adentro.
const FILAS = {
  '.auto': ['.auto-textos b', '.auto-textos span'],
  '.auto.nueva': [],
  '.auto.exacto': [],
  '.falla.leida': ['.falla.leida .falla-cuerpo b'],
  '.arreglo': ['.arreglo-texto b'],
  '.fila-taller': ['.fila-taller-texto small'],
};

let fallas = 0;
let casos = 0;
const ver = (bien, texto) => {
  casos++;
  if (!bien) {
    fallas++;
    console.log('✗', texto);
  }
};

for (const [fila, renglones] of Object.entries(FILAS)) {
  const p = props.get(fila) || {};
  ver(/^\d+px$/.test(p.height || ''), `${fila}: le falta un alto fijo (height en px), tiene "${p.height}"`);
  ver(!p['min-height'] || p['min-height'] === '0' || parseFloat(p['min-height']) <= parseFloat(p.height), `${fila}: min-height (${p['min-height']}) más alto que height`);
  for (const r of renglones) {
    const q = props.get(r) || {};
    ver(q['white-space'] === 'nowrap' && q['text-overflow'] === 'ellipsis', `${r}: tiene que ir en un renglón, cortado con "…"`);
  }
}

// El aviso de la tarjeta del auto va debajo de la patente, no como tercer renglón.
const inicio = app.indexOf('function filaAuto(');
const filaAuto = app.slice(inicio, app.indexOf('\n}\n', inicio));
const textos = filaAuto.slice(filaAuto.indexOf("'auto-textos'"), filaAuto.indexOf("'auto-der'"));
ver(filaAuto.includes("'auto-der'") && !textos.includes("h('em'"), 'filaAuto: el aviso tiene que ir en .auto-der, debajo de la patente');

// La patente: el texto no se sale del recuadro aunque tenga letras anchas (M, W).
const datos = new Map();
globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k) };
globalThis.addEventListener ??= () => {};
const { angostar } = await import(pathToFileURL(`${raiz}/js/ui.js`).href);
const escala = (t) => Number(angostar(t)?.match(/scaleX\(([\d.]+)\)/)?.[1] ?? 1);
for (const t of ['AB 123 CD', 'AA 999 ZZ', 'AG 777 LL']) ver(escala(t) === 1, `patente ${t}: entra sin angostar (dio ${escala(t)})`);
for (const t of ['AH 888 MM', 'WW 888 WW', 'MM 000 MM', 'HN 888 NH']) ver(escala(t) < 1 && escala(t) > 0.75, `patente ${t}: se angosta para entrar (dio ${escala(t)})`);

console.log(fallas ? `${fallas} de ${casos} fallaron` : `✓ ${casos} chequeos: las filas guardan su alto`);
process.exit(fallas ? 1 : 0);
