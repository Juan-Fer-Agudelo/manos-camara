import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { useAudio } from '../motor/Audio'
import { prepararCanvas, dibujarVideo, aPixeles, texto, panel } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { descargarCanvas } from '../motor/descargar'
import { EFECTOS, MotorEfectos } from '../motor/efectosCamara'
import { Pellizco } from '../motor/geometria'
import type { Punto } from '../tipos'
import '../estilos/fase3-b.css'

const COLOR = '#fb8c00'

export function Efectos() {
  const { canvasRef, camara, detector } = useModoManos(1)
  const tutorial = useTutorial(),
    audio = useAudio()
  const lienzoRef = useRef<HTMLCanvasElement>(null)
  const motor = useRef<MotorEfectos | null>(null)
  const [efecto, setEfectoEstado] = useState(0)
  const efectoRef = useRef(0)
  const [sinWebgl, setSinWebgl] = useState('')
  const [aviso, setAviso] = useState('')
  const [hayMano, setHayMano] = useState(false)
  const controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco()),
    cursor = useRef<Punto | null>(null)
  const temporizador = useRef(0)

  const cambiar = useCallback((i: number) => {
    const n = EFECTOS.length
    const nuevo = ((i % n) + n) % n
    efectoRef.current = nuevo
    setEfectoEstado(nuevo)
  }, [])

  const mostrarAviso = useCallback((mensaje: string) => {
    setAviso(mensaje)
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => setAviso(''), 3000)
  }, [])

  const foto = useCallback(() => {
    const lienzo = motor.current ? lienzoRef.current : canvasRef.current
    if (!lienzo) return
    descargarCanvas(lienzo, `foto-${EFECTOS[efectoRef.current].toLowerCase().replaceAll(' ', '-')}`)
    audio.campanas(
      [
        { frecuencia: 1800, duracion: 0.06 },
        { frecuencia: 1200, desde: 0.07, duracion: 0.09 },
      ],
      0.25,
    )
    mostrarAviso('Foto descargada')
  }, [audio, canvasRef, mostrarAviso])

  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return
      if (e.key === 'ArrowRight') cambiar(efectoRef.current + 1)
      else if (e.key === 'ArrowLeft') cambiar(efectoRef.current - 1)
      else if (e.key.toLowerCase() === 'f') foto()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', teclado)
    return () => window.removeEventListener('keydown', teclado)
  }, [cambiar, foto])

  useEffect(() => {
    const lienzo = lienzoRef.current
    if (!lienzo) return
    try {
      motor.current = new MotorEfectos(lienzo)
    } catch (error) {
      setSinWebgl(error instanceof Error ? error.message : String(error))
    }
    return () => {
      motor.current?.liberar()
      motor.current = null
      window.clearTimeout(temporizador.current)
    }
  }, [])

  useEffect(() => {
    let id = 0,
      manoPrevia = false
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const ahora = ms / 1000
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      ctx.clearRect(0, 0, ancho, alto)
      let cajas: { x: number; y: number; w: number; h: number }[] = []
      if (motor.current) {
        try {
          cajas = motor.current.dibujar(video, efectoRef.current, ahora, ancho, alto)
        } catch (error) {
          motor.current.liberar()
          motor.current = null
          setSinWebgl(error instanceof Error ? error.message : String(error))
        }
      } else dibujarVideo(ctx, video, ancho, alto)

      // Movimiento: cajas amarillas y aviso
      if (cajas.length) {
        ctx.strokeStyle = '#ffff00'
        ctx.lineWidth = 2 * Math.max(escala, 0.75)
        for (const c of cajas) ctx.strokeRect(c.x * ancho, c.y * alto, c.w * ancho, c.h * alto)
        const tam = 36 * escala
        ctx.save()
        ctx.font = `800 ${tam}px Inter, sans-serif`
        const largo = ctx.measureText('¡Movimiento detectado!').width
        ctx.restore()
        panel(
          ctx,
          ancho / 2 - largo / 2 - 18 * escala,
          160 * escala,
          largo + 36 * escala,
          tam * 1.6,
          14 * escala,
        )
        texto(ctx, '¡Movimiento detectado!', ancho / 2, 160 * escala + tam * 0.8, tam, {
          centro: true,
          peso: 800,
          color: '#ff5050',
        })
      }

      // Mano: cursor en la punta del índice; pellizco o dedo quieto para pulsar
      const manos = detector.manosRef.current
      let toma = false
      if (manos[0]) {
        const puntos = aPixeles(manos[0].puntos, ancho, alto)
        cursor.current = cursor.current
          ? { x: cursor.current.x * 0.5 + puntos[8].x * 0.5, y: cursor.current.y * 0.5 + puntos[8].y * 0.5 }
          : puntos[8]
        toma = pellizco.current.actualizar(manos[0].clave, puntos).evento === 'toma'
      } else cursor.current = null
      if (Boolean(manos.length) !== manoPrevia) {
        manoPrevia = Boolean(manos.length)
        setHayMano(manoPrevia)
      }
      const control = controles.current.actualizar(canvas, cursor.current, ahora, toma, 0.7, 35 * escala)
      const c = cursor.current
      if (c) {
        if (control.progreso > 0) {
          ctx.beginPath()
          ctx.arc(c.x, c.y, 22 * escala, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * control.progreso)
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 5 * escala
          ctx.stroke()
        }
        ctx.beginPath()
        ctx.arc(c.x, c.y, 10 * escala, 0, Math.PI * 2)
        ctx.fillStyle = COLOR
        ctx.fill()
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 2 * escala
        ctx.stroke()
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
          <canvas ref={lienzoRef} aria-label={`Cámara con el efecto ${EFECTOS[efecto]}`} />
          <canvas ref={canvasRef} className="capa-efectos" aria-hidden="true" />
          <BarraModo
            titulo="Efectos de cámara"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <nav className="herramientas-pintar" aria-label="Efectos">
            {EFECTOS.map((nombre, i) => (
              <button
                key={nombre}
                className={`herramienta${efecto === i ? ' activa' : ''}`}
                data-control-mano={`efecto-${i}`}
                aria-pressed={efecto === i}
                onClick={() => cambiar(i)}
              >
                {nombre}
              </button>
            ))}
            <button className="herramienta boton-foto-efectos" data-control-mano="foto" onClick={foto}>
              Foto
            </button>
          </nav>
          {aviso && (
            <div className="aviso-flotante" role="status">
              {aviso}
            </div>
          )}
          {sinWebgl && (
            <div className="aviso-no-detectado">
              Tu navegador no permite los efectos (WebGL 2): se muestra la cámara normal
            </div>
          )}
          {!sinWebgl && !hayMano && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Señala un efecto con el índice, o usa el ratón</div>
          )}
          <div className="panel-inferior">
            <span>Pellizca o deja el dedo quieto sobre un efecto · Flechas: cambiar · F: foto</span>
            <strong>{EFECTOS[efecto]}</strong>
          </div>
          <EstadoEscena
            camara={camara.estado}
            modelo={detector.estado === 'cargando' ? 'cargando' : 'listo'}
            progreso={detector.progreso}
            mensaje={detector.mensaje}
            detalle={camara.detalle}
            color={COLOR}
            reintentar={camara.iniciar}
          />
        </div>
      </div>
      <TutorialModo
        ruta="efectos"
        titulo="Efectos de cámara"
        icono="efectos"
        color={COLOR}
        descripcion="Once filtros en tiempo real hechos en tu navegador, sin modelos de IA: caricatura, lápiz, térmica, neón, espejos, fantasma, movimiento, pixel y retro."
        pasos={[
          { titulo: 'Elige un efecto', texto: 'Pellizca o deja el índice quieto 0,7 s sobre un botón.' },
          { titulo: 'Muévete', texto: 'Fantasma deja estela y Movimiento marca lo que cambia.' },
          { titulo: 'Toma una foto', texto: 'Pulsa Foto o la tecla F para descargar la imagen.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
