export type Punto = { x: number; y: number; z?: number }

export type ManoDetectada = {
  clave: string
  lado: 'Right' | 'Left'
  puntos: Punto[]
}

export type EstadoCamara =
  | 'inicial'
  | 'solicitando'
  | 'lista'
  | 'denegada'
  | 'ocupada'
  | 'sin-camara'
  | 'incompatible'
  | 'error'

export type EstadoModelo = 'inicial' | 'cargando' | 'listo' | 'error'

export type Modo = {
  ruta: string
  titulo: string
  descripcion: string
  color: string
  icono: string
  fase: 1 | 2 | 3
  pantallaGrande?: boolean
}