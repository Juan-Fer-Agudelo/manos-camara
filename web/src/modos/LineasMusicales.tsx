import { useEffect, useMemo, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { aPixeles, dibujarEsqueleto, dibujarVideo, prepararCanvas } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { useAudio } from '../motor/Audio'
import { tono } from '../motor/sintesis'
import { colorNota, cruza, distanciaLinea, largoTrazo, notaPorAltura } from '../motor/lineasMusicales'
import type { Punto } from '../tipos'

const COLOR = '#7c4dff'
type Linea = { pts: Punto[]; nota: number; color: string; toque: number; cerca: Map<string, boolean> }
type EstadoMano = { pellizco: boolean; trazo: Punto[]; suave: Punto | null; prev: Punto | null }
const semitonos = [-12, -10, -8, -5, -3, 0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]

export function LineasMusicales() {
  const { canvasRef, camara, detector } = useModoManos(2),
    tutorial = useTutorial(),
    audio = useAudio()
  const sonidos = useMemo(
    () =>
      semitonos.map((s) =>
        tono(
          261.63 * 2 ** (s / 12),
          2.5,
          [
            [1, 1],
            [2, 0.5],
            [3, 0.25],
            [4, 0.12],
          ],
          2,
        ),
      ),
    [],
  )
  const lineas = useRef<Linea[]>([]),
    estados = useRef(new Map<string, EstadoMano>()),
    ultimoResultado = useRef(-1),
    controles = useRef(new ControlesMano())
  const [cantidad, setCantidad] = useState(0),
    [hayManos, setHayManos] = useState(false)
  const borrar = () => {
      lineas.current = []
      setCantidad(0)
    },
    deshacer = () => {
      lineas.current.pop()
      setCantidad(lineas.current.length)
    }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c') borrar()
      if (e.key.toLowerCase() === 'z') deshacer()
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])
  useEffect(() => {
    let id = 0,
      prevManos = false
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const ahora = ms / 1000,
        manos = detector.manosRef.current,
        nueva = ultimoResultado.current !== detector.resultadoIdRef.current
      ultimoResultado.current = detector.resultadoIdRef.current
      const vistas = new Set<string>()
      let tomaControl = false
      if (nueva)
        for (const mano of manos) {
          vistas.add(mano.clave)
          const pts = aPixeles(mano.puntos, ancho, alto),
            e = estados.current.get(mano.clave) ?? { pellizco: false, trazo: [], suave: null, prev: null }
          estados.current.set(mano.clave, e)
          const razon =
              Math.hypot(pts[4].x - pts[8].x, pts[4].y - pts[8].y) /
              (Math.hypot(pts[0].x - pts[9].x, pts[0].y - pts[9].y) + 1e-6),
            antes = e.pellizco
          e.pellizco = razon < (antes ? 0.45 : 0.3)
          if (!antes && e.pellizco && mano === manos[0]) tomaControl = true
          if (e.pellizco) {
            const medio = { x: (pts[4].x + pts[8].x) / 2, y: (pts[4].y + pts[8].y) / 2 }
            e.suave = e.suave
              ? { x: e.suave.x * 0.5 + medio.x * 0.5, y: e.suave.y * 0.5 + medio.y * 0.5 }
              : medio
            if (
              !e.trazo.length ||
              Math.hypot(e.suave.x - e.trazo.at(-1)!.x, e.suave.y - e.trazo.at(-1)!.y) > 4 * escala
            )
              e.trazo.push({ ...e.suave })
            e.prev = null
          } else {
            if (antes) {
              if (largoTrazo(e.trazo) >= 40 * escala) {
                const nota = notaPorAltura(e.trazo.reduce((s, p) => s + p.y, 0) / e.trazo.length, alto),
                  l = {
                    pts: e.trazo.map((p) => ({ ...p })),
                    nota,
                    color: colorNota(nota),
                    toque: -10,
                    cerca: new Map([[mano.clave, true]]),
                  }
                lineas.current.push(l)
                setCantidad(lineas.current.length)
              }
              e.trazo = []
              e.suave = null
            }
            const punta = pts[8]
            for (const l of lineas.current) {
              const dentro = distanciaLinea(punta, l.pts) < 18 * escala,
                estaba = l.cerca.get(mano.clave) ?? false,
                atraviesa = e.prev ? cruza(e.prev, punta, l.pts) : false
              if (!estaba && (dentro || atraviesa)) {
                l.toque = ahora
                audio.reproducir(sonidos[l.nota], 0.45, (punta.x / ancho) * 2 - 1)
              }
              l.cerca.set(mano.clave, dentro)
            }
            e.prev = { ...punta }
          }
        }
      if (nueva)
        for (const [clave, e] of estados.current) {
          if (!vistas.has(clave)) {
            if (e.pellizco && e.trazo.length > 1) {
              const nota = notaPorAltura(e.trazo.reduce((s, p) => s + p.y, 0) / e.trazo.length, alto)
              lineas.current.push({
                pts: e.trazo.map((p) => ({ ...p })),
                nota,
                color: colorNota(nota),
                toque: -10,
                cerca: new Map(),
              })
              setCantidad(lineas.current.length)
            }
            estados.current.delete(clave)
            for (const l of lineas.current) l.cerca.delete(clave)
          }
        }
      for (const l of lineas.current) {
        const t = ahora - l.toque,
          pts = l.pts.map((p) => ({ ...p }))
        if (t < 1.5 && pts.length > 2) {
          for (let i = 0; i < pts.length; i++) {
            const ant = pts[Math.max(0, i - 1)],
              sig = pts[Math.min(pts.length - 1, i + 1)],
              dx = sig.x - ant.x,
              dy = sig.y - ant.y,
              n = Math.hypot(dx, dy) || 1,
              s = i / (pts.length - 1),
              amp = 14 * escala * Math.exp(-t * 3) * Math.sin(Math.PI * s) * Math.sin(2 * Math.PI * 11 * t)
            pts[i].x += (-dy / n) * amp
            pts[i].y += (dx / n) * amp
          }
          const brillo = Math.exp(-t * 3)
          if (brillo > 0.05) {
            ctx.strokeStyle = l.color
            ctx.globalAlpha = 0.35
            ctx.lineWidth = (4 + 10 * brillo) * escala
            ctx.beginPath()
            pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
            ctx.stroke()
            ctx.globalAlpha = 1
          }
        }
        ctx.strokeStyle = l.color
        ctx.lineWidth = 4 * escala
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
        ctx.stroke()
      }
      for (const mano of manos) {
        const pts = aPixeles(mano.puntos, ancho, alto),
          e = estados.current.get(mano.clave)
        dibujarEsqueleto(ctx, pts, escala, 'rgba(220,220,225,.68)')
        if (e?.pellizco && e.trazo.length) {
          const nota = notaPorAltura(e.trazo.reduce((s, p) => s + p.y, 0) / e.trazo.length, alto)
          ctx.strokeStyle = colorNota(nota)
          ctx.lineWidth = 4 * escala
          ctx.beginPath()
          e.trazo.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
          ctx.stroke()
          if (e.suave) {
            ctx.beginPath()
            ctx.arc(e.suave.x, e.suave.y, 10 * escala, 0, Math.PI * 2)
            ctx.fillStyle = colorNota(nota)
            ctx.fill()
          }
        } else {
          ctx.beginPath()
          ctx.arc(pts[8].x, pts[8].y, 8 * escala, 0, Math.PI * 2)
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2 * escala
          ctx.stroke()
        }
      }
      if (Boolean(manos.length) !== prevManos) {
        prevManos = Boolean(manos.length)
        setHayManos(prevManos)
      }
      const primera = manos[0],
        cursor = primera ? aPixeles(primera.puntos, ancho, alto)[8] : null,
        control = controles.current.actualizar(canvas, cursor, ahora, tomaControl, 0.8, 35 * escala)
      if (cursor && control.progreso > 0) {
        ctx.beginPath()
        ctx.arc(cursor.x, cursor.y, 22 * escala, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * control.progreso)
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 4 * escala
        ctx.stroke()
      }
    }
    id = requestAnimationFrame(bucle)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [audio, canvasRef, camara.videoRef, detector.manosRef, detector.resultadoIdRef, sonidos])
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Líneas musicales"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          {!hayManos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Muestra una o dos manos para dibujar</div>
          )}
          <div className="panel-inferior">
            <span>Pellizca para dibujar · toca una línea con el índice · Z deshace · C borra</span>
            <strong>
              {cantidad} {cantidad === 1 ? 'línea' : 'líneas'}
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
        ruta="lineas-musicales"
        titulo="Líneas musicales"
        icono="lineas"
        color={COLOR}
        descripcion="Dibuja cuerdas pentatónicas en el aire y tócalas con el índice."
        pasos={[
          { titulo: 'Pellizca', texto: 'Junta pulgar e índice y mueve la mano para dibujar.' },
          { titulo: 'Suelta', texto: 'La altura de la línea decide su nota.' },
          { titulo: 'Toca', texto: 'Cruza una línea con el índice para hacerla sonar.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
