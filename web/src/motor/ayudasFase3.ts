import type { EstadoModelo, Punto } from '../tipos'

type Detector = { estado: EstadoModelo; progreso: number; mensaje: string }

/** Une el estado de dos detectores (por ejemplo cara + manos) para mostrarlo en EstadoEscena. */
export function combinarDetectores(...detectores: Detector[]): Detector {
  const conError = detectores.find((d) => d.estado === 'error')
  if (conError) return conError
  if (detectores.every((d) => d.estado === 'listo')) return { estado: 'listo', progreso: 100, mensaje: '' }
  const pendiente = detectores.find((d) => d.estado !== 'listo')!
  const progreso = Math.round(
    detectores.reduce((suma, d) => suma + (d.estado === 'listo' ? 100 : d.progreso), 0) / detectores.length,
  )
  return {
    estado: detectores.some((d) => d.estado === 'cargando') ? 'cargando' : 'inicial',
    progreso,
    mensaje: pendiente.mensaje,
  }
}

/** Puntero de la mano con el anillo de progreso de los botones. */
export function dibujarCursor(
  ctx: CanvasRenderingContext2D,
  p: Punto,
  progreso: number,
  escala: number,
  color: string,
  lleno = true,
) {
  if (progreso > 0) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 20 * escala, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progreso)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 4 * escala
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(p.x, p.y, 9 * escala, 0, Math.PI * 2)
  ctx.lineWidth = 2 * escala
  if (lleno) {
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.strokeStyle = color
  } else ctx.strokeStyle = '#fff'
  ctx.stroke()
}
