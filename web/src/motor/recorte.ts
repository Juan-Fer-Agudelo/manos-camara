// Recorte de objetos (recortar.py). En vez de GrabCut usa el recortador de MediaPipe con el lazo dibujado;
// si no encuentra un objeto claro, recorta la forma del propio lazo, asi que siempre sale una calcomania.
import type { Mascara, Punto } from '../tipos'

export class Calcomania {
  escala = 1
  agarres = new Map<string, Punto>() // mano -> distancia del dedo al centro
  base: { d: number; e: number; m: Punto; c: Punto } | null = null
  constructor(
    public lienzo: HTMLCanvasElement,
    public centro: Punto,
  ) {}

  tam() {
    return { w: this.lienzo.width * this.escala, h: this.lienzo.height * this.escala }
  }
  contiene(p: Punto) {
    const { w, h } = this.tam()
    return Math.abs(p.x - this.centro.x) <= w / 2 && Math.abs(p.y - this.centro.y) <= h / 2
  }
  dibujar(ctx: CanvasRenderingContext2D, escala: number) {
    const { w, h } = this.tam()
    if (w < 4 || h < 4) return
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,.45)'
    ctx.shadowBlur = (this.agarres.size ? 22 : 10) * escala
    ctx.shadowOffsetY = (this.agarres.size ? 10 : 4) * escala
    ctx.drawImage(this.lienzo, this.centro.x - w / 2, this.centro.y - h / 2, w, h)
    ctx.restore()
  }
}

function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, ancho)
  c.height = Math.max(1, alto)
  return c
}

function areaPoligono(p: Punto[]) {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    a += p[i].x * q.y - q.x * p[i].y
  }
  return Math.abs(a) / 2
}

/** Se queda con la mancha mas grande (como connectedComponentsWithStats en Python). */
function manchaMayor(binaria: Uint8Array, gw: number, gh: number) {
  const etiqueta = new Int32Array(gw * gh)
  const pila = new Int32Array(gw * gh)
  let mejor = 0,
    mejorArea = 0,
    actual = 0
  for (let inicio = 0; inicio < binaria.length; inicio++) {
    if (!binaria[inicio] || etiqueta[inicio]) continue
    actual += 1
    let arriba = 0,
      area = 0
    pila[arriba++] = inicio
    etiqueta[inicio] = actual
    while (arriba) {
      const i = pila[--arriba]
      area += 1
      const x = i % gw,
        y = (i - x) / gw
      const vecinos = [
        x > 0 ? i - 1 : -1,
        x < gw - 1 ? i + 1 : -1,
        y > 0 ? i - gw : -1,
        y < gh - 1 ? i + gw : -1,
      ]
      for (const v of vecinos)
        if (v >= 0 && binaria[v] && !etiqueta[v]) {
          etiqueta[v] = actual
          pila[arriba++] = v
        }
    }
    if (area > mejorArea) {
      mejorArea = area
      mejor = actual
    }
  }
  const salida = new Uint8Array(gw * gh)
  for (let i = 0; i < salida.length; i++) salida[i] = etiqueta[i] === mejor && mejor ? 255 : 0
  return { alfa: salida, area: mejorArea }
}

type Region = { x: number; y: number; w: number; h: number; gw: number; gh: number }

/** Alfa (0/255) en la rejilla de la region a partir de la mascara del recortador, o null si no sirve. */
function alfaDesdeMascara(m: Mascara, r: Region, anchoImg: number, altoImg: number, areaLazo: number) {
  const { gw, gh } = r
  const valores = new Float32Array(gw * gh)
  let maximo = 0
  for (let gy = 0; gy < gh; gy++) {
    const my = Math.min(m.alto - 1, Math.floor(((r.y + ((gy + 0.5) * r.h) / gh) / altoImg) * m.alto))
    for (let gx = 0; gx < gw; gx++) {
      const mx = Math.min(m.ancho - 1, Math.floor(((r.x + ((gx + 0.5) * r.w) / gw) / anchoImg) * m.ancho))
      const v = m.datos[my * m.ancho + mx]
      valores[gy * gw + gx] = v
      if (v > maximo) maximo = v
    }
  }
  if (!(maximo > 0)) return null
  // Si la mascara viene como categorias (valores diminutos) el umbral se adapta
  const umbral = maximo >= 0.5 ? 0.5 : maximo / 2
  const binaria = new Uint8Array(gw * gh)
  for (let i = 0; i < binaria.length; i++) binaria[i] = valores[i] > umbral ? 1 : 0
  // El borde de la region deberia ser fondo: si casi todo es "objeto", la mascara esta invertida
  let borde = 0,
    enBorde = 0
  for (let gx = 0; gx < gw; gx++) {
    borde += binaria[gx] + binaria[(gh - 1) * gw + gx]
    enBorde += 2
  }
  for (let gy = 0; gy < gh; gy++) {
    borde += binaria[gy * gw] + binaria[gy * gw + gw - 1]
    enBorde += 2
  }
  if (borde / enBorde > 0.6) for (let i = 0; i < binaria.length; i++) binaria[i] = 1 - binaria[i]
  const { alfa, area } = manchaMayor(binaria, gw, gh)
  const areaLazoRejilla = areaLazo * ((gw / r.w) * (gh / r.h))
  if (area < 60 || area < areaLazoRejilla * 0.08 || area > gw * gh * 0.97) return null
  return alfa
}

