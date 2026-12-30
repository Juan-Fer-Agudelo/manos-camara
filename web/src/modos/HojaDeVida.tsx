import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { useAudio } from '../motor/Audio'
import { prepararCanvas, dibujarVideo, aPixeles, dibujarEsqueleto, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { dedosLevantados, Pellizco } from '../motor/geometria'
import { Permanencia } from '../motor/Permanencia'
import {
  cargarDocumento,
  enlaceSeguro,
  nombreEnlace,
  type DocumentoPdf,
  type PaginaPdf,
  type Rect,
  type Seccion,
} from '../motor/documentoPdf'
import { sonidosHoja, VOLUMEN_HOJA, type SonidoHoja } from '../motor/sonidosHoja'
import type { Punto } from '../tipos'
import '../estilos/fase3-b.css'

// Colores sacados del PDF (los mismos de hoja_de_vida.py)
const AZUL = '#1f3992',
  AZUL_OSCURO = '#142669',
  AZUL_CLARO = '#5a8ccd',
  FONDO_HV = '#e9ecf1',
  DORADO = '#ffc846'

const ESPERA_CARPETA = 1.0 // segundos con el dedo quieto encima para...
const ESPERA_BOTON = 0.7 // ...pulsar un botón
const ESPERA_SECCION = 0.8 // ...ampliar una sección
const ESPERA_ENLACE = 1.2 // ...abrir un enlace
const QUIETO = 35 // píxeles que puede moverse el dedo y seguir "quieto"
const DUR_ABRIR = 0.9,
  DUR_PAGINA = 0.65,
  DUR_TARJETA = 0.3
const LUPA = 2.4,
  RADIO_LUPA = 170

type Estado = 'carpeta' | 'abriendo' | 'documento' | 'cerrando'
type Cambio = { desde: number; hacia: number; inicio: number; direccion: number }
type Carpeta = { cx: number; cy: number; w: number }
type Disposicion = {
  ancho: number
  alto: number
  escala: number
  caja: Rect
  anterior: Rect
  siguiente: Rect
  carpeta: Rect
  areaTarjeta: Rect
  tamCarpeta: number
  centroCarpeta: Punto
  arriba: number
}

// ------------------------------------------------------------------ utilidades
const suave = (t: number) => {
  t = Math.min(Math.max(t, 0), 1)
  return t * t * (3 - 2 * t)
}
const rebote = (t: number) => {
  // crece pasándose un poco y vuelve (entrada de la carpeta)
  t = Math.min(Math.max(t, 0), 1)
  const c1 = 1.70158
  return 1 + (c1 + 1) * (t - 1) ** 3 + c1 * (t - 1) ** 2
}
const mezclar = (a: Rect, b: Rect, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rect
const adentro = (c: Rect, p: Punto | null) =>
  Boolean(p && p.x >= c[0] && p.x <= c[2] && p.y >= c[1] && p.y <= c[3])

function rellenar(ctx: CanvasRenderingContext2D, caja: Rect, color: string, alfa: number) {
  if (alfa <= 0) return
  ctx.save()
  ctx.globalAlpha = Math.min(alfa, 1)
  ctx.fillStyle = color
  ctx.fillRect(caja[0], caja[1], caja[2] - caja[0], caja[3] - caja[1])
  ctx.restore()
}

function poligono(ctx: CanvasRenderingContext2D, puntos: [number, number][], color: string) {
  ctx.beginPath()
  puntos.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

/** Pega una imagen estirada a la caja, con sombra. */
function pegar(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  caja: Rect,
  escala: number,
  sombra = true,
) {
  const [x0, y0, x1, y1] = caja
  if (x1 - x0 < 2 || y1 - y0 < 2) return
  if (sombra)
    rellenar(ctx, [x0 + 10 * escala, y0 + 12 * escala, x1 + 10 * escala, y1 + 12 * escala], '#000', 0.45)
  ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0)
}

/** La hoja de "abajo" queda plana; la de "arriba" gira sobre el borde izquierdo (0 = plana, π = volteada). */
function voltear(
  ctx: CanvasRenderingContext2D,
  caja: Rect,
  abajo: HTMLCanvasElement,
  arriba: HTMLCanvasElement,
  reverso: HTMLCanvasElement,
  angulo: number,
  escala: number,
) {
  const [x0, y0, x1, y1] = caja
  pegar(ctx, abajo, caja, escala)
  const s = Math.sin(angulo),
    c = Math.cos(angulo)
  rellenar(ctx, caja, '#000', 0.3 * s) // sombra que hace la hoja al levantarse
  const xr = x0 + (x1 - x0) * c
  if (Math.abs(xr - x0) < 3) return
  const crece = (y1 - y0) * 0.1 * s // el borde que se acerca se ve más grande
  const src = c >= 0 ? arriba : reverso
  const tiras = 48
  for (let k = 0; k < tiras; k++) {
    const t0 = k / tiras,
      t1 = (k + 1) / tiras
    const a = x0 + (xr - x0) * t0,
      b = x0 + (xr - x0) * t1
    const alto = y1 - y0 + 2 * crece * ((t0 + t1) / 2)
    ctx.drawImage(
      src,
      t0 * src.width,
      0,
      src.width / tiras,
      src.height,
      Math.min(a, b),
      (y0 + y1) / 2 - alto / 2,
      Math.abs(b - a) + 0.8,
      alto,
    )
  }
  const oscuro = c >= 0 ? 0.45 * s : 1 - (0.75 + 0.25 * -c)
  ctx.save()
  ctx.globalAlpha = oscuro
  poligono(
    ctx,
    [
      [x0, y0],
      [xr, y0 - crece],
      [xr, y1 + crece],
      [x0, y1],
    ],
    '#000',
  )
  ctx.restore()
}

// ------------------------------------------------------------------ carpeta
const altoCarpeta = (c: Carpeta) => c.w * 0.72
function cajaCarpeta(c: Carpeta): Rect {
  const h = altoCarpeta(c),
    x0 = c.cx - c.w / 2,
    y0 = c.cy - h / 2
  return [x0, y0 - h * 0.12, x0 + c.w, y0 + h]
}
function hojaCarpeta(c: Carpeta, apertura: number, mini: HTMLCanvasElement | null): Rect | null {
  if (!mini) return null
  const h = altoCarpeta(c),
    y0 = c.cy - h / 2,
    ancho = c.w * 0.74,
    alto = (ancho * mini.height) / mini.width
  const arriba = y0 + h * 0.06 - apertura * h * 0.3
  return [c.cx - ancho / 2, arriba, c.cx + ancho / 2, arriba + alto]
}
function dibujarCarpeta(
  ctx: CanvasRenderingContext2D,
  c: Carpeta,
  apertura: number,
  encima: boolean,
  mini: HTMLCanvasElement | null,
  escala: number,
  etiqueta = true,
) {
  const w = c.w,
    h = altoCarpeta(c)
  if (w < 10) return
  const x0 = c.cx - w / 2,
    y0 = c.cy - h / 2,
    x1 = x0 + w,
    y1 = y0 + h
  rellenar(ctx, [x0 + 14 * escala, y0 + 18 * escala, x1 + 14 * escala, y1 + 18 * escala], '#000', 0.35)
  if (encima) {
    const m = 8 * escala
    poligono(
      ctx,
      [
        [x0 - m, y1 + m],
        [x0 - m, y0 - h * 0.12 - m],
        [x0 + w * 0.32 + m * 0.75, y0 - h * 0.12 - m],
        [x0 + w * 0.4 + m, y0 - m],
        [x1 + m, y0 - m],
        [x1 + m, y1 + m],
      ],
      AZUL_CLARO,
    )
  }
  poligono(
    ctx,
    [
      [x0, y1],
      [x0, y0 - h * 0.12],
      [x0 + w * 0.32, y0 - h * 0.12],
      [x0 + w * 0.4, y0],
      [x1, y0],
      [x1, y1],
    ],
    AZUL_OSCURO,
  )
  const hoja = hojaCarpeta(c, apertura, mini)
  if (hoja && mini) {
    const [hx0, hy0, hx1, hy1] = hoja
    const altoVis = Math.min(hy1, y1 - h * 0.04) - hy0
    if (altoVis > 2 && hx1 - hx0 > 2)
      ctx.drawImage(
        mini,
        0,
        0,
        mini.width,
        (mini.height * altoVis) / (hy1 - hy0),
        hx0,
        hy0,
        hx1 - hx0,
        altoVis,
      )
  }
  // Tapa de adelante: al abrir baja y se abre hacia los lados (perspectiva)
  const arriba = y0 + h * (0.24 + 0.42 * apertura),
    lado = w * 0.07 * apertura
  poligono(
    ctx,
    [
      [x0, y1],
      [x0 - lado, arriba],
      [x1 + lado, arriba],
      [x1, y1],
    ],
    AZUL,
  )
  ctx.beginPath()
  ctx.moveTo(x0 - lado, arriba)
  ctx.lineTo(x1 + lado, arriba)
  ctx.strokeStyle = AZUL_CLARO
  ctx.lineWidth = 3 * escala
  ctx.stroke()
  if (etiqueta)
    texto(ctx, 'Documentos', c.cx, (arriba + y1) / 2, Math.max(18 * escala, w * 0.11), {
      centro: true,
      peso: 800,
    })
}

function dibujarLupa(
  ctx: CanvasRenderingContext2D,
  grande: HTMLCanvasElement,
  caja: Rect,
  p: Punto,
  escala: number,
) {
  const r = RADIO_LUPA * escala,
    [x0, y0, x1, y1] = caja
  const lado = (2 * r * (grande.width / (x1 - x0))) / LUPA // trozo de la página grande que cabe en la lupa
  const gx = ((p.x - x0) / (x1 - x0)) * grande.width - lado / 2
  const gy = ((p.y - y0) / (y1 - y0)) * grande.height - lado / 2
  ctx.save()
  ctx.beginPath()
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = FONDO_HV
  ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r)
  // recorta la parte que cae fuera de la página
  const sx0 = Math.max(gx, 0),
    sy0 = Math.max(gy, 0),
    sx1 = Math.min(gx + lado, grande.width),
    sy1 = Math.min(gy + lado, grande.height)
  if (sx1 > sx0 && sy1 > sy0) {
    const k = (2 * r) / lado
    ctx.drawImage(
      grande,
      sx0,
      sy0,
      sx1 - sx0,
      sy1 - sy0,
      p.x - r + (sx0 - gx) * k,
      p.y - r + (sy0 - gy) * k,
      (sx1 - sx0) * k,
      (sy1 - sy0) * k,
    )
  }
  ctx.restore()
  ctx.beginPath()
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
  ctx.strokeStyle = AZUL
  ctx.lineWidth = 6 * escala
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(p.x, p.y, r + 4 * escala, 0, Math.PI * 2)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2 * escala
  ctx.stroke()
}

/** Cajita azul con texto blanco; (x, y) es la esquina inferior izquierda. Devuelve el ancho. */
function etiqueta(
  ctx: CanvasRenderingContext2D,
  valor: string,
  x: number,
  y: number,
  tam: number,
  escala: number,
  color = AZUL,
) {
  ctx.save()
  ctx.font = `700 ${tam}px Inter, sans-serif`
  const ancho = ctx.measureText(valor).width + 24 * escala
  ctx.restore()
  rellenar(ctx, [x, y - tam - 14 * escala, x + ancho, y], color, 0.95)
  texto(ctx, valor, x + 12 * escala, y - tam / 2 - 7 * escala, tam, { peso: 700 })
  return ancho
}

// ------------------------------------------------------------------ tarjeta
class Tarjeta {
  titulo: string
  rectPt: Rect
  esc: number
  altoImg: number
  altoVis: number
  caja: Rect
  origen: Rect
  desplaz = 0
  anclaY: number | null = null // altura del dedo al abrir: desde ahí se cuenta el desplazamiento
  cerrando: number | null = null
  fueraDesde: number | null = null
  constructor(
    seccion: Seccion,
    origen: Rect,
    area: Rect,
    public t0: number,
    escala: number,
  ) {
    this.titulo = seccion.titulo
    this.rectPt = seccion.rect
    const [x0, y0, x1, y1] = seccion.rect
    const anchoMax = area[2] - area[0],
      altoMax = area[3] - area[1]
    this.esc = Math.min(anchoMax / (x1 - x0), 2.3 * escala) // píxeles por punto del PDF
    const w = (x1 - x0) * this.esc
    this.altoImg = (y1 - y0) * this.esc
    this.altoVis = Math.min(this.altoImg, altoMax)
    const cx = (area[0] + area[2]) / 2,
      cy = (area[1] + area[3]) / 2
    this.caja = [cx - w / 2, cy - this.altoVis / 2, cx + w / 2, cy + this.altoVis / 2]
    this.origen = origen
  }
  get sobra() {
    return this.altoImg - this.altoVis
  }
  progreso(ahora: number) {
    if (this.cerrando === null) return suave((ahora - this.t0) / DUR_TARJETA)
    return 1 - suave((ahora - this.cerrando) / DUR_TARJETA)
  }
  terminada(ahora: number) {
    return this.cerrando !== null && ahora - this.cerrando >= DUR_TARJETA
  }
  cerrar(ahora: number) {
    if (this.cerrando === null) this.cerrando = ahora - DUR_TARJETA * (1 - this.progreso(ahora))
  }
  /** Desplaza con la altura del dedo y se cierra si el dedo se va. */
  vigilar(punto: Punto | null, ahora: number) {
    const dentro = punto && (adentro(this.caja, punto) || adentro(this.origen, punto))
    if (dentro) {
      this.fueraDesde = null
      this.anclaY ??= punto.y
      if (this.sobra > 0 && adentro(this.caja, punto)) {
        // bajar el dedo 40 % del alto de la tarjeta recorre todo el texto
        let objetivo = ((punto.y - this.anclaY) / (this.altoVis * 0.4)) * this.sobra
        objetivo = Math.min(Math.max(objetivo, 0), this.sobra)
        this.desplaz += (objetivo - this.desplaz) * 0.2
      }
    } else {
      this.fueraDesde ??= ahora
      if (ahora - this.fueraDesde > (punto ? 0.45 : 0.9)) this.cerrar(ahora)
    }
  }
  aPdf(p: Punto): Punto {
    return {
      x: this.rectPt[0] + (p.x - this.caja[0]) / this.esc,
      y: this.rectPt[1] + (p.y - this.caja[1] + this.desplaz) / this.esc,
    }
  }
  aPantalla(r: Rect): Rect {
    const [cx0, cy0] = this.caja
    return [
      cx0 + (r[0] - this.rectPt[0]) * this.esc,
      cy0 + (r[1] - this.rectPt[1]) * this.esc - this.desplaz,
      cx0 + (r[2] - this.rectPt[0]) * this.esc,
      cy0 + (r[3] - this.rectPt[1]) * this.esc - this.desplaz,
    ]
  }
  dibujar(ctx: CanvasRenderingContext2D, pagina: PaginaPdf, ahora: number, escala: number) {
    const a = this.progreso(ahora)
    const caja = mezclar(this.origen, this.caja, a)
    const [x0, y0, x1, y1] = caja
    const m = 8 * escala
    rellenar(ctx, [x0 - m, y0 - m, x1 + m, y1 + m], AZUL, 0.95)
    const z = pagina.zoom
    const sx = this.rectPt[0] * z,
      sy = (this.rectPt[1] + this.desplaz / this.esc) * z
    const sw = (this.rectPt[2] - this.rectPt[0]) * z,
      sh = (this.altoVis / this.esc) * z
    if (x1 - x0 > 2 && y1 - y0 > 2) {
      rellenar(ctx, [x0 + 10 * escala, y0 + 12 * escala, x1 + 10 * escala, y1 + 12 * escala], '#000', 0.3)
      ctx.drawImage(pagina.grande, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0)
    }
    if (a > 0.85) {
      etiqueta(ctx, this.titulo, x0 - m, y0 - 10 * escala, 20 * escala, escala)
      if (this.sobra > 0) {
        // barra de desplazamiento
        rellenar(ctx, [x1 + 14 * escala, y0, x1 + 22 * escala, y1], '#5a5a5a', 1)
        const pos = y0 + (y1 - y0) * (this.desplaz / this.altoImg)
        const largo = ((y1 - y0) * this.altoVis) / this.altoImg
        rellenar(ctx, [x1 + 14 * escala, pos, x1 + 22 * escala, pos + largo], '#fff', 1)
      }
    }
  }
}

// ------------------------------------------------------------------ partículas y deslizar
type Particula = {
  x: number
  y: number
  vx: number
  vy: number
  vida: number
  vida0: number
  tam: number
  color: string
  g: number
}
class ParticulasHoja {
  lista: Particula[] = []
  estallido(x: number, y: number, n: number, fuerza: number, escala: number) {
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2,
        v = (0.3 + Math.random() * 0.7) * fuerza * escala,
        vida = 0.6 + Math.random() * 0.6
      this.lista.push({
        x,
        y,
        vx: Math.cos(ang) * v,
        vy: Math.sin(ang) * v - fuerza * escala * 0.4,
        vida,
        vida0: vida,
        tam: (3 + Math.random() * 4) * escala,
        color: [AZUL_CLARO, '#fff', DORADO][Math.floor(Math.random() * 3)],
        g: 420 * escala,
      })
    }
  }
  rastro(x: number, y: number, escala: number) {
    const normal = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.41
    const vida = 0.35 + Math.random() * 0.25
    this.lista.push({
      x: x + normal() * 4 * escala,
      y: y + normal() * 4 * escala,
      vx: normal() * 25 * escala,
      vy: (-20 + normal() * 15) * escala,
      vida,
      vida0: vida,
      tam: (2 + Math.random() * 3) * escala,
      color: Math.random() < 0.5 ? AZUL_CLARO : '#fff',
      g: 0,
    })
  }
  dibujar(ctx: CanvasRenderingContext2D, dt: number) {
    const vivas: Particula[] = []
    for (const p of this.lista) {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += p.g * dt
      p.vida -= dt
      if (p.vida <= 0) continue
      ctx.beginPath()
      ctx.arc(p.x, p.y, Math.max(1, (p.tam * p.vida) / p.vida0), 0, Math.PI * 2)
      ctx.fillStyle = p.color
      ctx.fill()
      vivas.push(p)
    }
    this.lista = vivas.slice(-400)
  }
}

