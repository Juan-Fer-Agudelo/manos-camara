import { useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useCamara } from '../hooks/useCamara'
import { useDetectorManos } from '../hooks/useDetectorManos'
import { useTutorial } from '../hooks/useTutorial'
import { useVision } from '../hooks/useVision'
import { prepararCanvas, dibujarVideo, aPixeles, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco } from '../motor/geometria'
import { combinarDetectores, dibujarCursor } from '../motor/ayudasFase3'
import { FILTROS, dibujarFiltro, emparejar, medirCara, type CaraSeguida } from '../motor/filtrosCara'
import '../estilos/fase3-a.css'

const COLOR = '#d81b60'

export function CarasFiltros() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camara = useCamara()
  const activo = camara.estado === 'lista'
  const caras = useVision(camara.videoRef, activo, 'cara')
  const manos = useDetectorManos(camara.videoRef, activo, 1)
  const tutorial = useTutorial()
  const [filtro, setFiltro] = useState(0)
  const filtroRef = useRef(filtro)
  filtroRef.current = filtro
  const [numCaras, setNumCaras] = useState(0)
  const seguidas = useRef<CaraSeguida[]>([])
  const controles = useRef(new ControlesMano())
  const pellizco = useRef(new Pellizco())
  const ultimoResultado = useRef(-1)

  // Teclas de caras.py: 1-8, flechas, d / espacio (siguiente), a (anterior)
  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return
      const n = Number(e.key)
      if (n >= 1 && n <= FILTROS.length) setFiltro(n - 1)
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === ' ') {
        e.preventDefault()
        setFiltro((f) => (f + 1) % FILTROS.length)
      } else if (e.key === 'ArrowLeft' || e.key === 'a') {
        e.preventDefault()
        setFiltro((f) => (f - 1 + FILTROS.length) % FILTROS.length)
      }
    }
    window.addEventListener('keydown', teclado)
    return () => window.removeEventListener('keydown', teclado)
  }, [])

  useEffect(() => {
    let id = 0,
      previas = -1
    const dibujar = (ahora: number) => {
      id = requestAnimationFrame(dibujar)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)

      if (ultimoResultado.current !== caras.resultadoIdRef.current) {
        ultimoResultado.current = caras.resultadoIdRef.current
        const detectadas = (caras.resultadoRef.current.caras ?? []).map((c) => medirCara(c, ancho, alto))
        emparejar(seguidas.current, detectadas)
      }
      for (const cara of seguidas.current) {
        dibujarFiltro(ctx, filtroRef.current, cara)
        if (cara.sonrisa > 0.5) {
          // Debajo de la barbilla, siguiendo el giro de la cabeza
          const d = cara.h / 2 + 30 * escala
          texto(
            ctx,
            '¡Sonriendo!',
            cara.cx - Math.sin(cara.angulo) * d,
            cara.cy + Math.cos(cara.angulo) * d,
            26 * escala,
            { centro: true, peso: 800, color: 'rgb(255,230,120)' },
          )
        }
      }
      if (seguidas.current.length !== previas) {
        previas = seguidas.current.length
        setNumCaras(previas)
      }

      // La mano solo sirve para pulsar los botones de filtro
      const mano = manos.manosRef.current[0]
      let cursor = null,
        evento = false
      if (mano) {
        const puntos = aPixeles(mano.puntos, ancho, alto)
        cursor = puntos[8]
        evento = pellizco.current.actualizar(mano.clave, puntos).evento === 'toma'
      }
      const control = controles.current.actualizar(canvas, cursor, ahora / 1000, evento, 0.8, 35 * escala)
      if (cursor) dibujarCursor(ctx, cursor, control.progreso, escala, COLOR)
    }
    id = requestAnimationFrame(dibujar)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [camara.videoRef, caras.resultadoRef, caras.resultadoIdRef, manos.manosRef])

  const estado = combinarDetectores(caras, manos)
  const resumen =
    numCaras === 0
      ? 'No veo ninguna cara: mira de frente a la cámara'
      : `${numCaras} cara${numCaras !== 1 ? 's' : ''}`

  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} aria-label="Cámara con filtros en la cara" />
          <BarraModo
            titulo="Caras y filtros"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="herramientas-pintar barra-fase3" role="toolbar" aria-label="Filtros">
            {FILTROS.map((nombre, i) => (
              <button
                key={nombre}
                className={`herramienta ${filtro === i ? 'activa' : ''}`}
                data-control-mano={`filtro-${i}`}
                aria-pressed={filtro === i}
                onClick={() => setFiltro(i)}
              >
                {nombre}
              </button>
            ))}
          </div>
          <div className="panel-inferior">
            <span>{resumen} · Clic en un botón, flechas o 1-8 para cambiar</span>
            <strong>{FILTROS[filtro]}</strong>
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
        ruta="caras-filtros"
        titulo="Ponte filtros en la cara"
        icono="caras"
        color={COLOR}
        descripcion="Detecta hasta cuatro caras y les pone lentes, sombrero, bigote, corona y más. También nota cuándo sonríes."
        pasos={[
          {
            titulo: 'Mira a la cámara',
            texto: 'De frente y con buena luz. Funciona con varias personas a la vez.',
          },
          {
            titulo: 'Cambia de filtro',
            texto: 'Haz clic en un botón, usa las flechas o 1-8, o deja el dedo índice sobre un botón.',
          },
          { titulo: 'Sonríe', texto: 'Cuando sonríes aparece «¡Sonriendo!» debajo de tu cara.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
