// Filtros de caras.py. Las medidas son las mismas (fracciones del ancho w y alto h de la cara),
// pero la caja sale de los 478 puntos del FaceLandmarker y gira con la cabeza.
import type { CaraDetectada } from '../tipos'

export const FILTROS = ['Recuadro', 'Lentes', 'Sombrero', 'Bigote', 'Corona', 'Payaso', 'Gato', 'Pixelar']

const NEGRO = 'rgb(25,25,25)',
  ROJO = 'rgb(220,40,40)',
  DORADO = 'rgb(245,190,30)'

/** Cara seguida entre detecciones, con la posicion suavizada (como la clase Cara de Python). */
export type CaraSeguida = {
  cx: number
  cy: number
  w: number
  h: number
  angulo: number
  perdida: number
  sonrisa: number
}

type Medida = Omit<CaraSeguida, 'perdida' | 'sonrisa'> & { sonriendo: boolean }

/** Caja de la cara: de la frente (10) a la barbilla (152) y de mejilla (234) a mejilla (454). */
export function medirCara(cara: CaraDetectada, ancho: number, alto: number): Medida {
  const p = (i: number) => ({ x: cara.puntos[i].x * ancho, y: cara.puntos[i].y * alto })
  const arriba = p(10),
    abajo = p(152),
    a = p(234),
    b = p(454)
  return {
    cx: (arriba.x + abajo.x) / 2,
    cy: (arriba.y + abajo.y) / 2,
    w: Math.hypot(b.x - a.x, b.y - a.y),
    h: Math.hypot(abajo.x - arriba.x, abajo.y - arriba.y),
    // El eje frente-barbilla no depende del espejo: 0 cuando la cabeza esta derecha
    angulo: Math.atan2(abajo.y - arriba.y, abajo.x - arriba.x) - Math.PI / 2,
    sonriendo: cara.sonrisa > 0.4,
  }
}

const mezclar = (viejo: number, nuevo: number) => 0.6 * viejo + 0.4 * nuevo

/** Empareja las caras nuevas con las que ya se seguian (emparejar() de caras.py). */
export function emparejar(caras: CaraSeguida[], detectadas: Medida[]) {
  const libres = [...detectadas]
  for (const cara of caras) {
    if (!libres.length) {
      cara.perdida += 1
      continue
    }
    const distancias = libres.map((d) => Math.hypot(d.cx - cara.cx, d.cy - cara.cy))
    const i = distancias.indexOf(Math.min(...distancias))
    if (distancias[i] < cara.w * 0.8) {
      const d = libres.splice(i, 1)[0]
      cara.cx = mezclar(cara.cx, d.cx)
      cara.cy = mezclar(cara.cy, d.cy)
      cara.w = mezclar(cara.w, d.w)
      cara.h = mezclar(cara.h, d.h)
      cara.angulo = mezclar(cara.angulo, d.angulo)
      cara.sonrisa = 0.7 * cara.sonrisa + 0.3 * (d.sonriendo ? 1 : 0)
      cara.perdida = 0
    } else cara.perdida += 1
  }
  const siguen = caras.filter((c) => c.perdida < 8)
  for (const d of libres)
    siguen.push({ cx: d.cx, cy: d.cy, w: d.w, h: d.h, angulo: d.angulo, perdida: 0, sonrisa: 0 })
  caras.splice(0, caras.length, ...siguen)
}

type Ctx = CanvasRenderingContext2D