/** Mano abierta que se mueve rápido hacia un lado: -1 (izquierda) o +1 (derecha). */
class Deslizar {
  private puntos: { t: number; x: number; y: number }[] = []
  private ultimo = 0
  actualizar(centro: Punto | null, abierta: boolean, ahora: number, ancho: number) {
    if (!abierta || !centro) {
      this.puntos = []
      return 0
    }
    this.puntos.push({ t: ahora, x: centro.x, y: centro.y })
    while (this.puntos.length && ahora - this.puntos[0].t > 0.4) this.puntos.shift()
    if (ahora - this.ultimo < 0.8 || this.puntos.length < 3) return 0
    const dx = this.puntos[this.puntos.length - 1].x - this.puntos[0].x
    const dy = this.puntos[this.puntos.length - 1].y - this.puntos[0].y
    if (Math.abs(dx) > 0.22 * ancho && Math.abs(dy) < 0.6 * Math.abs(dx)) {
      this.ultimo = ahora
      this.puntos = []
      return dx > 0 ? 1 : -1
    }
    return 0
  }
}

function calcularDisposicion(ancho: number, alto: number, escala: number, pagina?: PaginaPdf): Disposicion {
  const arriba = 66 + 8 * escala // debajo de la barra superior
  const abajo = 64 // encima del panel de ayuda
  const proporcion = pagina ? pagina.anchoPt / pagina.altoPt : 595 / 842
  const lado = Math.max(64, 160 * escala),
    separacion = Math.max(8, 30 * escala)
  let altoHoja = Math.max(120, alto - arriba - abajo - 28 * escala)
  let anchoHoja = altoHoja * proporcion
  const libre = ancho - 2 * (lado + separacion) // espacio que dejan los botones de los lados
  if (anchoHoja > libre) {
    // pantallas angostas: la hoja se achica (y en celulares los botones quedan sobre sus bordes)
    anchoHoja = Math.max(libre, ancho * 0.62)
    altoHoja = anchoHoja / proporcion
  }
  const caja: Rect = [(ancho - anchoHoja) / 2, arriba, (ancho + anchoHoja) / 2, arriba + altoHoja]
  const medio = (caja[1] + caja[3]) / 2
  const xAnterior = Math.max(6, caja[0] - separacion - lado),
    xSiguiente = Math.min(ancho - 6 - lado, caja[2] + separacion)
  const tamCarpeta = Math.min(320 * escala, ancho * 0.25)
  const centroCarpeta = { x: ancho / 2, y: alto * 0.45 }
  const w = tamCarpeta * 1.08,
    h = w * 0.72
  return {
    ancho,
    alto,
    escala,
    caja,
    anterior: [xAnterior, medio - 70 * escala, xAnterior + lado, medio + 70 * escala],
    siguiente: [xSiguiente, medio - 70 * escala, xSiguiente + lado, medio + 70 * escala],
    carpeta: [
      centroCarpeta.x - w / 2,
      centroCarpeta.y - h / 2 - h * 0.12 - 8 * escala,
      centroCarpeta.x + w / 2,
      centroCarpeta.y + h / 2 + 8 * escala,
    ],
    areaTarjeta: [60 * escala, arriba + 44 * escala, ancho - 60 * escala, alto - abajo - 16 * escala],
    tamCarpeta,
    centroCarpeta,
    arriba,
  }
}

