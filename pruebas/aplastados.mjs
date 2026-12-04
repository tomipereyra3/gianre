// Que nada se aplaste: una caja en columna con alto limitado (max-height o scroll)
// tiene que dejar deslizar lo de adentro, no achicarlo. Si no, los botones de 48 quedan de 20.
// Uso: node pruebas/aplastados.mjs  (desde la carpeta del proyecto)
import { leerCss } from './css.mjs';

const props = leerCss(process.argv[2]);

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
