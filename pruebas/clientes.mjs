// Pruebas de clientes y del aviso de la lista.
import { pathToFileURL } from 'node:url';

// Uso: node pruebas/clientes.mjs  (desde la carpeta del proyecto)
const RAIZ = process.argv[2] || process.cwd();
const datos = new Map();
globalThis.localStorage = {
  getItem: (k) => datos.get(k) ?? null,
  setItem: (k, v) => datos.set(k, String(v)),
  removeItem: (k) => datos.delete(k),
};
const S = await import(pathToFileURL(`${RAIZ}/js/store.js`).href);

let fallas = 0;
let casos = 0;
const ver = (bien, texto) => {
  casos++;
  if (!bien) {
    fallas++;
    console.log('✗', texto);
  }
};

S.db.clientes = [];
S.db.autos = [];
S.db.diagnosticos = [];

// Dos "Nico" sin teléfono no se juntan: son dos clientes.
const a = S.clientePara({ nombre: 'Nico' });
const b = S.clientePara({ nombre: 'nico' });
ver(a && b && a.id !== b.id, 'dos Nico sin teléfono quedan separados');
ver(S.clientesConNombre('NICO').length === 2, 'se encuentran los dos Nico para preguntar cuál');

// Con el mismo WhatsApp sí es la misma persona.
const c = S.clientePara({ nombre: 'Lucía', telefono: '351 555 0101' });
const d = S.clientePara({ nombre: 'Lu', telefono: '3515550101' });
ver(c.id === d.id, 'el mismo WhatsApp es el mismo cliente');

// El mismo email también.
const e = S.clientePara({ nombre: 'Carlos', email: 'carlos@ejemplo.com' });
const f = S.clientePara({ nombre: 'Carlitos', email: 'CARLOS@ejemplo.com' });
ver(e.id === f.id, 'el mismo email es el mismo cliente');

// Uno nuevo a propósito, aunque haya otro con el mismo nombre.
const g = S.clienteNuevo({ nombre: 'Nico' });
ver(g.id !== a.id && S.clientesConNombre('Nico').length === 3, 'Otro Nico crea uno nuevo');

// El aviso de la lista.
const DIA = 864e5;
const auto = S.crearAuto({ patente: 'AB123CD', modelo: 'Gol', clienteId: a.id });
const diag = S.nuevoDiag(auto.id);
diag.items.push({ id: 'i1', texto: 'Frenos', estado: 'urgente', precio: 1000, resultado: null, resultadoFecha: null });
diag.items.push({ id: 'i2', texto: 'Aceite', estado: 'pronto', precio: 500, resultado: null, resultadoFecha: null });
diag.items.push({ id: 'i3', texto: 'Batería', estado: 'bien', precio: null, resultado: null, resultadoFecha: null });
ver(S.avisoAuto(auto.id)?.texto === 'Diagnóstico sin enviar', 'sin enviar: "Diagnóstico sin enviar"');
diag.enviado = Date.now() - 2 * DIA;
ver(S.avisoAuto(auto.id)?.texto === '2 fallas sin reparar', `enviado hace 2 días: "2 fallas sin reparar" (dio ${S.avisoAuto(auto.id)?.texto})`);
diag.enviado = Date.now() - 8 * DIA;
diag.fecha = Date.now() - 8 * DIA;
ver(S.avisoAuto(auto.id) === null, 'enviado hace 8 días y sin arreglar: sin aviso');
diag.items[0].resultado = 'hecho';
diag.items[0].resultadoFecha = Date.now() - DIA;
ver(S.avisoAuto(auto.id)?.texto === '1 falla sin reparar', `arreglaron algo ayer: "1 falla sin reparar" (dio ${S.avisoAuto(auto.id)?.texto})`);
diag.items[1].resultado = 'hecho';
diag.items[1].resultadoFecha = Date.now();
ver(S.avisoAuto(auto.id) === null, 'todo arreglado: sin aviso');

console.log(`${casos - fallas} de ${casos} bien`);
process.exit(fallas ? 1 : 0);
