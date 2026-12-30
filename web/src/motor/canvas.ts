import { UNIONES } from './geometria'
import type { Punto } from '../tipos'

export function prepararCanvas(canvas: HTMLCanvasElement) {
  const ancho = Math.max(320, Math.round(canvas.clientWidth))
  const alto = Math.max(240, Math.round(canvas.clientHeight))
  if (canvas.width !== ancho || canvas.height !== alto) {
    canvas.width = ancho
    canvas.height = alto
  }
  return { ctx: canvas.getContext('2d')!, ancho, alto, escala: Math.min(ancho / 1280, alto / 720) }
}

export function dibujarVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  ancho: number,
  alto: number,
) {
  if (video.readyState < 2) {
    ctx.fillStyle = '#0e1320'
    ctx.fillRect(0, 0, ancho, alto)
    return
  }
  ctx.save()
  ctx.translate(ancho, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(video, 0, 0, ancho, alto)
  ctx.restore()
}

export function aPixeles(puntos: Punto[], ancho: number, alto: number) {
  return puntos.map((p) => ({ x: p.x * ancho, y: p.y * alto, z: p.z }))
}

export function dibujarEsqueleto(
  ctx: CanvasRenderingContext2D,
  puntos: Punto[],
  escala: number,
  color = 'rgba(235,238,246,.82)',
) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1, 2 * escala)
  ctx.lineCap = 'round'
  for (const [a, b] of UNIONES) {
    ctx.beginPath()
    ctx.moveTo(puntos[a].x, puntos[a].y)
    ctx.lineTo(puntos[b].x, puntos[b].y)
    ctx.stroke()
  }
  ctx.restore()
}

export function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radio = 16,
  color = 'rgba(8,11,20,.7)',
) {
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radio)
  ctx.fill()
  ctx.restore()
}

export function texto(
  ctx: CanvasRenderingContext2D,
  valor: string,
  x: number,
  y: number,
  tam: number,
  opciones: { color?: string; peso?: number; centro?: boolean } = {},
) {
  ctx.save()
  ctx.font = `${opciones.peso ?? 600} ${tam}px Inter, sans-serif`
  ctx.fillStyle = opciones.color ?? '#fff'
  ctx.textAlign = opciones.centro ? 'center' : 'left'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(0,0,0,.6)'
  ctx.shadowBlur = 5
  ctx.fillText(valor, x, y)
  ctx.restore()
}
