import { useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { prepararCanvas, dibujarVideo, aPixeles, dibujarEsqueleto, panel, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { dedosLevantados, Pellizco } from '../motor/geometria'
import { moda, nombrarGesto } from '../motor/gestos'

const COLOR = '#f4511e'
const COLORES = ['#ffc83c', '#78dc50', '#3caaff', '#ff6edc', '#ff785a']

export function Gestos() {
  const { canvasRef, camara, detector } = useModoManos(2)
  const tutorial = useTutorial()
  const historial = useRef(new Map<string, string[]>())
  const controles = useRef(new ControlesMano())
  const pellizco = useRef(new Pellizco())
  const ultimoResultado = useRef(-1)
  const [total, setTotal] = useState(0)
  const [hayManos, setHayManos] = useState(false)

  useEffect(() => {
    let id = 0,
      totalPrevio = -1,
      manosPrevias = false
    const dibujar = (ahora: number) => {
      id = requestAnimationFrame(dibujar)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const manos = detector.manosRef.current
      const nuevaDeteccion = ultimoResultado.current !== detector.resultadoIdRef.current
      ultimoResultado.current = detector.resultadoIdRef.current
      const vistas = new Set<string>()
      let suma = 0
      for (const mano of manos) {
        vistas.add(mano.clave)
        const puntos = aPixeles(mano.puntos, ancho, alto)
        const dedos = dedosLevantados(puntos)
        suma += dedos.filter(Boolean).length
        if (nuevaDeteccion) {
          const h = historial.current.get(mano.clave) ?? []
          h.push(nombrarGesto(puntos, dedos))
          if (h.length > 6) h.shift()
          historial.current.set(mano.clave, h)
        }
        dibujarEsqueleto(ctx, puntos, escala)
        dedos.forEach((levantado, i) => {
          const p = puntos[[4, 8, 12, 16, 20][i]]
          ctx.beginPath()
          ctx.arc(p.x, p.y, (levantado ? 12 : 6) * escala, 0, Math.PI * 2)
          ctx.fillStyle = COLORES[i]
          ctx.strokeStyle = COLORES[i]
          ctx.lineWidth = 2 * escala
          levantado ? ctx.fill() : ctx.stroke()
        })
        const xs = puntos.map((p) => p.x),
          ys = puntos.map((p) => p.y)
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2
        const y = Math.max(Math.min(...ys) - 52 * escala, 105 * escala)
        panel(ctx, cx - 145 * escala, y - 28 * escala, 290 * escala, 58 * escala, 15 * escala)
        texto(ctx, moda(historial.current.get(mano.clave) ?? []), cx, y, 28 * escala, {
          centro: true,
          peso: 800,
        })
        texto(
          ctx,
          `${mano.lado === 'Right' ? 'Derecha' : 'Izquierda'} · ${dedos.filter(Boolean).length} dedos`,
          cx,
          y + 43 * escala,
          17 * escala,
          { centro: true, color: '#d9e7ff' },
        )
      }
      for (const clave of historial.current.keys()) if (!vistas.has(clave)) historial.current.delete(clave)
      if (suma !== totalPrevio) {
        totalPrevio = suma
        setTotal(suma)
      }
      if (Boolean(manos.length) !== manosPrevias) {
        manosPrevias = Boolean(manos.length)
        setHayManos(manosPrevias)
      }

      const primera = manos[0]
      let evento = false,
        cursor = null
      if (primera) {
        const puntos = aPixeles(primera.puntos, ancho, alto)
        cursor = puntos[8]
        evento = pellizco.current.actualizar(primera.clave, puntos).evento === 'toma'
      }
      const control = controles.current.actualizar(canvas, cursor, ahora / 1000, evento, 0.8, 35 * escala)
      if (cursor) {
        if (control.progreso > 0) {
          ctx.beginPath()
          ctx.arc(
            cursor.x,
            cursor.y,
            20 * escala,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * control.progreso,
          )
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 4 * escala
          ctx.stroke()
        }
        ctx.beginPath()
        ctx.arc(cursor.x, cursor.y, 9 * escala, 0, Math.PI * 2)
        ctx.fillStyle = '#fff'
        ctx.fill()
        ctx.lineWidth = 2 * escala
        ctx.strokeStyle = COLOR
        ctx.stroke()
      }
    }
    id = requestAnimationFrame(dibujar)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [canvasRef, camara.videoRef, detector.manosRef, detector.resultadoIdRef])

  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} aria-label="Cámara con reconocimiento de gestos" />
          <BarraModo
            titulo="Gestos"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          {!hayManos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Muestra una o dos manos a la cámara</div>
          )}
          <div className="panel-inferior">
            <span>Prueba: pulgar arriba, victoria, puño, mano abierta, OK, te quiero o rock</span>
            <strong>Dedos levantados: {total}</strong>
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
        ruta="gestos"
        titulo="Reconoce tus gestos"
        icono="gestos"
        color={COLOR}
        descripcion="Muestra una o dos manos. El nombre se estabiliza con las últimas seis detecciones."
        pasos={[
          { titulo: 'Busca buena luz', texto: 'Deja la mano completa dentro de la imagen.' },
          { titulo: 'Forma un gesto', texto: 'Prueba puño, victoria, OK, rock o pulgar arriba.' },
          { titulo: 'Explora', texto: 'La pantalla cuenta los dedos de cada mano y el total.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
