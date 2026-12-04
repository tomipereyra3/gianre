// Lee styles.css y devuelve, por cada selector, sus propiedades (la última declarada gana).
// Incluye las reglas de adentro de @media. Lo usan pruebas/aplastados.mjs y pruebas/alturas.mjs.
import { readFileSync } from 'node:fs';

export function leerCss(raiz = process.cwd()) {
  const css = readFileSync(`${raiz}/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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
  return props;
}
