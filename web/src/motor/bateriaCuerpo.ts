/**
 * Bateria con el cuerpo (sentado): la camara ve tus piernas y tus manos. Copia de bateria_cuerpo.py.
 *
 * - Mano derecha golpea el muslo izquierdo  -> hi-hat (cerrado o abierto segun el pie izquierdo)
 * - Cualquier mano golpea el muslo derecho  -> redoblante; alternando las dos: redoble
 * - Pie derecho baja                        -> bombo (ademas del pedal)
 * - Pie izquierdo baja                      -> pedal del hi-hat; abajo el hi-hat suena cerrado, arriba abierto
 * - Platillo, toms y crash: circulos arriba de la imagen, se tocan con las manos.
 */
import { texto } from './canvas'
import type { Punto, PuntoPostura } from '../tipos'

// Indices de MediaPipe Pose: (lado izquierdo, lado derecho) segun el modelo
const HOMBRO = [11, 12] as const,
  CADERA = [23, 24] as const,
  RODILLA = [25, 26] as const,
  TOBILLO = [27, 28] as const,
  MUNECA = [15, 16] as const,
  MENIQUE = [17, 18] as const,
  INDICE = [19, 20] as const
type Par = readonly [number, number]
const HUESOS: [number, number][] = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
]
export const ESPERA = 0.12 // segundos minimos entre dos golpes del mismo tambor

/** nombre, posicion (fraccion), radio (fraccion del alto), color */
export const PADS = [
  { nombre: 'Platillo', fx: 0.12, fy: 0.3, fr: 0.11, color: '#e6c828' },
  { nombre: 'Tom 1', fx: 0.38, fy: 0.26, fr: 0.09, color: '#d23c3c' },
  { nombre: 'Tom 2', fx: 0.62, fy: 0.26, fr: 0.09, color: '#e6823c' },
  { nombre: 'Crash', fx: 0.88, fy: 0.3, fr: 0.11, color: '#fadc50' },
]

export type SonidoBateria = 'hhCerrado' | 'hhAbierto' | 'hhPedal' | 'caja' | 'pad0' | 'pad1' | 'pad2' | 'pad3'

export function distanciaASegmento(p: Punto, a: Punto, b: Punto) {
  const abx = b.x - a.x,
    aby = b.y - a.y,
    t = Math.min(1, Math.max(0, ((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby + 1e-9)))
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t))
}

/** Detecta cuando un pie baja (pisa) despues de haberse levantado. */
export class Pie {
  historial: number[] = [] // ~2 segundos de alturas
  abajo = true

  /** Devuelve true en el momento en que el pie vuelve a pisar. */
  actualizar(y: number, umbral: number) {
    this.historial.push(y)
    if (this.historial.length > 60) this.historial.shift()
    const reposo = Math.max(...this.historial), // la posicion mas baja reciente = pie apoyado
      alzado = reposo - y
    if (this.abajo && alzado > umbral) this.abajo = false
    else if (!this.abajo && alzado < umbral * 0.4) {
      this.abajo = true
      return true
    }
    return false
  }
}

/**
 * Una mano que golpea una zona.
 * modo "impacto" (muslos): suena cuando la mano, bajando rapido, se frena sobre la zona;
 *   se rearma al levantar un poco la mano (para tocar rapido sin alejarla mucho).
 * modo "entrada" (circulos en el aire): suena al entrar bajando; se rearma al salir.
 */
export class Golpe {
  armado = true
  bajando = false
  yPrevia: number | null = null
  yBaja: number | null = null
  ultimo = -10
  constructor(
    public modo: 'impacto' | 'entrada' = 'impacto',
    public espera = ESPERA,
  ) {}

  actualizar(p: Punto, distancia: number, radio: number, escala: number, ahora: number) {
    const baja = this.yPrevia === null ? 0 : p.y - this.yPrevia
    this.yPrevia = p.y
    const rapido = escala * 0.015
    if (distancia > radio * 1.4) {
      // lejos: listo para el siguiente golpe
      this.armado = true
      this.bajando = false
      return false
    }
    if (distancia > radio) {
      // acercandose
      this.bajando = baja > rapido
      return false
    }
    if (!this.armado) {
      // ya sono: esperar a que la mano suba un poco
      this.yBaja = this.yBaja === null ? p.y : Math.max(this.yBaja, p.y)
      if (this.modo === 'impacto' && this.yBaja - p.y > escala * 0.07) {
        this.armado = true
        this.bajando = false
      }
      return false
    }
    if (baja > rapido) this.bajando = true
    // entrada: basta con entrar bajando. impacto: se freno o ya esta casi encima del muslo
    const golpe =
      this.modo === 'entrada'
        ? this.bajando
        : this.bajando && (baja <= rapido * 0.3 || distancia < radio * 0.35)
    if (golpe && ahora - this.ultimo > this.espera) {
      this.ultimo = ahora
      this.armado = false
      this.bajando = false
      this.yBaja = p.y
      return true
    }
    return false
  }
}

