import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useCamara } from '../hooks/useCamara'
import { useDetectorManos } from '../hooks/useDetectorManos'
import { useTutorial } from '../hooks/useTutorial'
import { useVision } from '../hooks/useVision'
import { prepararCanvas, dibujarVideo, aPixeles, dibujarEsqueleto, panel, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco, dentro } from '../motor/geometria'
import { combinarDetectores, dibujarCursor } from '../motor/ayudasFase3'
import { Calcomania, crearCalcomania } from '../motor/recorte'
import type { Punto } from '../tipos'
import '../estilos/fase3-a.css'

const COLOR = '#6d4c41'
const ESPERA_RECORTE = 2.0
const ESPERA_RATON = 0.2
const LADO_MINIMO = 60

type Pendiente = { lazo: Punto[]; cuando: number }
type Entrada = {
  clave: string
  punto: Punto
  pellizcando: boolean
  evento: 'toma' | 'suelta' | null
  esRaton: boolean
}

function trazar(
  ctx: CanvasRenderingContext2D,
  lazo: Punto[],
  cerrado: boolean,
  color: string,
  grosor: number,
) {
  if (lazo.length < 2) return
  ctx.save()
  ctx.beginPath()
  lazo.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  if (cerrado) ctx.closePath()
  ctx.strokeStyle = color
  ctx.lineWidth = grosor
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.setLineDash(cerrado ? [] : [10 * (grosor / 2), 6 * (grosor / 2)])
  ctx.shadowColor = 'rgba(0,0,0,.6)'
  ctx.shadowBlur = 4
  ctx.stroke()
  ctx.restore()
}

function limites(lazo: Punto[]) {
  const xs = lazo.map((p) => p.x),
    ys = lazo.map((p) => p.y)
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}

