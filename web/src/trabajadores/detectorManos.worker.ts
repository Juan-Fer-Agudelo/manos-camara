/// <reference lib="webworker" />
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'
const MODELO = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task'
let detector: HandLandmarker | null = null
let ocupado = false

async function descargarModelo() {
  const respuesta = await fetch(MODELO)
  if (!respuesta.ok) throw new Error(`No se pudo descargar el modelo (${respuesta.status})`)
  const total = Number(respuesta.headers.get('content-length')) || 0
  if (!respuesta.body) return new Uint8Array(await respuesta.arrayBuffer())
  const lector = respuesta.body.getReader()
  const partes: Uint8Array[] = []
  let recibido = 0
  while (true) {
    const { done, value } = await lector.read()
    if (done) break
    partes.push(value); recibido += value.length
    const porcentaje = total ? 15 + Math.round(recibido / total * 70) : 45
    postMessage({ tipo: 'progreso', porcentaje, texto: 'Descargando el detector de manos' })
  }
  const datos = new Uint8Array(recibido)
  let posicion = 0
  for (const parte of partes) { datos.set(parte, posicion); posicion += parte.length }
  return datos
}

async function crearDetector(numManos: number) {
  postMessage({ tipo: 'progreso', porcentaje: 8, texto: 'Preparando MediaPipe' })
  const vision = await FilesetResolver.forVisionTasks(WASM)
  const modelo = await descargarModelo()
  const opciones = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetBuffer: modelo, delegate }, runningMode: 'VIDEO' as const, numHands: numManos,
  })
  try {
    detector = await HandLandmarker.createFromOptions(vision, opciones('GPU'))
    postMessage({ tipo: 'listo', delegado: 'GPU' })
  } catch {
    postMessage({ tipo: 'progreso', porcentaje: 90, texto: 'GPU no disponible; usando CPU' })
    detector = await HandLandmarker.createFromOptions(vision, opciones('CPU'))
    postMessage({ tipo: 'listo', delegado: 'CPU' })
  }
}
self.onmessage = async (evento: MessageEvent) => {
  const mensaje = evento.data
  if (mensaje.tipo === 'iniciar') {
    try { await crearDetector(mensaje.numManos ?? 2) }
    catch (error) { postMessage({ tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) }) }
    return
  }
  if (mensaje.tipo === 'detectar' && detector && !ocupado) {
    ocupado = true
    const imagen = mensaje.imagen as ImageBitmap
    try {
      const resultado = detector.detectForVideo(imagen, mensaje.tiempo)
      const vistas = new Set<string>()
      const manos = resultado.landmarks.map((puntos, indice) => {
        const original = resultado.handednesses[indice]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right'
        const lado = original === 'Left' ? 'Right' : 'Left'
        let clave = lado
        if (vistas.has(clave)) clave += String(indice)
        vistas.add(clave)
        return { clave, lado, puntos: puntos.map(({ x, y, z }) => ({ x: 1 - x, y, z })) }
      })
      postMessage({ tipo: 'resultado', manos, tiempoVideo: mensaje.tiempoVideo })
    } catch (error) {
      postMessage({ tipo: 'errorDeteccion', mensaje: error instanceof Error ? error.message : String(error) })
    } finally {
      imagen.close(); ocupado = false; postMessage({ tipo: 'libre' })
    }
  }
}
