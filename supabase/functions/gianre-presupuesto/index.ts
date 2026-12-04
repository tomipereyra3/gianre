// Presupuestos en PDF para mandar por WhatsApp con un link.
// POST (cuerpo: el PDF, encabezado x-gianre-clave) → lo guarda y devuelve { id }.
// GET ?id=…                                       → devuelve el PDF para verlo.
// El id es largo y al azar: solo lo abre quien tiene el link.

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SERVIDOR = { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}` };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-gianre-clave, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (x: unknown, status = 200) =>
  new Response(JSON.stringify(x), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const noEsta = () => new Response('No encontrado', { status: 404, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const ID_VALIDO = /^[A-Za-z0-9]{20,40}$/;
const MAXIMO = 8 * 1024 * 1024;

function nuevoId(largo = 24) {
  const azar = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(azar, (b) => LETRAS[b % LETRAS.length]).join('');
}

async function tallerDe(clave: string) {
  const r = await fetch(`${URL_SB}/rest/v1/rpc/gianre_presupuesto_taller`, {
    method: 'POST',
    headers: { ...SERVIDOR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_clave: clave }),
  });
  if (!r.ok) return null;
  return (await r.json()) || null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!ID_VALIDO.test(id)) return noEsta();
    const r = await fetch(`${URL_SB}/storage/v1/object/presupuestos/${id}.pdf`, { headers: SERVIDOR });
    if (!r.ok) return noEsta();
    return new Response(r.body, {
      headers: {
        ...CORS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="Presupuesto.pdf"',
        'Cache-Control': 'private, max-age=3600',
        'X-Robots-Tag': 'noindex',
      },
    });
  }

  if (req.method === 'POST') {
    const clave = req.headers.get('x-gianre-clave') || '';
    if (!clave || !(await tallerDe(clave))) return json({ error: 'no autorizado' }, 403);
    const pdf = new Uint8Array(await req.arrayBuffer());
    const esPdf = pdf.length > 100 && String.fromCharCode(...pdf.slice(0, 5)) === '%PDF-';
    if (!esPdf || pdf.length > MAXIMO) return json({ error: 'no es un PDF' }, 400);
    const id = nuevoId();
    const r = await fetch(`${URL_SB}/storage/v1/object/presupuestos/${id}.pdf`, {
      method: 'POST',
      headers: { ...SERVIDOR, 'Content-Type': 'application/pdf', 'x-upsert': 'false' },
      body: pdf,
    });
    if (!r.ok) return json({ error: 'no se pudo guardar' }, 500);
    return json({ id });
  }

  return json({ error: 'método no permitido' }, 405);
});