export function Recortar() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camara = useCamara()
  const activo = camara.estado === 'lista'
  const detector = useDetectorManos(camara.videoRef, activo, 2)
  const recortador = useVision(camara.videoRef, activo, 'interactivo', false)
  const solicitarRef = useRef(recortador.solicitar)
  solicitarRef.current = recortador.solicitar
  const recortadorListo = useRef(false)
  recortadorListo.current = recortador.estado === 'listo'
  const tutorial = useTutorial()

  const calcos = useRef<Calcomania[]>([])
  const cursores = useRef(new Map<string, Punto>())
  const trazando = useRef(new Map<string, Punto[]>()) // mano -> puntos del lazo
  const pendiente = useRef<Pendiente | null>(null)
  const recortando = useRef(false)
  const aviso = useRef({ texto: '', hasta: 0 })
  const raton = useRef<{ punto: Punto | null; abajo: boolean; eventos: ('toma' | 'suelta')[] }>({
    punto: null,
    abajo: false,
    eventos: [],
  })
  const controles = useRef(new ControlesMano())
  const pellizco = useRef(new Pellizco())
  const [numCalcos, setNumCalcos] = useState(0)
  const [hayManos, setHayManos] = useState(false)

  const borrarUltima = useCallback(() => {
    calcos.current.pop()
    setNumCalcos(calcos.current.length)
  }, [])
  const borrarTodas = useCallback(() => {
    calcos.current = []
    setNumCalcos(0)
  }, [])

  // Teclas de recortar.py: z quita la ultima, c borra todas
  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return
      if (e.key.toLowerCase() === 'z') borrarUltima()
      if (e.key.toLowerCase() === 'c') borrarTodas()
    }
    window.addEventListener('keydown', teclado)
    return () => window.removeEventListener('keydown', teclado)
  }, [borrarUltima, borrarTodas])

  useEffect(() => {
    let id = 0,
      manosPrevias = false,
      calcosPrevias = 0
    const avisar = (textoAviso: string, segundos: number) => {
      aviso.current = { texto: textoAviso, hasta: performance.now() / 1000 + segundos }
    }
    const recortar = async (
      lazo: Punto[],
      video: HTMLVideoElement,
      ancho: number,
      alto: number,
      escala: number,
    ) => {
      recortando.current = true
      // Foto limpia (sin dibujos) en el momento del recorte, como "limpio" en Python
      const limpio = document.createElement('canvas')
      limpio.width = ancho
      limpio.height = alto
      dibujarVideo(limpio.getContext('2d')!, video, ancho, alto)
      let mascara = null
      if (recortadorListo.current) {
        try {
          const r = await solicitarRef.current(lazo.map((p) => ({ x: p.x / ancho, y: p.y / alto })))
          mascara = r?.mascara ?? null
        } catch {
          mascara = null
        }
      }
      const resultado = crearCalcomania(limpio, lazo, mascara, escala)
      if (resultado) {
        calcos.current.push(resultado.calcomania)
        avisar('¡Listo! Pellizca la calcomanía para moverla', 2.5)
      } else avisar('No pude recortar nada ahí. Prueba con un lazo más ajustado.', 3)
      recortando.current = false
    }

    const dibujar = (ahora: number) => {
      id = requestAnimationFrame(dibujar)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const segundos = ahora / 1000
      const fondoPapelera = alto - 78
      const papelera: [number, number, number, number] = [
        ancho / 2 - 90 * escala,
        fondoPapelera - 70 * escala,
        ancho / 2 + 90 * escala,
        fondoPapelera,
      ]
      const cur = cursores.current,
        traz = trazando.current
      const lista = calcos.current

      const soltar = (clave: string) => {
        for (const k of [...lista]) {
          if (!k.agarres.has(clave)) continue
          k.agarres.delete(clave)
          k.base = null
          if (!k.agarres.size && dentro(papelera, k.centro)) lista.splice(lista.indexOf(k), 1)
          for (const otra of k.agarres.keys()) {
            const c = cur.get(otra)
            if (c) k.agarres.set(otra, { x: k.centro.x - c.x, y: k.centro.y - c.y })
          }
        }
      }

      // Entradas: cada mano (punta del indice suavizada) y el raton
      const entradas: Entrada[] = []
      const vistas = new Set<string>()
      const manos = detector.manosRef.current
      for (const mano of manos) {
        const pts = aPixeles(mano.puntos, ancho, alto)
        const previo = cur.get(mano.clave)
        const c = previo
          ? { x: 0.5 * previo.x + 0.5 * pts[8].x, y: 0.5 * previo.y + 0.5 * pts[8].y }
          : { x: pts[8].x, y: pts[8].y }
        cur.set(mano.clave, c)
        vistas.add(mano.clave)
        const { activo: pellizcando, evento } = pellizco.current.actualizar(mano.clave, pts)
        dibujarEsqueleto(ctx, pts, escala)
        entradas.push({ clave: mano.clave, punto: c, pellizcando, evento, esRaton: false })
      }
      const r = raton.current
      if (r.punto) {
        cur.set('raton', r.punto)
        vistas.add('raton')
        entradas.push({
          clave: 'raton',
          punto: r.punto,
          pellizcando: r.abajo,
          evento: r.eventos.shift() ?? null,
          esRaton: true,
        })
      }
      for (const clave of [...cur.keys()])
        if (!vistas.has(clave)) {
          soltar(clave)
          traz.delete(clave)
          cur.delete(clave)
          pellizco.current.olvidar(clave)
        }

      // Botones con la primera mano (si no esta dibujando ni sujetando una calcomania)
      const primera = entradas.find((e) => !e.esRaton)
      const libre = primera && !traz.has(primera.clave) && !lista.some((k) => k.agarres.has(primera.clave))
      const control = controles.current.actualizar(
        canvas,
        libre ? primera.punto : null,
        segundos,
        Boolean(libre && primera.evento === 'toma'),
        0.8,
        35 * escala,
      )

      for (const e of entradas) {
        if (e.evento === 'toma') {
          if (e === primera && libre && control.sobreControl) continue
          const tomada = [...lista].reverse().find((k) => k.contiene(e.punto))
          if (tomada) {
            tomada.agarres.set(e.clave, { x: tomada.centro.x - e.punto.x, y: tomada.centro.y - e.punto.y })
            tomada.base = null
            lista.splice(lista.indexOf(tomada), 1)
            lista.push(tomada)
          } else if (!pendiente.current && !recortando.current) traz.set(e.clave, [{ ...e.punto }])
        } else if (e.evento === 'suelta') {
          const lazo = traz.get(e.clave)
          if (lazo) {
            traz.delete(e.clave)
            lazo.push({ ...e.punto })
            const { x0, y0, x1, y1 } = limites(lazo)
            if (lazo.length >= 3 && x1 - x0 >= LADO_MINIMO * escala && y1 - y0 >= LADO_MINIMO * escala)
              pendiente.current = { lazo, cuando: segundos + (e.esRaton ? ESPERA_RATON : ESPERA_RECORTE) }
          }
          soltar(e.clave)
          if (e.esRaton && !r.abajo && !r.eventos.length) r.punto = null
        } else if (e.pellizcando) {
          const lazo = traz.get(e.clave)
          const ultimo = lazo?.[lazo.length - 1]
          if (lazo && ultimo && Math.hypot(e.punto.x - ultimo.x, e.punto.y - ultimo.y) > 3 * escala)
            lazo.push({ ...e.punto })
        }
      }

      // Mover y escalar calcomanias (con las dos manos cambia el tamano)
      for (const k of lista) {
        const ks = [...k.agarres.keys()].filter((m) => cur.has(m))
        if (ks.length === 1) {
          const c = cur.get(ks[0])!,
            o = k.agarres.get(ks[0])!
          k.centro = { x: c.x + o.x, y: c.y + o.y }
        } else if (ks.length >= 2) {
          const a = cur.get(ks[0])!,
            b = cur.get(ks[1])!
          const d = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1)
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          k.base ??= { d, e: k.escala, m, c: { ...k.centro } }
          k.escala = Math.min(4, Math.max(0.2, (k.base.e * d) / k.base.d))
          k.centro = { x: k.base.c.x + m.x - k.base.m.x, y: k.base.c.y + m.y - k.base.m.y }
        }
      }

      // Recorte pendiente
      const p = pendiente.current
      if (p) {
        trazar(ctx, p.lazo, true, 'rgb(255,220,0)', 3 * escala)
        if (segundos >= p.cuando) {
          pendiente.current = null
          void recortar(p.lazo, video, ancho, alto, escala)
        } else {
          const { x0, y0, x1 } = limites(p.lazo)
          texto(
            ctx,
            `Retira la mano... ${Math.ceil(p.cuando - segundos)}`,
            (x0 + x1) / 2,
            Math.max(y0 - 30 * escala, 140 * escala),
            30 * escala,
            { centro: true, peso: 800, color: 'rgb(255,230,120)' },
          )
        }
      }
      for (const [clave, lazo] of traz) if (cur.has(clave)) trazar(ctx, lazo, false, '#fff', 3 * escala)

      const tomadas = lista.filter((k) => k.agarres.size)
      if (tomadas.length) {
        const sobre = tomadas.some((k) => dentro(papelera, k.centro))
        const [px0, py0, px1, py1] = papelera
        panel(
          ctx,
          px0,
          py0,
          px1 - px0,
          py1 - py0,
          14 * escala,
          sobre ? 'rgba(200,40,40,.78)' : 'rgba(60,60,60,.72)',
        )
        texto(ctx, 'Papelera', (px0 + px1) / 2, (py0 + py1) / 2, 26 * escala, { centro: true, peso: 800 })
      }
      for (const k of lista) k.dibujar(ctx, escala)

      for (const e of entradas)
        if (!e.esRaton)
          dibujarCursor(ctx, e.punto, e === primera ? control.progreso : 0, escala, COLOR, e.pellizcando)

      if (recortando.current) {
        panel(ctx, 0, alto / 2 - 40 * escala, ancho, 80 * escala, 0, 'rgba(0,0,0,.6)')
        texto(ctx, 'Recortando...', ancho / 2, alto / 2, 40 * escala, { centro: true, peso: 800 })
      }
      if (aviso.current.hasta > segundos) {
        ctx.save()
        ctx.font = `800 ${28 * escala}px Inter, sans-serif`
        const w = ctx.measureText(aviso.current.texto).width + 40 * escala
        ctx.restore()
        panel(ctx, ancho / 2 - w / 2, 118 * escala, w, 48 * escala, 14 * escala)
        texto(ctx, aviso.current.texto, ancho / 2, 142 * escala, 28 * escala, { centro: true, peso: 800 })
      }

      if (Boolean(manos.length) !== manosPrevias) {
        manosPrevias = Boolean(manos.length)
        setHayManos(manosPrevias)
      }
      if (lista.length !== calcosPrevias) {
        calcosPrevias = lista.length
        setNumCalcos(calcosPrevias)
      }
    }
    id = requestAnimationFrame(dibujar)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [camara.videoRef, detector.manosRef])

  // El raton (o el dedo en pantallas tactiles) funciona como una mano que pellizca
  const aLienzo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget,
      caja = c.getBoundingClientRect()
    return {
      x: ((e.clientX - caja.left) / caja.width) * c.width,
      y: ((e.clientY - caja.top) / caja.height) * c.height,
    }
  }
  const alBajar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    raton.current.punto = aLienzo(e)
    raton.current.abajo = true
    raton.current.eventos.push('toma')
  }
  const alMover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (raton.current.abajo) raton.current.punto = aLienzo(e)
  }
  const alSubir = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!raton.current.abajo) return
    raton.current.punto = aLienzo(e)
    raton.current.abajo = false
    raton.current.eventos.push('suelta')
  }

  // El recortador inteligente es opcional: si falla, se recorta con la forma del lazo
  const estado = combinarDetectores(detector)
  const textoRecortador =
    recortador.estado === 'listo'
      ? 'recorte inteligente'
      : recortador.estado === 'error'
        ? 'recorte con el lazo'
        : 'cargando recortador…'

  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas
            ref={canvasRef}
            aria-label="Cámara para recortar objetos"
            onPointerDown={alBajar}
            onPointerMove={alMover}
            onPointerUp={alSubir}
            onPointerCancel={alSubir}
          />
          <BarraModo
            titulo="Recortar objetos"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="acciones-recorte">
            <button
              className="herramienta"
              data-control-mano="deshacer"
              disabled={!numCalcos}
              onClick={borrarUltima}
            >
              Quitar última (z)
            </button>
            <button
              className="herramienta"
              data-control-mano="borrar-todo"
              disabled={!numCalcos}
              onClick={borrarTodas}
            >
              Borrar todas (c)
            </button>
          </div>
          {!hayManos && !numCalcos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado aviso-fase3">Muestra una mano o usa el ratón</div>
          )}
          <div className="panel-inferior">
            <span>
              Pellizca y dibuja un lazo alrededor de un objeto (o usa el ratón) · pellizca una calcomanía para
              moverla; con las dos manos cambias su tamaño
            </span>
            <strong>
              {numCalcos} calcomanía{numCalcos !== 1 ? 's' : ''} · {textoRecortador}
            </strong>
          </div>
          <EstadoEscena
            camara={camara.estado}
            modelo={estado.estado}
            progreso={estado.progreso}
            mensaje={estado.mensaje}
            detalle={camara.detalle}
            color={COLOR}
            reintentar={camara.iniciar}
          />
        </div>
      </div>
      <TutorialModo
        ruta="recortar"
        titulo="Recorta objetos reales"
        icono="recortar"
        color={COLOR}
        descripcion="Encierra un objeto con un lazo y conviértelo en una calcomanía que puedes mover, agrandar o tirar a la papelera."
        pasos={[
          {
            titulo: 'Dibuja el lazo',
            texto:
              'Pellizca (pulgar + índice) en un espacio vacío y rodea el objeto. También puedes arrastrar con el ratón.',
          },
          { titulo: 'Retira la mano', texto: 'Suelta los dedos y quita la mano: en 2 segundos se recorta.' },
          {
            titulo: 'Juega con la calcomanía',
            texto:
              'Pellízcala para moverla, usa las dos manos para cambiar su tamaño y llévala a la papelera para borrarla.',
          },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
