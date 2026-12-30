/// <reference lib="webworker" />
// Detectores de MediaPipe distintos al de manos: cuerpo, cara, silueta (fondo) y objeto (recortar).
// Todos devuelven coordenadas ya en ESPEJO (x = 1 - x), igual que la imagen que se ve en pantalla.
import {
  FaceLandmarker,
  FilesetResolver,
  ImageSegmenter,
  InteractiveSegmenter,
  PoseLandmarker,
} from '@mediapipe/tasks-vision'
import type { TareaVision } from '../tipos'
import { cargarVision } from './cargarVision'

const BASE = 'https://storage.googleapis.com/mediapipe-models'
const MODELOS: Record<TareaVision, { url: string; nombre: string }> = {
  postura: {
    url: `${BASE}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`,
    nombre: 'el detector del cuerpo',
  },
  cara: {
    url: `${BASE}/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`,
    nombre: 'el detector de caras',
  },
  segmento: {
    url: `${BASE}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`,
    nombre: 'el separador de fondo',
  },
  interactivo: {
    url: `${BASE}/interactive_segmenter/magic_touch/float32/latest/magic_touch.tflite`,
    nombre: 'el recortador de objetos',
  },
}

type Detector = PoseLandmarker | FaceLandmarker | ImageSegmenter | InteractiveSegmenter
let tarea: TareaVision = 'postura'
let detector: Detector | null = null
let ocupado = false

async function descargar(url: string, nombre: string) {
  const respuesta = await fetch(url)
  if (!respuesta.ok) throw new Error(`No se pudo descargar ${nombre} (${respuesta.status})`)
  const total = Number(respuesta.headers.get('content-length')) || 0
  if (!respuesta.body) return new Uint8Array(await respuesta.arrayBuffer())
  const lector = respuesta.body.getReader()
  const partes: Uint8Array[] = []
  let recibido = 0
  while (true) {
    const { done, value } = await lector.read()
    if (done) break
    partes.push(value)
    recibido += value.length
    const porcentaje = total ? 15 + Math.round((recibido / total) * 70) : 45
    postMessage({ tipo: 'progreso', porcentaje, texto: `Descargando ${nombre}` })
  }
  const datos = new Uint8Array(recibido)
  let posicion = 0
  for (const parte of partes) {
    datos.set(parte, posicion)
    posicion += parte.length
  }
  return datos
}

async function crear(
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  modelo: Uint8Array,
  delegate: 'GPU' | 'CPU',
) {
  const baseOptions = { modelAssetBuffer: modelo, delegate }
  if (tarea === 'postura')
    return PoseLandmarker.createFromOptions(vision, { baseOptions, runningMode: 'VIDEO', numPoses: 1 })
  if (tarea === 'cara')
    return FaceLandmarker.createFromOptions(vision, {
      baseOptions,
      runningMode: 'VIDEO',
      numFaces: 4,
      outputFaceBlendshapes: true,
    })
  if (tarea === 'segmento')
    return ImageSegmenter.createFromOptions(vision, {
      baseOptions,
      runningMode: 'VIDEO',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    })
  return InteractiveSegmenter.createFromOptions(vision, { baseOptions })
}

/** Modo lazo del recortador (BrushMode.LASSO en MediaPipe; el enum no se exporta). */
const LAZO = 3
const POSITIVO = 1

async function iniciar(nueva: TareaVision) {
  tarea = nueva
  const { url, nombre } = MODELOS[tarea]
  postMessage({ tipo: 'progreso', porcentaje: 8, texto: 'Preparando MediaPipe' })
  const vision = await cargarVision()
  const modelo = await descargar(url, nombre)
  try {
    detector = await crear(vision, modelo, 'GPU')
    postMessage({ tipo: 'listo', delegado: 'GPU' })
  } catch {
    postMessage({ tipo: 'progreso', porcentaje: 90, texto: 'GPU no disponible; usando CPU' })
    detector = await crear(vision, modelo, 'CPU')
    postMessage({ tipo: 'listo', delegado: 'CPU' })
  }
}

