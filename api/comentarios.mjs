// Comentarios anónimos. Solo se pueden leer (GET) y añadir (POST): no hay forma de editarlos ni borrarlos.
// Cada visitante recibe un id fijo ("anonimo1234") que el servidor guarda en una cookie.
// Los datos se guardan en Redis (Upstash, desde el Marketplace de Vercel).

const URL_REDIS = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const TOKEN_REDIS = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN

const CLAVE_COMENTARIOS = 'comentarios'
const CLAVE_IDS = 'comentarios:ids'
const MAX_LONGITUD = 500
const MAX_MOSTRADOS = 200
const ESPERA_SEGUNDOS = 10 // tiempo mínimo entre comentarios de la misma persona
const UN_ANO = 60 * 60 * 24 * 365

// Sin Redis configurado (solo en local) se usa memoria para poder probar
const memoria = { lista: [], ids: new Set(), esperas: new Map() }

async function redis(...comando) {
  if (!URL_REDIS || !TOKEN_REDIS) {
    if (process.env.VERCEL) throw new Error('Falta conectar la base de datos Redis en Vercel')
    return enMemoria(comando)
  }
  const r = await fetch(URL_REDIS, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN_REDIS}` },
    body: JSON.stringify(comando),
  })
  const datos = await r.json()
  if (datos.error) throw new Error(datos.error)
  return datos.result
}

function enMemoria([cmd, clave, valor]) {
  switch (cmd) {
    case 'LRANGE':
      return memoria.lista.slice(Number(valor))
    case 'RPUSH':
      return memoria.lista.push(valor)
    case 'SADD':
      return memoria.ids.has(valor) ? 0 : (memoria.ids.add(valor), 1)
    case 'SET': // SET clave 1 NX EX segundos
      if ((memoria.esperas.get(clave) ?? 0) > Date.now()) return null
      memoria.esperas.set(clave, Date.now() + ESPERA_SEGUNDOS * 1000)
      return 'OK'
  }
}

const leerCookie = (request, nombre) =>
  request.headers
    .get('cookie')
    ?.split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === nombre)?.[1]

// Devuelve el id del visitante, o crea uno nuevo que no esté repetido
async function idVisitante(request) {
  const actual = leerCookie(request, 'anonimo')
  if (/^anonimo\d{4,}$/.test(actual ?? '')) return { id: actual, nuevo: false }
  for (let intento = 0; intento < 50; intento++) {
    const digitos = intento < 20 ? 4 : intento < 40 ? 5 : 6
    const id = `anonimo${Math.floor(10 ** (digitos - 1) + Math.random() * 9 * 10 ** (digitos - 1))}`
    if (await redis('SADD', CLAVE_IDS, id)) return { id, nuevo: true }
  }
  throw new Error('No se pudo crear un id anónimo')
}

function responder(datos, estado, visitante) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  if (visitante.nuevo) {
    const segura = process.env.VERCEL ? '; Secure' : ''
    headers['Set-Cookie'] = `anonimo=${visitante.id}; Path=/; Max-Age=${UN_ANO}; HttpOnly; SameSite=Lax${segura}`
  }
  return new Response(JSON.stringify(datos), { status: estado, headers })
}

const error = (mensaje, estado = 500) =>
  new Response(JSON.stringify({ error: mensaje }), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })

export async function GET(request) {
  try {
    const visitante = await idVisitante(request)
    const lista = (await redis('LRANGE', CLAVE_COMENTARIOS, String(-MAX_MOSTRADOS), '-1')).map((c) => JSON.parse(c))
    return responder({ yo: visitante.id, comentarios: lista }, 200, visitante)
  } catch (e) {
    return error(e.message)
  }
}

export async function POST(request) {
  try {
    const visitante = await idVisitante(request)
    const cuerpo = await request.json().catch(() => ({}))
    const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim() : ''
    if (!texto) return error('El comentario está vacío', 400)
    if (texto.length > MAX_LONGITUD) return error(`Máximo ${MAX_LONGITUD} caracteres`, 400)

    const libre = await redis('SET', `comentarios:espera:${visitante.id}`, '1', 'NX', 'EX', String(ESPERA_SEGUNDOS))
    if (!libre) return error(`Espera ${ESPERA_SEGUNDOS} segundos entre comentarios`, 429)

    const comentario = { id: crypto.randomUUID(), autor: visitante.id, texto, fecha: Date.now() }
    await redis('RPUSH', CLAVE_COMENTARIOS, JSON.stringify(comentario))
    return responder({ yo: visitante.id, comentario }, 201, visitante)
  } catch (e) {
    return error(e.message)
  }
}