function poligono(ctx: Ctx, puntos: [number, number][], color: string) {
  ctx.beginPath()
  puntos.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function circulo(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, Math.max(r, 0.5), 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function linea(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, grosor: number) {
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.strokeStyle = color
  ctx.lineWidth = grosor
  ctx.lineCap = 'round'
  ctx.stroke()
}

function elipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, grados: number, color: string) {
  ctx.beginPath()
  ctx.ellipse(x, y, Math.max(rx, 0.5), Math.max(ry, 0.5), (grados * Math.PI) / 180, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function recuadro(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.strokeStyle = 'rgb(120,220,0)'
  ctx.lineWidth = Math.max(2, w / 120)
  ctx.strokeRect(x, y, w, h)
}

function lentes(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const ojoY = y + 0.4 * h,
    r = 0.17 * w
  for (const cx of [x + 0.31 * w, x + 0.69 * w]) {
    circulo(ctx, cx, ojoY, r, NEGRO)
    ctx.beginPath()
    ctx.arc(cx, ojoY, r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgb(60,60,60)'
    ctx.lineWidth = Math.max(2, w / 60)
    ctx.stroke()
    elipse(ctx, cx - r / 3, ojoY - r / 3, r / 4, r / 6, -30, 'rgb(200,200,200)')
  }
  const g = Math.max(3, w / 40)
  linea(ctx, x + 0.31 * w + r, ojoY, x + 0.69 * w - r, ojoY, NEGRO, g)
  linea(ctx, x + 0.31 * w - r, ojoY, x + 0.02 * w, ojoY - r / 3, NEGRO, g)
  linea(ctx, x + 0.69 * w + r, ojoY, x + 0.98 * w, ojoY - r / 3, NEGRO, g)
}

function sombrero(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const ala = y + 0.08 * h
  elipse(ctx, x + w / 2, ala, 0.68 * w, 0.09 * h, 0, NEGRO)
  poligono(
    ctx,
    [
      [x + 0.18 * w, ala],
      [x + 0.22 * w, ala - 0.75 * h],
      [x + 0.78 * w, ala - 0.75 * h],
      [x + 0.82 * w, ala],
    ],
    NEGRO,
  )
  poligono(
    ctx,
    [
      [x + 0.185 * w, ala - 0.05 * h],
      [x + 0.195 * w, ala - 0.2 * h],
      [x + 0.805 * w, ala - 0.2 * h],
      [x + 0.815 * w, ala - 0.05 * h],
    ],
    ROJO,
  )
}

function bigote(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const cy = y + 0.72 * h,
    color = 'rgb(70,45,30)'
  for (const lado of [-1, 1]) {
    elipse(ctx, x + w / 2 + lado * 0.13 * w, cy, 0.15 * w, 0.06 * h, lado * -12, color)
    linea(
      ctx,
      x + w / 2 + lado * 0.24 * w,
      cy,
      x + w / 2 + lado * 0.33 * w,
      cy - 0.06 * h,
      color,
      Math.max(3, w / 30),
    )
  }
}

function corona(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const base = y + 0.02 * h,
    alto = 0.42 * h
  const pts: [number, number][] = [[x + 0.12 * w, base]]
  for (let i = 0; i < 5; i++) {
    const px = x + 0.12 * w + ((i + 0.5) * 0.76 * w) / 5
    pts.push([px - 0.076 * w, base - alto * 0.45], [px, base - alto])
  }
  pts.push([x + 0.88 * w, base - alto * 0.45], [x + 0.88 * w, base])
  poligono(ctx, pts, DORADO)
  ctx.strokeStyle = 'rgb(170,120,20)'
  ctx.lineWidth = Math.max(2, w / 70)
  ctx.lineJoin = 'round'
  ctx.stroke()
  const joyas = ['rgb(40,60,200)', ROJO, 'rgb(40,180,60)', ROJO, 'rgb(40,60,200)']
  joyas.forEach((color, i) => {
    const px = x + 0.12 * w + ((i + 0.5) * 0.76 * w) / 5
    circulo(ctx, px, base - alto * 0.22, Math.max(3, 0.035 * w), color)
  })
}

function payaso(ctx: Ctx, x: number, y: number, w: number, h: number) {
  circulo(ctx, x + w / 2, y + 0.6 * h, 0.11 * w, ROJO)
  circulo(ctx, x + w / 2 - 0.03 * w, y + 0.57 * h, 0.03 * w, 'rgb(255,180,180)')
  ctx.save()
  ctx.globalAlpha = 0.45
  for (const lado of [-1, 1])
    circulo(ctx, x + w / 2 + lado * 0.3 * w, y + 0.68 * h, 0.09 * w, 'rgb(255,120,150)')
  ctx.restore()
}

function gato(ctx: Ctx, x: number, y: number, w: number, h: number) {
  for (const lado of [-1, 1]) {
    const bx = x + w / 2 + lado * 0.3 * w
    poligono(
      ctx,
      [
        [bx - 0.17 * w, y + 0.12 * h],
        [bx + lado * 0.05 * w, y - 0.35 * h],
        [bx + 0.17 * w, y + 0.12 * h],
      ],
      'rgb(60,60,60)',
    )
    poligono(
      ctx,
      [
        [bx - 0.09 * w, y + 0.05 * h],
        [bx + lado * 0.04 * w, y - 0.22 * h],
        [bx + 0.09 * w, y + 0.05 * h],
      ],
      'rgb(255,150,180)',
    )
    for (const k of [-1, 0, 1])
      linea(
        ctx,
        x + w / 2 + lado * 0.1 * w,
        y + 0.66 * h,
        x + w / 2 + lado * 0.45 * w,
        y + 0.66 * h + k * 0.07 * h,
        'rgb(40,40,40)',
        Math.max(2, w / 90),
      )
  }
  poligono(
    ctx,
    [
      [x + 0.45 * w, y + 0.58 * h],
      [x + 0.55 * w, y + 0.58 * h],
      [x + 0.5 * w, y + 0.64 * h],
    ],
    'rgb(255,110,150)',
  )
}

const chico = typeof document !== 'undefined' ? document.createElement('canvas') : null

/** Pixela la zona de la cara (sin girar, como en Python) tomando la imagen ya dibujada en el lienzo. */
function pixelar(ctx: Ctx, cara: CaraSeguida) {
  if (!chico) return
  const x0 = Math.max(Math.floor(cara.cx - cara.w / 2), 0),
    y0 = Math.max(Math.floor(cara.cy - cara.h / 2), 0)
  const x1 = Math.min(Math.ceil(cara.cx + cara.w / 2), ctx.canvas.width),
    y1 = Math.min(Math.ceil(cara.cy + cara.h / 2), ctx.canvas.height)
  if (x1 - x0 < 10 || y1 - y0 < 10) return
  chico.width = 12
  chico.height = 12
  const c = chico.getContext('2d')!
  c.imageSmoothingEnabled = true
  c.drawImage(ctx.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, 12, 12)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(chico, 0, 0, 12, 12, x0, y0, x1 - x0, y1 - y0)
  ctx.restore()
}

const DIBUJAR = [recuadro, lentes, sombrero, bigote, corona, payaso, gato]

export function dibujarFiltro(ctx: Ctx, filtro: number, cara: CaraSeguida) {
  if (FILTROS[filtro] === 'Pixelar') return pixelar(ctx, cara)
  ctx.save()
  ctx.translate(cara.cx, cara.cy)
  ctx.rotate(cara.angulo)
  DIBUJAR[filtro](ctx, -cara.w / 2, -cara.h / 2, cara.w, cara.h)
  ctx.restore()
}