/** Copia una mascara de confianza y la voltea en horizontal para que coincida con la imagen en espejo. */
function mascaraEnEspejo(datos: Float32Array, ancho: number, alto: number) {
  const salida = new Float32Array(ancho * alto)
  for (let y = 0; y < alto; y++) {
    const fila = y * ancho
    for (let x = 0; x < ancho; x++) salida[fila + x] = datos[fila + ancho - 1 - x]
  }
  return salida
}

function detectar(imagen: ImageBitmap, tiempo: number, lazo?: { x: number; y: number }[]) {
  if (tarea === 'postura') {
    const r = (detector as PoseLandmarker).detectForVideo(imagen, tiempo)
    const marcas = r.landmarks[0]
    return {
      postura: marcas ? marcas.map((m) => ({ x: 1 - m.x, y: m.y, z: m.z, v: m.visibility ?? 1 })) : null,
    }
  }
  if (tarea === 'cara') {
    const r = (detector as FaceLandmarker).detectForVideo(imagen, tiempo)
    return {
      caras: r.faceLandmarks.map((marcas, i) => {
        const formas = r.faceBlendshapes[i]?.categories ?? []
        const valor = (nombre: string) => formas.find((c) => c.categoryName === nombre)?.score ?? 0
        return {
          puntos: marcas.map((m) => ({ x: 1 - m.x, y: m.y, z: m.z })),
          sonrisa: (valor('mouthSmileLeft') + valor('mouthSmileRight')) / 2,
          bocaAbierta: valor('jawOpen'),
        }
      }),
    }
  }
  if (tarea === 'interactivo') {
    // Recortar: el objeto que queda dentro del lazo dibujado (puntos 0..1 de la imagen en espejo)
    if (!lazo || lazo.length < 3) return { mascara: null }
    const recortador = detector as InteractiveSegmenter
    recortador.setImage(imagen)
    const puntos = lazo.map((p) => ({ x: 1 - p.x, y: p.y }))
    const centro = {
      x: puntos.reduce((s, p) => s + p.x, 0) / puntos.length,
      y: puntos.reduce((s, p) => s + p.y, 0) / puntos.length,
    }
    // Lazo + toque positivo en el centro (entrada nativa de magic_touch)
    const mascara = recortador.segment([
      { brushMode: LAZO as never, point: puntos, isCompleted: true },
      { brushMode: POSITIVO as never, point: [centro], isCompleted: true },
    ])
    const datos = mascaraEnEspejo(mascara.getAsFloat32Array(), mascara.width, mascara.height)
    const resultado = { datos, ancho: mascara.width, alto: mascara.height }
    mascara.close()
    return { mascara: resultado }
  }
  const r = (detector as ImageSegmenter).segmentForVideo(imagen, tiempo)
  // El selfie_segmenter puede dar 1 mascara (persona) o 2 (fondo, persona): la ultima es la de interes
  const mascaras = r.confidenceMasks ?? []
  const mascara = mascaras[mascaras.length - 1]
  let resultado = null
  if (mascara) {
    const datos = mascaraEnEspejo(mascara.getAsFloat32Array(), mascara.width, mascara.height)
    resultado = { datos, ancho: mascara.width, alto: mascara.height }
  }
  r.close()
  return { mascara: resultado }
}

self.onmessage = async (evento: MessageEvent) => {
  const mensaje = evento.data
  if (mensaje.tipo === 'iniciar') {
    try {
      await iniciar(mensaje.tarea)
    } catch (error) {
      postMessage({ tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) })
    }
    return
  }
  if (mensaje.tipo === 'detectar' && detector && !ocupado) {
    ocupado = true
    const imagen = mensaje.imagen as ImageBitmap
    try {
      const datos = detectar(imagen, mensaje.tiempo, mensaje.extra)
      const transferir = 'mascara' in datos && datos.mascara ? [datos.mascara.datos.buffer] : []
      postMessage({ tipo: 'resultado', id: mensaje.id, ...datos }, { transfer: transferir })
    } catch (error) {
      postMessage({
        tipo: 'errorDeteccion',
        id: mensaje.id,
        mensaje: error instanceof Error ? error.message : String(error),
      })
    } finally {
      imagen.close()
      ocupado = false
      postMessage({ tipo: 'libre' })
    }
  }
}