const estiloCaja = (r: Rect, d: Disposicion): React.CSSProperties => ({
  left: `${(r[0] / d.ancho) * 100}%`,
  top: `${(r[1] / d.alto) * 100}%`,
  width: `${((r[2] - r[0]) / d.ancho) * 100}%`,
  height: `${((r[3] - r[1]) / d.alto) * 100}%`,
})

// ------------------------------------------------------------------ modo
export function HojaDeVida() {
  const { canvasRef, camara, detector } = useModoManos(1)
  const tutorial = useTutorial(),
    audio = useAudio()
  const audioRef = useRef(audio)
  audioRef.current = audio
  const docRef = useRef<DocumentoPdf | null>(null)
  const [carga, setCarga] = useState<'cargando' | 'listo' | 'error'>('cargando')
  const [vista, setVista] = useState({
    estado: 'carpeta' as Estado,
    pagina: 0,
    tarjeta: false,
    cambio: false,
  })
  const [disposicion, setDisposicion] = useState<Disposicion | null>(null)
  const [hayMano, setHayMano] = useState(false)
  const [bloqueado, setBloqueado] = useState<string | null>(null)
  const st = useRef({
    estado: 'carpeta' as Estado,
    tEstado: 0,
    tIntro: performance.now() / 1000,
    pagina: 0,
    cambio: null as Cambio | null,
    tarjeta: null as Tarjeta | null,
    tamActual: 0,
    aviso: null as { texto: string; hasta: number } | null,
    carpeta: { cx: 0, cy: 0, w: 0 } as Carpeta,
    disp: null as Disposicion | null,
  })
  const controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco()),
    permanencia = useRef(new Permanencia()),
    particulas = useRef(new ParticulasHoja()),
    deslizar = useRef(new Deslizar())
  const cursor = useRef<Punto | null>(null)
  const raton = useRef({ pos: null as Punto | null, clic: false, sobreBoton: false })
  const temporizadorBloqueo = useRef(0)

  const sonar = useCallback((nombre: SonidoHoja) => {
    audioRef.current.reproducir(sonidosHoja()[nombre], VOLUMEN_HOJA[nombre])
  }, [])

  useEffect(() => {
    let vigente = true
    cargarDocumento(`${import.meta.env.BASE_URL}hoja_de_vida.pdf`)
      .then((doc) => {
        if (!vigente) return
        docRef.current = doc
        st.current.tIntro = performance.now() / 1000 // la carpeta entra de nuevo, ya con la hoja
        setCarga('listo')
      })
      .catch((error) => {
        console.error('No se pudo cargar la hoja de vida', error)
        if (vigente) setCarga('error')
      })
    return () => {
      vigente = false
      window.clearTimeout(temporizadorBloqueo.current)
    }
  }, [])

  const abrirCarpeta = useCallback(() => {
    const s = st.current,
      ahora = performance.now() / 1000
    if (s.estado !== 'carpeta' || !docRef.current) return
    s.estado = 'abriendo'
    s.tEstado = ahora
    s.pagina = 0
    sonar('abrir')
    particulas.current.estallido(s.carpeta.cx, s.carpeta.cy, 70, 320, s.disp?.escala ?? 1)
  }, [sonar])

  const irA = useCallback(
    (direccion: number) => {
      const s = st.current,
        paginas = docRef.current?.paginas ?? []
      const destino = s.pagina + direccion
      if (s.estado !== 'documento' || s.cambio || destino < 0 || destino >= paginas.length) return
      s.cambio = { desde: s.pagina, hacia: destino, inicio: performance.now() / 1000, direccion }
      s.pagina = destino
      s.tarjeta = null
      sonar('hoja')
    },
    [sonar],
  )

  const cerrarDocumento = useCallback(() => {
    const s = st.current
    if (s.estado !== 'documento') return
    if (s.tarjeta) {
      s.tarjeta.cerrar(performance.now() / 1000)
      return
    }
    s.estado = 'cerrando'
    s.tEstado = performance.now() / 1000
    s.cambio = null
    sonar('cerrar')
  }, [sonar])

  const abrirEnlace = useCallback(
    (url: string, p: Punto | null) => {
      if (!enlaceSeguro(url)) return
      const s = st.current,
        ahora = performance.now() / 1000
      const ventana = window.open(url, '_blank')
      if (ventana) ventana.opener = null
      else {
        // el navegador bloqueó la pestaña (no hubo clic): se ofrece el enlace para tocarlo
        setBloqueado(url)
        window.clearTimeout(temporizadorBloqueo.current)
        temporizadorBloqueo.current = window.setTimeout(() => setBloqueado(null), 8000)
      }
      sonar('enlace')
      if (p) particulas.current.estallido(p.x, p.y, 40, 240, s.disp?.escala ?? 1)
      s.aviso = {
        texto: `${nombreEnlace(url).replace('Abrir', 'Abriendo')} en una pestaña nueva…`,
        hasta: ahora + 2.5,
      }
    },
    [sonar],
  )

  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return
      const enControl = e.target instanceof HTMLElement && e.target.closest('button, a, select, input')
      if (e.key === 'ArrowRight' || (e.key === ' ' && !enControl)) irA(1)
      else if (e.key === 'ArrowLeft') irA(-1)
      else if (e.key === 'Enter' && !enControl) abrirCarpeta()
      else if (e.key === 'Backspace' || e.key === 'Escape') cerrarDocumento()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', teclado)
    return () => window.removeEventListener('keydown', teclado)
  }, [abrirCarpeta, cerrarDocumento, irA])

  useEffect(() => {
    let id = 0,
      antes = performance.now() / 1000,
      firmaDisp = '',
      firmaVista = '',
      manoPrevia = false,
      objetivoDomPrevio: string | null = null
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const ahora = ms / 1000,
        dt = Math.min(Math.max(ahora - antes, 0), 0.1)
      antes = ahora
      const s = st.current
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const doc = docRef.current
      const paginas = doc?.paginas ?? []
      const d = calcularDisposicion(ancho, alto, escala, paginas[0])
      s.disp = d
      const firma = `${ancho}x${alto}-${paginas.length}`
      if (firma !== firmaDisp) {
        firmaDisp = firma
        setDisposicion(d)
      }
      const caja = d.caja
      const sPt = paginas[0] ? (caja[2] - caja[0]) / paginas[0].anchoPt : 1
      const pantalla = (r: Rect): Rect => [
        caja[0] + r[0] * sPt,
        caja[1] + r[1] * sPt,
        caja[0] + r[2] * sPt,
        caja[1] + r[3] * sPt,
      ]

      // ---- La mano: cursor (punta del índice), lupa y deslizar
      const manos = detector.manosRef.current
      let senalando = false,
        abierta = false,
        toma = false,
        centroPalma: Punto | null = null,
        puntosMano: Punto[] | null = null
      if (manos[0]) {
        const pts = aPixeles(manos[0].puntos, ancho, alto)
        puntosMano = pts
        const dedos = dedosLevantados(pts)
        cursor.current = cursor.current
          ? { x: cursor.current.x * 0.5 + pts[8].x * 0.5, y: cursor.current.y * 0.5 + pts[8].y * 0.5 }
          : pts[8]
        senalando = dedos[1] && !dedos[2] && !dedos[3]
        abierta = dedos.slice(1).filter(Boolean).length >= 4
        centroPalma = [0, 5, 9, 13, 17].reduce(
          (acc, i) => ({ x: acc.x + pts[i].x / 5, y: acc.y + pts[i].y / 5 }),
          { x: 0, y: 0 },
        )
        toma = pellizco.current.actualizar(manos[0].clave, pts).evento === 'toma'
      } else cursor.current = null
      if (Boolean(manos.length) !== manoPrevia) {
        manoPrevia = Boolean(manos.length)
        setHayMano(manoPrevia)
      }
      const mano = cursor.current
      const punto = mano ?? raton.current.pos
      const clic = raton.current.clic
      raton.current.clic = false
      const datos = paginas[s.pagina]

      // ---- Fondo
      if (s.estado === 'carpeta') {
        rellenar(ctx, [0, 0, ancho, alto], '#0a141e', 0.25)
        if (puntosMano) dibujarEsqueleto(ctx, puntosMano, escala)
      } else {
        let p = s.estado === 'documento' ? 1 : suave(((ahora - s.tEstado) / DUR_ABRIR) * 1.4 - 0.4)
        if (s.estado === 'cerrando') p = 1 - p
        rellenar(ctx, [0, 0, ancho, alto], '#0c1219', 0.25 + 0.4 * p)
      }

      // ---- Botones de la página (DOM): con la mano se pulsan dejando el dedo quieto o pellizcando
      const control = controles.current.actualizar(canvas, mano, ahora, toma, ESPERA_BOTON, QUIETO * escala)
      if (control.objetivo && control.objetivo !== objetivoDomPrevio) sonar('tic')
      objetivoDomPrevio = control.objetivo
      const sobreDom = control.sobreControl || (!mano && raton.current.sobreBoton)

      let objetivo: string | null = null,
        lupa = false
      const mini = paginas[0]?.normal ?? null
      const c = s.carpeta
      if (s.estado === 'carpeta') {
        // Entrada con rebote, flota suave y crece cuando el dedo está encima
        const entrada = rebote((ahora - s.tIntro) / 0.7)
        c.cx = d.centroCarpeta.x
        c.cy = d.centroCarpeta.y + 6 * escala * Math.sin(ahora * 2.2)
        c.w = s.tamActual * entrada
        const encima = adentro(cajaCarpeta(c), punto) && paginas.length > 0
        if (!s.tamActual) s.tamActual = d.tamCarpeta
        s.tamActual += (d.tamCarpeta * (encima ? 1.08 : 1) - s.tamActual) * 0.25
        dibujarCarpeta(ctx, c, 0, encima, mini, escala)
        if (doc?.nombre) {
          // nombre y cargo que se escriben solos
          const letras = Math.floor(Math.max(ahora - s.tIntro - 0.5, 0) * 32)
          const y = d.centroCarpeta.y + d.tamCarpeta * 0.36 + 70 * escala
          const parpadeo =
            letras < doc.nombre.length + doc.cargo.length && Math.floor(ahora * 3) % 2 ? '|' : ''
          texto(
            ctx,
            doc.nombre.slice(0, letras) + (letras <= doc.nombre.length ? parpadeo : ''),
            ancho / 2,
            y,
            34 * escala,
            { centro: true, peso: 800 },
          )
          const resto = Math.max(letras - doc.nombre.length, 0)
          if (resto)
            texto(ctx, doc.cargo.slice(0, resto) + parpadeo, ancho / 2, y + 44 * escala, 22 * escala, {
              centro: true,
              color: '#aad7ff',
            })
        }
        if (!paginas.length)
          texto(
            ctx,
            carga === 'error'
              ? 'No pude cargar la hoja de vida (hoja_de_vida.pdf)'
              : 'Cargando la hoja de vida…',
            ancho / 2,
            alto * 0.8,
            24 * escala,
            { centro: true, peso: 700, color: carga === 'error' ? '#ffb478' : '#fff' },
          )
      } else if (s.estado === 'abriendo' || s.estado === 'cerrando') {
        let p = (ahora - s.tEstado) / DUR_ABRIR
        if (p >= 1) {
          if (s.estado === 'abriendo') s.estado = 'documento'
          else {
            s.estado = 'carpeta'
            s.tIntro = ahora
          }
          s.tEstado = ahora
          permanencia.current.objetivo = 'inicio' // que no pulse nada justo al terminar
        } else if (datos) {
          if (s.estado === 'cerrando') p = 1 - p
          const apertura = suave(p / 0.35),
            crecer = suave((p - 0.3) / 0.7)
          const saliendo = crecer > 0.05 // la hoja pasa delante de la tapa cuando empieza a salir
          dibujarCarpeta(ctx, c, apertura, false, mini, escala, !saliendo)
          const desde = hojaCarpeta(c, apertura, mini)
          if (saliendo && desde) pegar(ctx, datos.normal, mezclar(desde, caja, crecer), escala)
        }
      }

      if (s.estado === 'documento' && datos) {
        // Páginas: plana, o volteándose como un libro
        if (s.cambio) {
          const { desde, hacia, inicio, direccion } = s.cambio
          const k = suave((ahora - inicio) / DUR_PAGINA)
          if (direccion > 0)
            voltear(
              ctx,
              caja,
              paginas[hacia].normal,
              paginas[desde].normal,
              paginas[desde].reverso,
              Math.PI * k,
              escala,
            )
          else
            voltear(
              ctx,
              caja,
              paginas[desde].normal,
              paginas[hacia].normal,
              paginas[hacia].reverso,
              Math.PI * (1 - k),
              escala,
            )
          if (k >= 1) s.cambio = null
        } else pegar(ctx, datos.normal, caja, escala)

        if (!s.tarjeta && !s.cambio && punto && !sobreDom) {
          const enlace = datos.enlaces.findIndex((e) => adentro(pantalla(e.rect), punto))
          if (enlace >= 0) objetivo = `enlace:${enlace}`
          else {
            const i = datos.secciones.findIndex((sec) => adentro(pantalla(sec.rect), punto))
            if (i >= 0) objetivo = `seccion:${i}`
          }
          // Resaltar lo que está bajo el dedo
          if (objetivo?.startsWith('seccion:')) {
            const sec = datos.secciones[Number(objetivo.slice(8))]
            const [x0, y0, x1, y1] = pantalla(sec.rect)
            rellenar(ctx, [x0, y0, x1, y1], AZUL_CLARO, 0.12)
            ctx.strokeStyle = AZUL_CLARO
            ctx.lineWidth = 2 * escala
            ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
            etiqueta(ctx, sec.titulo, x0, y0 - 2 * escala, 16 * escala, escala)
          }
          if (objetivo?.startsWith('enlace:')) {
            const e = datos.enlaces[Number(objetivo.slice(7))]
            const [x0, y0, x1, y1] = pantalla(e.rect)
            const m = 3 * escala
            rellenar(ctx, [x0 - m, y0 - m, x1 + m, y1 + m], DORADO, 0.35)
            ctx.strokeStyle = DORADO
            ctx.lineWidth = 2 * escala
            ctx.strokeRect(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m)
            etiqueta(ctx, nombreEnlace(e.url), x0, y0 - 6 * escala, 16 * escala, escala)
          }
          lupa =
            senalando &&
            Boolean(mano) &&
            adentro(caja, punto) &&
            (!objetivo || objetivo.startsWith('seccion:'))
        }

        // Puntos de página
        paginas.forEach((_, i) => {
          ctx.beginPath()
          ctx.arc(
            ancho / 2 + (i - (paginas.length - 1) / 2) * 26 * escala,
            caja[3] + 16 * escala,
            (i === s.pagina ? 7 : 5) * escala,
            0,
            Math.PI * 2,
          )
          ctx.fillStyle = i === s.pagina ? '#fff' : '#aaaaaa'
          ctx.fill()
        })

        if (lupa && punto) dibujarLupa(ctx, datos.grande, caja, punto, escala)

        const t = s.tarjeta
        if (t) {
          const a = t.progreso(ahora)
          rellenar(ctx, [0, 0, ancho, alto], '#050c14', 0.55 * a)
          t.vigilar(punto, ahora)
          t.dibujar(ctx, datos, ahora, escala)
          if (punto && adentro(t.caja, punto) && a > 0.9 && !sobreDom) {
            // enlaces dentro de la tarjeta
            const pPdf = t.aPdf(punto)
            const k = datos.enlaces.findIndex((e) => adentro(e.rect, pPdf))
            if (k >= 0) {
              objetivo = `enlace:${k}`
              const [x0, y0, x1, y1] = t.aPantalla(datos.enlaces[k].rect)
              ctx.strokeStyle = DORADO
              ctx.lineWidth = 3 * escala
              ctx.strokeRect(x0 - 3 * escala, y0 - 2 * escala, x1 - x0 + 6 * escala, y1 - y0 + 4 * escala)
              etiqueta(ctx, nombreEnlace(datos.enlaces[k].url), x0, y0 - 6 * escala, 18 * escala, escala)
            }
          }
          if (t.terminada(ahora)) s.tarjeta = null
        } else {
          const direccion = deslizar.current.actualizar(centroPalma, abierta, ahora, ancho)
          if (direccion) irA(-direccion) // mano hacia la izquierda = página siguiente
        }
      }

      // ---- Pulsar secciones y enlaces: dedo quieto encima o clic
      const espera = objetivo?.startsWith('enlace:') ? ESPERA_ENLACE : ESPERA_SECCION
      const objetivoPrevio = permanencia.current.objetivo
      let disparo = permanencia.current.actualizar(objetivo, punto, ahora, espera, QUIETO * escala)
      if (objetivo !== objetivoPrevio && objetivo?.startsWith('enlace:')) sonar('tic')
      if (clic && objetivo) disparo = true
      if (disparo && objetivo && datos) {
        if (objetivo.startsWith('enlace:')) abrirEnlace(datos.enlaces[Number(objetivo.slice(7))].url, punto)
        else if (objetivo.startsWith('seccion:')) {
          const sec = datos.secciones[Number(objetivo.slice(8))]
          s.tarjeta = new Tarjeta(sec, pantalla(sec.rect), d.areaTarjeta, ahora, escala)
          sonar('pop')
          const [x0, y0, x1, y1] = pantalla(sec.rect)
          particulas.current.estallido((x0 + x1) / 2, (y0 + y1) / 2, 30, 220, escala)
        }
      }

      // ---- Aviso
      if (s.aviso && ahora < s.aviso.hasta) {
        const tam = 20 * escala
        ctx.save()
        ctx.font = `700 ${tam}px Inter, sans-serif`
        const w = ctx.measureText(s.aviso.texto).width + 24 * escala
        ctx.restore()
        const x = ancho / 2 - w / 2,
          y = d.arriba + 40 * escala
        etiqueta(ctx, s.aviso.texto, x, y, tam, escala)
        ctx.strokeStyle = DORADO
        ctx.lineWidth = 2 * escala
        ctx.strokeRect(x, y - tam - 14 * escala, w, tam + 14 * escala)
      }

      // ---- Partículas, cursor y anillo de progreso
      if (mano && !lupa && !s.tarjeta) particulas.current.rastro(mano.x, mano.y, escala)
      particulas.current.dibujar(ctx, dt)
      if (mano) {
        const progreso = control.sobreControl ? control.progreso : permanencia.current.progreso
        if (progreso > 0) {
          ctx.beginPath()
          ctx.arc(mano.x, mano.y, 30 * escala, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progreso)
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 6 * escala
          ctx.stroke()
        }
        if (!lupa) {
          ctx.beginPath()
          ctx.arc(mano.x, mano.y, 11 * escala, 0, Math.PI * 2)
          ctx.fillStyle = AZUL
          ctx.fill()
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2 * escala
          ctx.stroke()
        }
      }

      const nuevaVista = `${s.estado}|${s.pagina}|${Boolean(s.tarjeta)}|${Boolean(s.cambio)}`
      if (nuevaVista !== firmaVista) {
        firmaVista = nuevaVista
        setVista({
          estado: s.estado,
          pagina: s.pagina,
          tarjeta: Boolean(s.tarjeta),
          cambio: Boolean(s.cambio),
        })
      }
    }
    id = requestAnimationFrame(bucle)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [canvasRef, camara.videoRef, detector.manosRef, carga, abrirEnlace, irA, sonar])

  const aCanvas = (e: React.PointerEvent | React.MouseEvent): Punto | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const r = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    }
  }
  const esControl = (e: React.SyntheticEvent) =>
    e.target instanceof Element && Boolean(e.target.closest('button, a, select'))

  const paginas = docRef.current?.paginas.length ?? 0
  const enDocumento = vista.estado === 'documento'
  const ayuda =
    vista.estado === 'carpeta'
      ? 'Deja el dedo índice sobre la carpeta para abrir la hoja de vida'
      : vista.tarjeta
        ? 'Sube o baja el dedo para leer · Aleja el dedo para cerrar la tarjeta'
        : 'Señala para la lupa · Quédate quieto sobre una sección para ampliarla · Desliza la mano para pasar página'

  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div
          className="escena escena-hoja"
          style={{ '--color': AZUL } as React.CSSProperties}
          onPointerMove={(e) => {
            raton.current.pos = aCanvas(e)
            raton.current.sobreBoton = esControl(e)
          }}
          onPointerLeave={() => {
            raton.current.pos = null
          }}
          onClick={(e) => {
            if (esControl(e)) return
            raton.current.pos = aCanvas(e)
            raton.current.clic = true
          }}
        >
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} aria-label="Hoja de vida interactiva frente a la cámara" />
          <BarraModo
            titulo={vista.estado === 'carpeta' ? 'Documentos' : 'Documentos › Hoja de vida'}
            color={AZUL}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          {disposicion && vista.estado === 'carpeta' && (
            <button
              className="boton-carpeta-hv"
              data-control-mano="carpeta"
              data-espera={ESPERA_CARPETA}
              disabled={carga !== 'listo'}
              onClick={abrirCarpeta}
              style={estiloCaja(disposicion.carpeta, disposicion)}
              aria-label="Abrir la carpeta Documentos con la hoja de vida"
            />
          )}
          {disposicion && enDocumento && !vista.tarjeta && (
            <>
              <button
                className="boton-pagina-hv"
                data-control-mano="anterior"
                disabled={vista.pagina <= 0 || vista.cambio}
                onClick={() => irA(-1)}
                style={estiloCaja(disposicion.anterior, disposicion)}
              >
                <b aria-hidden="true">‹</b>
                Anterior
              </button>
              <button
                className="boton-pagina-hv"
                data-control-mano="siguiente"
                disabled={vista.pagina >= paginas - 1 || vista.cambio}
                onClick={() => irA(1)}
                style={estiloCaja(disposicion.siguiente, disposicion)}
              >
                <b aria-hidden="true">›</b>
                Siguiente
              </button>
            </>
          )}
          {enDocumento && (
            <button className="boton-cerrar-hv" data-control-mano="cerrar" onClick={cerrarDocumento}>
              {vista.tarjeta ? 'Cerrar tarjeta' : 'Cerrar'}
            </button>
          )}
          {bloqueado && (
            <div className="aviso-enlace-hv" role="status">
              El navegador no abrió la pestaña.{' '}
              <a
                href={bloqueado}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setBloqueado(null)}
              >
                {nombreEnlace(bloqueado)}
              </a>
            </div>
          )}
          {!hayMano && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Muestra tu mano, o usa el ratón y el teclado</div>
          )}
          <div className="panel-inferior">
            <span>{ayuda}</span>
            <strong>
              {vista.estado === 'carpeta' || !paginas
                ? 'Documentos'
                : `Página ${vista.pagina + 1} de ${paginas}`}
            </strong>
          </div>
          <EstadoEscena
            camara={camara.estado}
            modelo={detector.estado === 'cargando' ? 'cargando' : 'listo'}
            progreso={detector.progreso}
            mensaje={detector.mensaje}
            detalle={camara.detalle}
            color={AZUL}
            reintentar={camara.iniciar}
          />
        </div>
      </div>
      <TutorialModo
        ruta="hoja-de-vida"
        titulo="Hoja de vida interactiva"
        icono="documento"
        color={AZUL}
        descripcion="Abre la carpeta Documentos con el dedo y explora la hoja de vida: pasa páginas, amplía secciones y abre enlaces."
        pasos={[
          { titulo: 'Abre la carpeta', texto: 'Deja el índice quieto 1 segundo sobre la carpeta.' },
          {
            titulo: 'Pasa de página',
            texto: 'Usa los botones, desliza la mano abierta o las flechas del teclado.',
          },
          {
            titulo: 'Explora',
            texto:
              'Señala con el índice para la lupa; quédate quieto en una sección o un enlace para abrirlo.',
          },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