/** Alfa (0/255) en la rejilla de la region con la forma del lazo. */
function alfaDesdeLazo(lazo: Punto[], r: Region) {
  const c = lienzo(r.gw, r.gh),
    ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.scale(r.gw / r.w, r.gh / r.h)
  ctx.translate(-r.x, -r.y)
  ctx.beginPath()
  lazo.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.closePath()
  ctx.fillStyle = '#fff'
  ctx.fill()
  const px = ctx.getImageData(0, 0, r.gw, r.gh).data
  const alfa = new Uint8Array(r.gw * r.gh)
  for (let i = 0; i < alfa.length; i++) alfa[i] = px[i * 4 + 3]
  return alfa
}

/**
 * Crea la calcomania del objeto encerrado por el lazo (en pixeles del lienzo).
 * limpio: el cuadro sin dibujos encima. mascara: resultado del recortador (o null).
 */
export function crearCalcomania(
  limpio: HTMLCanvasElement,
  lazo: Punto[],
  mascara: Mascara | null,
  escala: number,
): { calcomania: Calcomania; metodo: 'objeto' | 'lazo' } | null {
  if (lazo.length < 3) return null
  const W = limpio.width,
    H = limpio.height
  const xs = lazo.map((p) => p.x),
    ys = lazo.map((p) => p.y)
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys)
  const mx = (x1 - x0) * 0.1,
    my = (y1 - y0) * 0.1
  const rx0 = Math.max(Math.floor(x0 - mx), 0),
    ry0 = Math.max(Math.floor(y0 - my), 0)
  const rx1 = Math.min(Math.ceil(x1 + mx), W),
    ry1 = Math.min(Math.ceil(y1 + my), H)
  const rw = rx1 - rx0,
    rh = ry1 - ry0
  if (rw < 8 || rh < 8) return null
  const s = Math.min(1, 360 / Math.max(rw, rh))
  const r: Region = {
    x: rx0,
    y: ry0,
    w: rw,
    h: rh,
    gw: Math.max(2, Math.round(rw * s)),
    gh: Math.max(2, Math.round(rh * s)),
  }

  let metodo: 'objeto' | 'lazo' = 'objeto'
  let alfa = mascara ? alfaDesdeMascara(mascara, r, W, H, areaPoligono(lazo)) : null
  if (!alfa) {
    alfa = alfaDesdeLazo(lazo, r)
    metodo = 'lazo'
  }

  // Limites del objeto en la rejilla
  let gx0 = r.gw,
    gy0 = r.gh,
    gx1 = -1,
    gy1 = -1
  for (let gy = 0; gy < r.gh; gy++)
    for (let gx = 0; gx < r.gw; gx++)
      if (alfa[gy * r.gw + gx] > 127) {
        if (gx < gx0) gx0 = gx
        if (gx > gx1) gx1 = gx
        if (gy < gy0) gy0 = gy
        if (gy > gy1) gy1 = gy
      }
  if (gx1 < 0) return null

  // Alfa a tamano real, suavizado al ampliar
  const rejilla = lienzo(r.gw, r.gh)
  const rctx = rejilla.getContext('2d')!
  const datos = rctx.createImageData(r.gw, r.gh)
  for (let i = 0; i < alfa.length; i++) {
    datos.data[i * 4] = datos.data[i * 4 + 1] = datos.data[i * 4 + 2] = 255
    datos.data[i * 4 + 3] = alfa[i]
  }
  rctx.putImageData(datos, 0, 0)
  const A = lienzo(rw, rh),
    actx = A.getContext('2d')!
  actx.imageSmoothingEnabled = true
  actx.imageSmoothingQuality = 'high'
  actx.drawImage(rejilla, 0, 0, rw, rh)

  const bx0 = Math.floor((gx0 * rw) / r.gw),
    by0 = Math.floor((gy0 * rh) / r.gh)
  const bw = Math.max(2, Math.ceil(((gx1 + 1) * rw) / r.gw) - bx0),
    bh = Math.max(2, Math.ceil(((gy1 + 1) * rh) / r.gh) - by0)

  // Objeto recortado
  const C = lienzo(bw, bh),
    cctx = C.getContext('2d')!
  cctx.drawImage(limpio, rx0 + bx0, ry0 + by0, bw, bh, 0, 0, bw, bh)
  cctx.globalCompositeOperation = 'destination-in'
  cctx.drawImage(A, bx0, by0, bw, bh, 0, 0, bw, bh)

  // Borde blanco alrededor, estilo calcomania (la silueta "engordada")
  const b = Math.max(4, Math.round(8 * escala))
  const S = lienzo(bw + 2 * b, bh + 2 * b),
    sctx = S.getContext('2d')!
  for (const radio of [b, b / 2])
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2
      sctx.drawImage(A, bx0, by0, bw, bh, b + Math.cos(ang) * radio, b + Math.sin(ang) * radio, bw, bh)
    }
  sctx.globalCompositeOperation = 'source-in'
  sctx.fillStyle = '#fff'
  sctx.fillRect(0, 0, S.width, S.height)
  sctx.globalCompositeOperation = 'source-over'
  sctx.drawImage(C, b, b)

  const centro = { x: rx0 + bx0 + bw / 2, y: ry0 + by0 + bh / 2 }
  return { calcomania: new Calcomania(S, centro), metodo }
}
