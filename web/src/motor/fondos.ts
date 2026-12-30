// Paisajes de fondo.py y composicion persona + fondo con la mascara del separador de fondo.
import type { Mascara } from '../tipos'

export const EFECTOS = ['Desenfoque', 'Playa', 'Espacio', 'Color', 'Invisible', 'Silueta']

function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = ancho
  c.height = alto
  return c
}

/** fondo_playa(): cielo degradado, sol, mar con olas, arena y nubes. */
export function fondoPlaya(ancho: number, alto: number) {
  const c = lienzo(ancho, alto),
    ctx = c.getContext('2d')!
  const e = ancho / 1280,
    cielo = alto * 0.62
  const degradado = ctx.createLinearGradient(0, 0, 0, cielo)
  degradado.addColorStop(0, 'rgb(110,190,255)')
  degradado.addColorStop(1, 'rgb(200,220,215)')
  ctx.fillStyle = degradado
  ctx.fillRect(0, 0, ancho, cielo)
  ctx.fillStyle = 'rgb(255,220,60)'
  ctx.beginPath()
  ctx.arc(ancho * 0.8, alto * 0.2, alto * 0.09, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgb(30,140,190)'
  ctx.fillRect(0, cielo, ancho, alto * 0.75 - cielo)
  ctx.strokeStyle = 'rgb(120,200,230)'
  ctx.lineWidth = 2 * e
  for (let x = 0; x < ancho; x += 40 * e) {
    ctx.beginPath()
    ctx.ellipse(x + 20 * e, cielo + 15 * e, 18 * e, 4 * e, 0, 0, Math.PI)
    ctx.stroke()
  }
  ctx.fillStyle = 'rgb(235,205,140)'
  ctx.fillRect(0, alto * 0.75, ancho, alto * 0.25)
  ctx.fillStyle = '#fff'
  for (const [cx, cy] of [
    [0.12, 0.3],
    [0.35, 0.18],
    [0.55, 0.32],
  ])
    for (const [dx, r] of [
      [-40, 30],
      [0, 42],
      [40, 30],
    ]) {
      ctx.beginPath()
      ctx.arc(ancho * cx + dx * e, alto * cy, r * e, 0, Math.PI * 2)
      ctx.fill()
    }
  return c
}

/** fondo_espacio(): degradado morado, 500 estrellas (siempre las mismas), planeta con anillo y luna. */
export function fondoEspacio(ancho: number, alto: number) {
  const c = lienzo(ancho, alto),
    ctx = c.getContext('2d')!
  const degradado = ctx.createLinearGradient(0, 0, 0, alto)
  degradado.addColorStop(0, 'rgb(20,10,40)')
  degradado.addColorStop(1, 'rgb(40,10,70)')
  ctx.fillStyle = degradado
  ctx.fillRect(0, 0, ancho, alto)
  let semilla = 7
  const azar = () => {
    semilla = (semilla + 0x6d2b79f5) | 0
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = 0; i < 500; i++) {
    const x = azar() * ancho,
      y = azar() * alto,
      b = Math.floor(120 + azar() * 136),
      r = 1 + Math.floor(azar() * 2)
    ctx.fillStyle = `rgb(${b},${b},${b})`
    ctx.beginPath()
    ctx.arc(x, y, r * Math.max(ancho / 1280, 0.6), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = 'rgb(230,140,90)'
  ctx.beginPath()
  ctx.arc(ancho * 0.18, alto * 0.75, alto * 0.16, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgb(240,210,180)'
  ctx.lineWidth = 3 * (ancho / 1280)
  ctx.beginPath()
  ctx.ellipse(ancho * 0.18, alto * 0.75, alto * 0.28, alto * 0.05, (-15 * Math.PI) / 180, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = 'rgb(210,200,200)'
  ctx.beginPath()
  ctx.arc(ancho * 0.85, alto * 0.22, alto * 0.07, 0, Math.PI * 2)
  ctx.fill()
  return c
}

/**
 * Pasa la mascara de confianza (0..1) a un lienzo blanco con transparencia.
 * umbral: desde que confianza se considera persona; el borde se suaviza +-0,12 alrededor.
 */
export function mascaraALienzo(mascara: Mascara, destino: HTMLCanvasElement, umbral: number) {
  if (destino.width !== mascara.ancho || destino.height !== mascara.alto) {
    destino.width = mascara.ancho
    destino.height = mascara.alto
  }
  const ctx = destino.getContext('2d')!
  const imagen = ctx.createImageData(mascara.ancho, mascara.alto)
  const px = imagen.data,
    datos = mascara.datos
  const bajo = umbral - 0.12,
    rango = 0.24
  for (let i = 0; i < datos.length; i++) {
    let t = (datos[i] - bajo) / rango
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const j = i * 4
    px[j] = px[j + 1] = px[j + 2] = 255
    px[j + 3] = t * t * (3 - 2 * t) * 255
  }
  ctx.putImageData(imagen, 0, 0)
}

/** Desenfoque barato que funciona en todos los navegadores: reducir mucho y volver a ampliar. */
export function dibujarDesenfocado(
  ctx: CanvasRenderingContext2D,
  fuente: CanvasImageSource,
  chico: HTMLCanvasElement,
  ancho: number,
  alto: number,
) {
  const w = Math.max(8, Math.round(ancho / 14)),
    h = Math.max(6, Math.round(alto / 14))
  if (chico.width !== w || chico.height !== h) {
    chico.width = w
    chico.height = h
  }
  const c = chico.getContext('2d')!
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  c.drawImage(fuente, 0, 0, w, h)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(chico, 0, 0, ancho, alto)
  ctx.restore()
}