type Segmento = [Punto, Punto]
type Vista = {
  aviso: string | null
  huesos: Segmento[]
  manos: { nombre: 'izq' | 'der'; p: Punto }[]
  muslos: { izq: Segmento; der: Segmento } | null
  pies: { punto: Punto; abajo: boolean; der: boolean }[]
  hhCerrado: boolean
}

export class BateriaCuerpo {
  pieIzq = new Pie()
  pieDer = new Pie()
  golpeHh = new Golpe()
  // Redoblante: las dos manos pueden golpear el muslo derecho (redobles), con menos espera
  golpeCaja = { izq: new Golpe('impacto', 0.06), der: new Golpe('impacto', 0.06) }
  golpesPad = new Map<string, Golpe>()
  brillo = new Map<string, number>()
  visto = false
  vista: Vista | null = null

  constructor(
    private tocarBombo: (origen: 'camara' | 'pedal') => boolean,
    private sonar: (sonido: SonidoBateria) => void,
  ) {
    for (const m of ['izq', 'der'])
      for (let i = 0; i < PADS.length; i++) this.golpesPad.set(`${m}${i}`, new Golpe('entrada'))
  }

  /** postura: 33 puntos en pixeles de la imagen en espejo, o null si no ve a nadie. */
  procesar(postura: PuntoPostura[] | null, ahora: number, ancho: number, alto: number) {
    const vista: Vista = {
      aviso: null,
      huesos: [],
      manos: [],
      muslos: null,
      pies: [],
      hhCerrado: this.pieIzq.abajo,
    }
    this.vista = vista
    if (!postura) {
      this.visto = false
      vista.aviso = 'No te veo: siéntate frente a la cámara'
      return
    }
    const pts = postura
    // En la imagen espejo tu lado derecho queda a la derecha de la pantalla.
    // Si el modelo los nombra al reves, se intercambian (caderas como referencia).
    const cambiar = pts[CADERA[1]].x < pts[CADERA[0]].x,
      L = (par: Par, der: boolean) => pts[der !== cambiar ? par[1] : par[0]],
      escala = Math.hypot(pts[HOMBRO[0]].x - pts[HOMBRO[1]].x, pts[HOMBRO[0]].y - pts[HOMBRO[1]].y) + 1e-6

    for (const [a, b] of HUESOS) if (pts[a].v > 0.4 && pts[b].v > 0.4) vista.huesos.push([pts[a], pts[b]])

    const manos: Partial<Record<'izq' | 'der', Punto>> = {}
    for (const [nombre, der] of [
      ['izq', false],
      ['der', true],
    ] as const) {
      const partes = [L(MUNECA, der), L(MENIQUE, der), L(INDICE, der)]
      if (Math.min(...partes.map((p) => p.v)) > 0.3)
        manos[nombre] = {
          x: (partes[0].x + partes[1].x + partes[2].x) / 3,
          y: (partes[0].y + partes[1].y + partes[2].y) / 3,
        }
    }

    const cadI = L(CADERA, false),
      cadD = L(CADERA, true),
      rodI = L(RODILLA, false),
      rodD = L(RODILLA, true),
      piernasOk = Math.min(cadI.v, cadD.v, rodI.v, rodD.v) > 0.4
    this.visto = piernasOk
    if (!piernasOk) vista.aviso = 'No veo tus piernas: aleja o inclina la cámara hasta ver tus rodillas'
    else {
      // Muslos: de la mitad hacia la rodilla (donde caen las manos)
      const desde = (c: Punto, r: Punto): Punto => ({
          x: c.x + (r.x - c.x) * 0.3,
          y: c.y + (r.y - c.y) * 0.3,
        }),
        musloI: Segmento = [desde(cadI, rodI), rodI],
        musloD: Segmento = [desde(cadD, rodD), rodD],
        radio = escala * 0.4

      // Pies: el tobillo si se ve; si no, la rodilla (sube cuando levantas el pie)
      for (const [pie, rod, der] of [
        [this.pieIzq, rodI, false],
        [this.pieDer, rodD, true],
      ] as const) {
        const tob = L(TOBILLO, der),
          [punto, umbral] = tob.v > 0.5 ? [tob, escala * 0.12] : [rod, escala * 0.06]
        if (pie.actualizar(punto.y, umbral)) {
          if (der) {
            if (this.tocarBombo('camara')) this.brillo.set('bombo', ahora)
          } else {
            this.sonar('hhPedal')
            this.brillo.set('pedal_hh', ahora)
          }
        }
        vista.pies.push({ punto: { x: punto.x, y: punto.y }, abajo: pie.abajo, der })
      }

      if (manos.der) {
        // mano derecha -> muslo izquierdo = hi-hat
        const d = distanciaASegmento(manos.der, ...musloI)
        if (this.golpeHh.actualizar(manos.der, d, radio, escala, ahora)) {
          this.sonar(this.pieIzq.abajo ? 'hhCerrado' : 'hhAbierto')
          this.brillo.set('hh', ahora)
        }
      }
      for (const mano of ['izq', 'der'] as const) {
        // cualquier mano -> muslo derecho = redoblante
        const p = manos[mano]
        if (!p) continue
        const d = distanciaASegmento(p, ...musloD)
        if (this.golpeCaja[mano].actualizar(p, d, radio, escala, ahora)) {
          this.sonar('caja')
          this.brillo.set('caja', ahora)
        }
      }
      vista.hhCerrado = this.pieIzq.abajo
      vista.muslos = { izq: musloI, der: musloD }
    }

    // Platillo y toms con cualquier mano
    for (const nombre of ['izq', 'der'] as const) {
      const p = manos[nombre]
      if (!p) continue
      PADS.forEach((pad, i) => {
        const d = Math.hypot(p.x - pad.fx * ancho, p.y - pad.fy * alto)
        if (this.golpesPad.get(`${nombre}${i}`)!.actualizar(p, d, pad.fr * alto, escala, ahora)) {
          this.sonar(`pad${i}` as SonidoBateria)
          this.brillo.set(`pad${i}`, ahora)
        }
      })
      vista.manos.push({ nombre, p })
    }
  }

