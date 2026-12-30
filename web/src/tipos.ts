export type Punto = { x: number; y: number; z?: number }

export type ManoDetectada = {
  clave: string
  lado: 'Right' | 'Left'
  puntos: Punto[]
}

export type EstadoCamara =
  'inicial' | 'solicitando' | 'lista' | 'denegada' | 'ocupada' | 'sin-camara' | 'incompatible' | 'error'

export type EstadoModelo = 'inicial' | 'cargando' | 'listo' | 'error'

/** Detectores de vision.worker.ts (las manos tienen su propio detector). */
export type TareaVision = 'postura' | 'cara' | 'segmento' | 'interactivo'

/** 33 puntos del cuerpo en coordenadas 0..1 ya en espejo; v = visibilidad 0..1. */
export type PuntoPostura = Punto & { v: number }

/** 478 puntos de la cara (0..1, en espejo) y gestos de 0 a 1. */
export type CaraDetectada = { puntos: Punto[]; sonrisa: number; bocaAbierta: number }

/** Mascara de confianza 0..1 (fila por fila, ya en espejo). */
export type Mascara = { datos: Float32Array; ancho: number; alto: number }

export type ResultadoVision = {
  postura?: PuntoPostura[] | null
  caras?: CaraDetectada[]
  mascara?: Mascara | null
}

export type Modo = {
  ruta: string
  titulo: string
  descripcion: string
  color: string
  icono: string
  fase: 1 | 2 | 3
  pantallaGrande?: boolean
}
