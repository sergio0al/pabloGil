// Comentarios anónimos: cada visitante tiene su id (anonimo1234). No se pueden editar ni eliminar.
const API = '/api/comentarios'
const form = document.getElementById('form-comentario')
const texto = document.getElementById('texto-comentario')
const estado = document.getElementById('estado-comentario')
const lista = document.getElementById('lista-comentarios')
const miId = document.getElementById('mi-id')
const boton = form.querySelector('button')

const formatearFecha = (ms) =>
  new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

function pintar(comentarios, yo) {
  lista.replaceChildren()
  if (!comentarios.length) {
    const vacio = document.createElement('li')
    vacio.className = 'vacio'
    vacio.textContent = 'Todavía no hay comentarios. ¡Sé el primero!'
    lista.append(vacio)
    return
  }
  for (const c of [...comentarios].reverse()) {
    const li = document.createElement('li')
    const cabecera = document.createElement('div')
    cabecera.className = 'cabecera'
    const autor = document.createElement('strong')
    autor.textContent = c.autor + (c.autor === yo ? ' (tú)' : '')
    const fecha = document.createElement('span')
    fecha.textContent = formatearFecha(c.fecha)
    cabecera.append(autor, fecha)
    const cuerpo = document.createElement('p')
    cuerpo.textContent = c.texto // textContent: el texto nunca se interpreta como HTML
    li.append(cabecera, cuerpo)
    lista.append(li)
  }
}

let comentarios = []
let yo = ''

async function cargar() {
  try {
    const r = await fetch(API)
    const datos = await r.json()
    if (!r.ok) throw new Error(datos.error)
    comentarios = datos.comentarios
    yo = datos.yo
    miId.textContent = yo
    pintar(comentarios, yo)
  } catch (e) {
    estado.textContent = 'No se pudieron cargar los comentarios'
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (!texto.value.trim()) return
  boton.disabled = true
  estado.textContent = 'Enviando...'
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: texto.value }),
    })
    const datos = await r.json()
    if (!r.ok) throw new Error(datos.error)
    comentarios.push(datos.comentario)
    yo = datos.yo
    miId.textContent = yo
    pintar(comentarios, yo)
    texto.value = ''
    estado.textContent = ''
  } catch (err) {
    estado.textContent = err.message || 'No se pudo enviar'
  } finally {
    boton.disabled = false
  }
})

cargar()