  // ---------- dibujo ----------
  luz(clave: string, ahora: number, dura = 0.25) {
    return Math.max(0, 1 - (ahora - (this.brillo.get(clave) ?? -9)) / dura)
  }

  dibujar(ctx: CanvasRenderingContext2D, ahora: number, ancho: number, alto: number, s: number) {
    const tam = (n: number) => Math.max(11, n * s)
    PADS.forEach((pad, i) => {
      const x = pad.fx * ancho,
        y = pad.fy * alto,
        r = pad.fr * alto,
        luz = this.luz(`pad${i}`, ahora)
      ctx.globalAlpha = 0.5 + 0.45 * luz
      ctx.beginPath()
      ctx.arc(x, y, r * (1 + 0.12 * luz), 0, Math.PI * 2)
      ctx.fillStyle = pad.color
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = (luz ? 3 : 2) * Math.max(s, 0.6)
      ctx.stroke()
      texto(ctx, pad.nombre, x, y, tam(20), { centro: true, peso: 800 })
    })
    const v = this.vista
    if (!v) return
    ctx.save()
    ctx.strokeStyle = 'rgba(220,220,220,.9)'
    ctx.lineWidth = Math.max(1, 2 * s)
    ctx.lineCap = 'round'
    for (const [a, b] of v.huesos) {
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    ctx.restore()
    for (const pie of v.pies) {
      const clave = pie.der ? 'bombo' : 'pedal_hh',
        luz = this.luz(clave, ahora),
        color = luz ? '#ff783c' : pie.abajo ? '#5ac85a' : '#787878'
      ctx.beginPath()
      ctx.arc(pie.punto.x, pie.punto.y, (18 + 10 * luz) * s, 0, Math.PI * 2)
      if (pie.abajo || luz) {
        ctx.fillStyle = color
        ctx.fill()
      } else {
        ctx.strokeStyle = color
        ctx.lineWidth = 3 * s
        ctx.stroke()
      }
      texto(ctx, pie.der ? 'Bombo' : 'Pedal hi-hat', pie.punto.x, pie.punto.y + 36 * s, tam(18), {
        centro: true,
        peso: 800,
      })
    }
    if (v.muslos) {
      this.dibujarMuslo(
        ctx,
        v.muslos.izq,
        [200, 200, 200],
        'hh',
        v.hhCerrado ? 'Hi-hat (cerrado)' : 'Hi-hat (abierto)',
        ahora,
        s,
      )
      this.dibujarMuslo(ctx, v.muslos.der, [255, 255, 255], 'caja', 'Redoblante', ahora, s)
    }
    for (const { nombre, p } of v.manos) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 14 * s, 0, Math.PI * 2)
      ctx.fillStyle = '#ffdc00'
      ctx.fill()
      texto(ctx, nombre === 'der' ? 'D' : 'I', p.x, p.y, tam(18), { centro: true, peso: 800, color: '#000' })
    }
    if (v.aviso) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'
      ctx.fillRect(0, alto / 2 - 35 * s, ancho, 70 * s)
      texto(ctx, v.aviso, ancho / 2, alto / 2, tam(30), { centro: true, peso: 800 })
    }
  }

  private dibujarMuslo(
    ctx: CanvasRenderingContext2D,
    [a, b]: Segmento,
    color: [number, number, number],
    clave: string,
    rotulo: string,
    ahora: number,
    s: number,
  ) {
    const luz = this.luz(clave, ahora),
      [r, g, bl] = color.map((c, i) => Math.round(c * (1 - luz) + [255, 180, 60][i] * luz))
    ctx.save()
    ctx.strokeStyle = `rgb(${r},${g},${bl})`
    ctx.lineWidth = (18 + 14 * luz) * s
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
    ctx.restore()
    texto(ctx, rotulo, (a.x + b.x) / 2, (a.y + b.y) / 2 - 30 * s, Math.max(11, 20 * s), {
      centro: true,
      peso: 800,
    })
  }
}
