import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { aPixeles, dibujarEsqueleto, dibujarVideo, panel, prepararCanvas, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { dentro, Pellizco } from '../motor/geometria'
import { dibujarFigura, NOMBRES, type NombreFigura } from '../motor/figuras'
import type { Punto } from '../tipos'

const COLOR = '#00a884'
type EstadoMano = { cursor: Punto; pellizco: boolean }
type Figura = {
  nombre: NombreFigura
  centro: Punto
  tam: number
  angulo: number
  agarres: Map<string, Punto>
  base?: { d: number; a: number; t: number; ang: number; m: Punto; c: Punto }
}
export function Figuras() {
  const { canvasRef, camara, detector } = useModoManos(2),
    tutorial = useTutorial(),
    [menu, setMenu] = useState(false),
    [cantidad, setCantidad] = useState(0),
    [hayManos, setHayManos] = useState(false)
  const figuras = useRef<Figura[]>([]),
    manosEstado = useRef(new Map<string, EstadoMano>()),
    pellizco = useRef(new Pellizco()),
    controles = useRef(new ControlesMano()),
    ultimoResultado = useRef(-1),
    cursorPrincipal = useRef<Punto | null>(null),
    dimensiones = useRef({ ancho: 1280, alto: 720, escala: 1 })
  const soltar = useCallback((clave: string) => {
    const { ancho, alto, escala } = dimensiones.current
    const papelera: [number, number, number, number] = [
      ancho / 2 - 90 * escala,
      alto - 80 * escala,
      ancho / 2 + 90 * escala,
      alto - 10 * escala,
    ]
    for (const f of [...figuras.current])
      if (f.agarres.has(clave)) {
        f.agarres.delete(clave)
        f.base = undefined
        if (!f.agarres.size && dentro(papelera, f.centro))
          figuras.current = figuras.current.filter((x) => x !== f)
        for (const otra of f.agarres.keys()) {
          const e = manosEstado.current.get(otra)
          if (e) f.agarres.set(otra, { x: f.centro.x - e.cursor.x, y: f.centro.y - e.cursor.y })
        }
      }
    setCantidad(figuras.current.length)
  }, [])
  const crear = useCallback(
    (nombre: NombreFigura) => {
      const { ancho, alto, escala } = dimensiones.current,
        p = cursorPrincipal.current ?? { x: ancho / 2, y: alto / 2 },
        f: Figura = { nombre, centro: { ...p }, tam: 70 * escala, angulo: 0, agarres: new Map() }
      const primera = detector.manosRef.current[0],
        e = primera ? manosEstado.current.get(primera.clave) : null
      if (primera && e?.pellizco) f.agarres.set(primera.clave, { x: 0, y: 0 })
      figuras.current.push(f)
      setCantidad(figuras.current.length)
      setMenu(false)
    },
    [detector.manosRef],
  )
  const borrar = () => {
      figuras.current = []
      setCantidad(0)
    },
    deshacer = () => {
      figuras.current.pop()
      setCantidad(figuras.current.length)
    }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'm') setMenu((v) => !v)
      if (e.key.toLowerCase() === 'c') borrar()
      if (e.key.toLowerCase() === 'z') deshacer()
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])
  useEffect(() => {
    let id = 0,
      prev = false
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dimensiones.current = { ancho, alto, escala }
      dibujarVideo(ctx, video, ancho, alto)
      const manos = detector.manosRef.current,
        nueva = ultimoResultado.current !== detector.resultadoIdRef.current
      ultimoResultado.current = detector.resultadoIdRef.current
      const vistas = new Set<string>(),
        eventos: { tipo: 'toma' | 'suelta'; clave: string }[] = []
      if (nueva)
        for (const mano of manos) {
          vistas.add(mano.clave)
          const pts = aPixeles(mano.puntos, ancho, alto),
            ant = manosEstado.current.get(mano.clave),
            cursor = ant
              ? { x: ant.cursor.x * 0.5 + pts[8].x * 0.5, y: ant.cursor.y * 0.5 + pts[8].y * 0.5 }
              : pts[8],
            r = pellizco.current.actualizar(mano.clave, pts)
          manosEstado.current.set(mano.clave, { cursor, pellizco: r.activo })
          if (r.evento) eventos.push({ tipo: r.evento, clave: mano.clave })
        }
      if (nueva)
        for (const clave of [...manosEstado.current.keys()])
          if (!vistas.has(clave)) {
            soltar(clave)
            manosEstado.current.delete(clave)
            pellizco.current.olvidar(clave)
          }
      const primera = manos[0],
        ePrimera = primera ? manosEstado.current.get(primera.clave) : null
      cursorPrincipal.current = ePrimera?.cursor ?? null
      const tomaPrimera = eventos.some((e) => e.clave === primera?.clave && e.tipo === 'toma'),
        control = controles.current.actualizar(
          canvas,
          cursorPrincipal.current,
          ms / 1000,
          tomaPrimera,
          0.7,
          35 * escala,
        )
      for (const ev of eventos) {
        const e = manosEstado.current.get(ev.clave)
        if (!e) continue
        if (ev.tipo === 'suelta') {
          soltar(ev.clave)
          continue
        }
        if (ev.clave === primera?.clave && control.sobreControl) continue
        if (menu) {
          setMenu(false)
          continue
        }
        for (let i = figuras.current.length - 1; i >= 0; i--) {
          const f = figuras.current[i]
          if (Math.hypot(e.cursor.x - f.centro.x, e.cursor.y - f.centro.y) < f.tam * 1.05) {
            f.agarres.set(ev.clave, { x: f.centro.x - e.cursor.x, y: f.centro.y - e.cursor.y })
            f.base = undefined
            figuras.current.splice(i, 1)
            figuras.current.push(f)
            break
          }
        }
      }
      for (const f of figuras.current) {
        const ks = [...f.agarres.keys()].filter((k) => manosEstado.current.has(k))
        if (ks.length === 1) {
          const e = manosEstado.current.get(ks[0])!,
            d = f.agarres.get(ks[0])!
          f.centro = { x: e.cursor.x + d.x, y: e.cursor.y + d.y }
          f.base = undefined
        } else if (ks.length >= 2) {
          const a = manosEstado.current.get(ks[0])!.cursor,
            b = manosEstado.current.get(ks[1])!.cursor,
            d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
            ang = Math.atan2(b.y - a.y, b.x - a.x),
            m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          if (!f.base) f.base = { d, a: ang, t: f.tam, ang: f.angulo, m: { ...m }, c: { ...f.centro } }
          const base = f.base
          f.tam = Math.max(20 * escala, Math.min(350 * escala, (base.t * d) / base.d))
          f.angulo = base.ang + ang - base.a
          f.centro = { x: base.c.x + m.x - base.m.x, y: base.c.y + m.y - base.m.y }
        }
      }
      const papelera: [number, number, number, number] = [
          ancho / 2 - 90 * escala,
          alto - 80 * escala,
          ancho / 2 + 90 * escala,
          alto - 10 * escala,
        ],
        tomada = figuras.current.some((f) => f.agarres.size),
        sobre = figuras.current.some((f) => f.agarres.size && dentro(papelera, f.centro))
      if (tomada) {
        panel(
          ctx,
          papelera[0],
          papelera[1],
          papelera[2] - papelera[0],
          papelera[3] - papelera[1],
          12 * escala,
          sobre ? 'rgba(210,50,65,.82)' : 'rgba(40,40,45,.72)',
        )
        texto(ctx, 'Papelera', ancho / 2, papelera[1] + 34 * escala, 22 * escala, { centro: true, peso: 800 })
      }
      for (const f of figuras.current) {
        dibujarFigura(ctx, f.nombre, f.centro.x, f.centro.y, f.tam, f.angulo)
        if (f.agarres.size) {
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2 * escala
          ctx.beginPath()
          ctx.arc(f.centro.x, f.centro.y, f.tam * 1.15, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
      for (const mano of manos) {
        const pts = aPixeles(mano.puntos, ancho, alto),
          e = manosEstado.current.get(mano.clave)
        dibujarEsqueleto(ctx, pts, escala)
        if (e) {
          ctx.beginPath()
          ctx.arc(e.cursor.x, e.cursor.y, 10 * escala, 0, Math.PI * 2)
          ctx.fillStyle = e.pellizco ? '#fff' : 'rgba(255,255,255,.15)'
          ctx.fill()
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2 * escala
          ctx.stroke()
        }
      }
      if (cursorPrincipal.current && control.progreso > 0) {
        ctx.beginPath()
        ctx.arc(
          cursorPrincipal.current.x,
          cursorPrincipal.current.y,
          24 * escala,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * control.progreso,
        )
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 5 * escala
        ctx.stroke()
      }
      if (Boolean(manos.length) !== prev) {
        prev = Boolean(manos.length)
        setHayManos(prev)
      }
    }
    id = requestAnimationFrame(bucle)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [camara.videoRef, canvasRef, detector.manosRef, detector.resultadoIdRef, menu, soltar])
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Figuras"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <button
            className="boton-cristal boton-menu-figuras"
            data-control-mano="menu-figuras"
            data-espera="0.7"
            onClick={() => setMenu((v) => !v)}
          >
            {menu ? 'Cerrar' : 'Figuras'}
          </button>
          {menu && (
            <div className="menu-figuras" role="dialog" aria-label="Elegir figura">
              {NOMBRES.map((n) => (
                <button key={n} data-control-mano={`figura-${n}`} data-espera="0.7" onClick={() => crear(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
          {!hayManos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Muestra una o dos manos para mover figuras</div>
          )}
          <div className="panel-inferior">
            <span>Pellizca para tomar · dos manos cambian tamaño y giro · M abre el menú</span>
            <strong>
              {cantidad} {cantidad === 1 ? 'figura' : 'figuras'}
            </strong>
          </div>
          <EstadoEscena
            camara={camara.estado}
            modelo={detector.estado}
            progreso={detector.progreso}
            mensaje={detector.mensaje}
            detalle={camara.detalle}
            color={COLOR}
            reintentar={camara.iniciar}
          />
        </div>
      </div>
      <TutorialModo
        ruta="figuras"
        titulo="Figuras"
        icono="figuras"
        color={COLOR}
        descripcion="Coloca doce figuras y manipúlalas directamente con las manos."
        pasos={[
          { titulo: 'Abre el menú', texto: 'Deja el índice 0,7 s sobre Figuras, pellizca o haz clic.' },
          { titulo: 'Toma y mueve', texto: 'Pellizca una figura para arrastrarla.' },
          { titulo: 'Transforma', texto: 'Tómala con dos manos para girar y cambiar su tamaño.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
