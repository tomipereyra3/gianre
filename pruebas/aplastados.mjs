// Que nada se aplaste: una caja en columna con alto limitado (max-height o scroll)
// tiene que dejar deslizar lo de adentro, no achicarlo. Si no, los botones de 48 quedan de 20.
// Uso: node pruebas/aplastados.mjs  (desde la carpeta del proyecto)
import { readFileSync } from 'node:fs';

const RAIZ = process.argv[2] || process.cwd();
const css = readFileSync(`${RAIZ}/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Todas las reglas, también las de adentro de @media.
const reglas = [];
(function leer(s) {
  let i = 0;
  while (i < s.length) {
    const j = s.indexOf('{', i);
    if (j < 0) break;
    const sel = s.slice(i, j).trim();
    let d = 1;
    let k = j + 1;
    while (d && k < s.length) {
      if (s[k] === '{') d++;
      else if (s[k] === '}') d--;
      k++;
    }
    const cuerpo = s.slice(j + 1, k - 1);
    if (/^@(media|supports|layer)/.test(sel)) leer(cuerpo);
    else if (!sel.startsWith('@')) reglas.push([sel, cuerpo]);
    i = k;
  }
})(css);

const props = new Map();
for (const [sel, cuerpo] of reglas)
  for (const s of sel.split(',').map((x) => x.trim().replace(/\s+/g, ' '))) {
    const p = props.get(s) || {};
    for (const m of cuerpo.matchAll(/([a-z-]+)\s*:\s*([^;]+)/g)) p[m[1]] = m[2].trim();
    props.set(s, p);
  }

let fallas = 0;
let casos = 0;
for (const [sel, p] of props) {
  const columna = /column/.test(p['flex-direction'] || '');
  const limitada = 'max-height' in p || /auto|scroll/.test(p.overflow || p['overflow-y'] || '');
  if (!columna || !limitada || sel.includes('>')) continue;
  casos++;
  const hijos = props.get(`${sel} > *`);
  if (hijos?.['flex-shrink'] !== '0') {
    fallas++;
    console.log(`✗ ${sel}: es una columna con alto limitado y le falta "${sel} > * { flex-shrink: 0 }"`);
  }
}

console.log(fallas ? `${fallas} de ${casos} cajas se pueden aplastar` : `✓ ${casos} cajas en columna con alto limitado, ninguna se aplasta`);
process.exit(fallas ? 1 : 0);
