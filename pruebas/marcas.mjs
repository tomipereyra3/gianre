// Pruebas de las marcas: cómo se dicen, modelos sueltos y errores comunes.
import { pathToFileURL } from 'node:url';

// Uso: node pruebas/marcas.mjs  (desde la carpeta del proyecto)
const RAIZ = process.argv[2] || process.cwd();
const datos = new Map();
globalThis.localStorage = {
  getItem: (k) => datos.get(k) ?? null,
  setItem: (k, v) => datos.set(k, String(v)),
  removeItem: (k) => datos.delete(k),
};
const S = await import(pathToFileURL(`${RAIZ}/js/store.js`).href);
const { MARCAS } = await import(pathToFileURL(`${RAIZ}/js/marcas.js`).href);

let fallas = 0;
const ver = (bien, texto) => {
  if (!bien) fallas++;
  if (!bien) console.log('✗', texto);
};
const CASOS = {
  Volkswagen: ['Volkswagen Gol', 'VW Gol Trend', 'vw', 'Vw. Amarok', 'volks suran', 'Volsvagen Bora', 'bolsvagen gol', 'Volksvagen Golf', 'Wolkswagen Vento', 'Gol Trend', 'gol', 'Up!', 'T-Cross', 'T Cross', 'Amarok V6', 'Suran 1.6', 'Senda', 'Passat'],
  Renault: ['Renault Clio', 'reno 12', 'Renó Kangoo', 'Renol Logan', 'Reanult Duster', 'Kangoo', 'cangu', 'R12', 'r19', 'Sandero Stepway', 'Megane II', 'Mégane', 'Torino', 'Renault 12'],
  Chevrolet: ['Chevrolet Corsa', 'Chevy', 'chevi corsa', 'chebrolet onix', 'Corsa Classic', 'Cruze LT', 'S10', 's-10', 'Onix Plus', 'Celta'],
  Peugeot: ['Peugeot 208', 'peugot 206', 'pejo 207', 'peyo 504', '208', 'Peugeot 2008', '3008', 'Partner Patagonica', 'Peugeut 307', '504'],
  'Citroën': ['Citroen C3', 'Citroën C4 Cactus', 'citro berlingo', 'sitroen c4', 'C3', 'Berlingo', 'C4 Lounge', 'Xsara Picasso', '3CV'],
  Fiat: ['Fiat Cronos', 'fiat uno', 'Cronos', 'Palio Weekend', 'Siena', 'fitito', 'Fiat 600', 'Duna', 'Strada', 'Toro', 'Argo Drive'],
  Ford: ['Ford Fiesta', 'Ford Ka', 'ka', 'Ranger', 'Falcon', 'F100', 'F-100', 'eco sport', 'Ecosport', 'Fort Focus', 'Focus III'],
  Toyota: ['Toyota Hilux', 'hilux', 'toyo corolla', 'tollota etios', 'SW4', 'Corolla Cross', 'RAV4'],
  Jeep: ['Jeep Renegade', 'yip compass', 'Grand Cherokee', 'Renegade'],
  Nissan: ['Nissan Versa', 'nisan march', 'Frontier', 'kiks', 'X-Trail', 'X Trail'],
  Honda: ['Honda Fit', 'onda civic', 'Civic', 'HR-V', 'HRV', 'Honda City'],
  Hyundai: ['Hyundai Tucson', 'hunday i30', 'yundai creta', 'Santa Fe', 'H1'],
  RAM: ['RAM 1500', 'Dodge Ram', 'Rampage'],
  Kia: ['Kia Sportage', 'quia picanto', 'Cerato', 'Rio'],
  'Mercedes-Benz': ['Mercedes Benz C200', 'mercedez sprinter', 'MB Sprinter', 'merce', 'Sprinter 415', 'Vito', 'Mercedes-Benz'],
  BMW: ['BMW 320i', 'be eme ve', '320i', '118d', 'X1'],
  Audi: ['Audi A3', 'A4', 'audy q5'],
  Suzuki: ['Suzuki Fun', 'susuki swift', 'Grand Vitara', 'Fun'],
  Mitsubishi: ['mitsu l200', 'Mitsubishi Lancer', 'L200', 'mitsubichi'],
  Subaru: ['Subaru Impreza', 'Forester'],
  Chery: ['Chery Tiggo', 'cherry qq', 'Tiggo 5'],
  BYD: ['BYD Dolphin', 'Yuan Pro'],
  BAIC: ['BAIC X35', 'X25'],
  Haval: ['Haval H6', 'Jolion'],
  GWM: ['Great Wall Wingle', 'GWM Poer'],
  DS: ['DS 4', 'DS7'],
  MINI: ['Mini Cooper', 'Cooper S'],
  'Land Rover': ['Range Rover Evoque', 'land rover defender', 'Discovery'],
  'Alfa Romeo': ['Alfa Romeo Mito', 'alfa 147', 'Giulietta'],
  Volvo: ['Volvo XC60', 'bolbo'],
  Dodge: ['Dodge Journey', 'Journey'],
  Seat: ['Seat Ibiza', 'ibiza'],
  Daewoo: ['Daewoo Tico', 'lanos'],
};
let casos = 0;
for (const [marca, textos] of Object.entries(CASOS))
  for (const t of textos) {
    casos++;
    const m = S.marcaDe({ modelo: t });
    ver(m === marca, `"${t}" → ${m} (esperaba ${marca})`);
  }
