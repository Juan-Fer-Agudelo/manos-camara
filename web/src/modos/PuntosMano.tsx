import { useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { aPixeles, dibujarVideo, prepararCanvas, texto } from '../motor/canvas'
import { UNIONES, Pellizco } from '../motor/geometria'
import { ControlesMano } from '../motor/ControlesMano'

const COLOR = '#1a73e8',
  PUNTAS = new Set([0, 4, 8, 12, 16, 20])
export function PuntosMano() {
  const { canvasRef, camara, detector } = useModoManos(2),
    tutorial = useTutorial()
  const controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco()),
    [hayManos, setHayManos] = useState(false),
    [cantidad, setCantidad] = useState(0)
  useEffect(() => {
    let id = 0,
      prev = false,
      cantidadPrevia = -1
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const manos = detector.manosRef.current
      for (const mano of manos) {
        const pts = aPixeles(mano.puntos, ancho, alto)
        ctx.strokeStyle = COLOR
        ctx.lineWidth = 3 * escala
        ctx.lineCap = 'round'
        for (const [a, b] of UNIONES) {
          ctx.beginPath()
          ctx.moveTo(pts[a].x, pts[a].y)
          ctx.lineTo(pts[b].x, pts[b].y)
          ctx.stroke()
        }
        pts.forEach((p, i) => {
          ctx.beginPath()
          ctx.arc(p.x, p.y, 11 * escala, 0, Math.PI * 2)
          ctx.fillStyle = PUNTAS.has(i) ? COLOR : '#fff'
          ctx.fill()
          ctx.strokeStyle = COLOR
          ctx.lineWidth = 2 * escala
          ctx.stroke()
          texto(ctx, String(i), p.x, p.y, 11 * escala, {
            centro: true,
            peso: 700,
            color: PUNTAS.has(i) ? '#fff' : COLOR,
          })
        })
        texto(
          ctx,
          mano.lado === 'Right' ? 'Derecha' : 'Izquierda',
          pts[0].x,
          pts[0].y + 38 * escala,
          22 * escala,
          { peso: 800, color: '#dce9ff' },
        )
      }
      if (Boolean(manos.length) !== prev) {
        prev = Boolean(manos.length)
        setHayManos(prev)
      }
      if (manos.length !== cantidadPrevia) {
        cantidadPrevia = manos.length
        setCantidad(manos.length)
      }
      const primera = manos[0],
        pts = primera ? aPixeles(primera.puntos, ancho, alto) : null,
        cursor = pts?.[8] ?? null,
        toma = primera && pts ? pellizco.current.actualizar(primera.clave, pts).evento === 'toma' : false
      const control = controles.current.actualizar(canvas, cursor, ms / 1000, Boolean(toma), 0.8, 35 * escala)
      if (cursor) {
        if (control.progreso > 0) {
          ctx.beginPath()
          ctx.arc(
            cursor.x,
            cursor.y,
            22 * escala,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * control.progreso,
          )
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 4 * escala
          ctx.stroke()
        }
        ctx.beginPath()
        ctx.arc(cursor.x, cursor.y, 7 * escala, 0, Math.PI * 2)
        ctx.fillStyle = '#fff'
        ctx.fill()
      }
    }
    id = requestAnimationFrame(bucle)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [canvasRef, camara.videoRef, detector.manosRef])
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Puntos de la mano"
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
            <span>Los números corresponden a los 21 puntos de MediaPipe</span>
            <strong>Manos visibles: {cantidad}</strong>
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
        ruta="puntos-mano"
        titulo="Los 21 puntos de tu mano"
        icono="puntos"
        color={COLOR}
        descripcion="Este modo muestra exactamente qué puntos reconoce MediaPipe."
        pasos={[
          { titulo: 'Muestra la mano', texto: 'Deja todos los dedos dentro de la imagen.' },
          { titulo: 'Mueve los dedos', texto: 'Observa cómo siguen las articulaciones y las puntas.' },
          { titulo: 'Compara', texto: 'Puedes mostrar dos manos al mismo tiempo.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