// Lo que no se conoce queda como estaba, sin inventar una marca.
for (const [t, esperado] of [['', ''], ['Tractor azul', 'Tractor'], ['Zanella', 'Zanella'], ['Moto', 'Moto'], ['Trailer', 'Trailer'], ['Acoplado', 'Acoplado'], ['Utilitario', 'Utilitario']]) {
  casos++;
  const m = S.marcaDe({ modelo: t });
  ver(m === esperado, `"${t}" → ${m} (esperaba "${esperado}")`);
}
// Cada marca se reconoce por su nombre y por cada forma de decirla.
for (const m of MARCAS) {
  for (const t of [m.nombre, ...m.otros.split(', ').filter(Boolean)]) {
    casos++;
    const r = S.marcaDe({ modelo: t });
    ver(r === m.nombre, `forma "${t}" → ${r} (esperaba ${m.nombre})`);
  }
  for (const t of m.modelos.split(', ').filter(Boolean)) {
    casos++;
    const r = S.marcaDe({ modelo: `${m.nombre} ${t}` });
    ver(r === m.nombre, `"${m.nombre} ${t}" → ${r}`);
  }
}
// El buscador: da igual cómo se escriba la marca.
S.db.clientes = [];
S.db.autos = [
  { id: 'a', patente: 'AB123CD', modelo: 'Volkswagen Gol Trend', anio: '2016' },
  { id: 'b', patente: 'AC123CD', modelo: 'Gol', anio: '' },
  { id: 'c', patente: 'AD123CD', modelo: 'vw amarok', anio: '' },
  { id: 'd', patente: 'AE123CD', modelo: 'Reno Kangoo', anio: '' },
];
S.db.diagnosticos = [];
const busca = (q) => S.buscarAutos(q).map(({ a }) => a.id).sort().join('');
for (const [q, esperado] of [['vw', 'abc'], ['volkswagen', 'abc'], ['volks', 'abc'], ['vw gol', 'ab'], ['volkswagen amarok', 'c'], ['vw gol trend', 'a'], ['renault', 'd'], ['reno kangoo', 'd'], ['renault kangoo', 'd'], ['fiat', ''], ['gol', 'ab'], ['AE123', 'd']]) {
  casos++;
  ver(busca(q) === esperado, `buscar "${q}" → ${busca(q) || 'nada'} (esperaba ${esperado || 'nada'})`);
}
console.log(`${casos - fallas} de ${casos} bien`);
process.exit(fallas ? 1 : 0);
