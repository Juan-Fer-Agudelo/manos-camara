import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useCamara } from '../hooks/useCamara'
import { useDetectorManos } from '../hooks/useDetectorManos'
import { useTutorial } from '../hooks/useTutorial'
import { useVision } from '../hooks/useVision'
import { prepararCanvas, dibujarVideo, aPixeles, panel, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco } from '../motor/geometria'
import { combinarDetectores, dibujarCursor } from '../motor/ayudasFase3'
import { EFECTOS, dibujarDesenfocado, fondoEspacio, fondoPlaya, mascaraALienzo } from '../motor/fondos'
import '../estilos/fase3-a.css'

const COLOR = '#00897b'
const INVISIBLE = EFECTOS.indexOf('Invisible')
const SILUETA = EFECTOS.indexOf('Silueta')

const crearLienzo = () => document.createElement('canvas')
function ajustar(c: HTMLCanvasElement, ancho: number, alto: number) {
  if (c.width !== ancho || c.height !== alto) {
    c.width = ancho
    c.height = alto
  }
  return c.getContext('2d')!
}

export function FondoMagico() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camara = useCamara()
  const activo = camara.estado === 'lista'
  const separador = useVision(camara.videoRef, activo, 'segmento')
  const manos = useDetectorManos(camara.videoRef, activo, 1)
  const tutorial = useTutorial()
  const [efecto, setEfecto] = useState(0)
  const [sensibilidad, setSensibilidad] = useState(5)
  const [hayFondo, setHayFondo] = useState(false)
  const efectoRef = useRef(efecto),
    sensibilidadRef = useRef(sensibilidad)
  efectoRef.current = efecto
  sensibilidadRef.current = sensibilidad
  const capturaEn = useRef<number | null>(null) // momento en que se tomara la foto del fondo
  const lienzos = useRef({
    cuadro: crearLienzo(),
    persona: crearLienzo(),
    mascara: crearLienzo(),
    chico: crearLienzo(),
    fondo: crearLienzo(),
  })
  const paisajes = useRef(new Map<string, HTMLCanvasElement>())
  const controles = useRef(new ControlesMano())
  const pellizco = useRef(new Pellizco())
  const ultimoResultado = useRef(-1)
  const hayMascara = useRef(false)

  const capturar = useCallback(() => {
    capturaEn.current = performance.now() / 1000 + 3
  }, [])

  // Teclas de fondo.py: f captura, + / - sensibilidad, flechas cambian efecto
  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return
      if (e.key.toLowerCase() === 'f') capturar()
      if (e.key === '+' || e.key === '=') setSensibilidad((s) => Math.min(s + 1, 9))
      if (e.key === '-' || e.key === '_') setSensibilidad((s) => Math.max(s - 1, 1))
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setEfecto((x) => (x + 1) % EFECTOS.length)
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setEfecto((x) => (x - 1 + EFECTOS.length) % EFECTOS.length)
      }
    }
    window.addEventListener('keydown', teclado)
    return () => window.removeEventListener('keydown', teclado)
  }, [capturar])

  useEffect(() => {
    let id = 0
    const paisaje = (tipo: 'p' | 'e', ancho: number, alto: number) => {
      const clave = `${tipo}-${ancho}-${alto}`
      let img = paisajes.current.get(clave)
      if (!img) {
        if (paisajes.current.size > 6) paisajes.current.clear()
        img = tipo === 'p' ? fondoPlaya(ancho, alto) : fondoEspacio(ancho, alto)
        paisajes.current.set(clave, img)
      }
      return img
    }
    const dibujar = (ahora: number) => {
      id = requestAnimationFrame(dibujar)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      const l = lienzos.current
      const segundos = ahora / 1000
      // Cuadro en espejo: se usa para el desenfoque, la persona y la foto del fondo
      dibujarVideo(ajustar(l.cuadro, ancho, alto), video, ancho, alto)

      // Umbral de la mascara: mas sensibilidad = mas zona cuenta como persona
      if (ultimoResultado.current !== separador.resultadoIdRef.current) {
        ultimoResultado.current = separador.resultadoIdRef.current
        const m = separador.resultadoRef.current.mascara
        if (m) {
          mascaraALienzo(m, l.mascara, 0.9 - sensibilidadRef.current * 0.08)
          hayMascara.current = true
        }
      }

      const ef = efectoRef.current
      const falta = capturaEn.current === null ? 0 : capturaEn.current - segundos
      if (capturaEn.current !== null && falta <= 0) {
        ajustar(l.fondo, ancho, alto).drawImage(l.cuadro, 0, 0)
        capturaEn.current = null
        setHayFondo(true)
      }
      if (capturaEn.current !== null) {
        ctx.drawImage(l.cuadro, 0, 0)
        ctx.fillStyle = 'rgba(0,0,0,.35)'
        ctx.fillRect(0, 0, ancho, alto)
        texto(ctx, `Sal de la imagen... ${Math.floor(falta) + 1}`, ancho / 2, alto / 2, 60 * escala, {
          centro: true,
          peso: 800,
        })
      } else if (ef === INVISIBLE && l.fondo.width !== ancho) {
        // Invisible necesita la foto del lugar vacio (sin foto, o si cambio el tamano de la ventana)
        ctx.drawImage(l.cuadro, 0, 0)
        panel(ctx, 0, alto / 2 - 70 * escala, ancho, 140 * escala, 0, 'rgba(0,0,0,.55)')
        texto(
          ctx,
          'Primero pulsa "Capturar fondo" (o la tecla f)',
          ancho / 2,
          alto / 2 - 25 * escala,
          36 * escala,
          {
            centro: true,
            peso: 800,
          },
        )
        texto(
          ctx,
          'Tendrás 3 segundos para salir de la imagen. La cámara debe quedarse quieta.',
          ancho / 2,
          alto / 2 + 28 * escala,
          22 * escala,
          { centro: true },
        )
      } else if (!hayMascara.current) {
        ctx.drawImage(l.cuadro, 0, 0)
      } else {
        // Fondo
        if (ef === 0) dibujarDesenfocado(ctx, l.cuadro, l.chico, ancho, alto)
        else if (ef === 1) ctx.drawImage(paisaje('p', ancho, alto), 0, 0)
        else if (ef === 2) ctx.drawImage(paisaje('e', ancho, alto), 0, 0)
        else if (ef === INVISIBLE) ctx.drawImage(l.fondo, 0, 0)
        else {
          ctx.fillStyle = ef === SILUETA ? 'rgb(30,30,30)' : 'rgb(60,200,60)'
          ctx.fillRect(0, 0, ancho, alto)
        }
        // Persona recortada con la mascara (borde suavizado)
        const p = ajustar(l.persona, ancho, alto)
        p.globalCompositeOperation = 'source-over'
        p.clearRect(0, 0, ancho, alto)
        if (ef === SILUETA) {
          p.fillStyle = 'rgb(255,200,0)'
          p.fillRect(0, 0, ancho, alto)
        } else p.drawImage(l.cuadro, 0, 0)
        p.globalCompositeOperation = 'destination-in'
        p.imageSmoothingEnabled = true
        p.filter = `blur(${Math.max(1, 3 * escala)}px)`
        p.drawImage(l.mascara, 0, 0, ancho, alto)
        p.filter = 'none'
        p.globalCompositeOperation = 'source-over'
        ctx.drawImage(l.persona, 0, 0)
      }

      const mano = manos.manosRef.current[0]
      let cursor = null,
        evento = false
      if (mano) {
        const puntos = aPixeles(mano.puntos, ancho, alto)
        cursor = puntos[8]
        evento = pellizco.current.actualizar(mano.clave, puntos).evento === 'toma'
      }
      const control = controles.current.actualizar(canvas, cursor, segundos, evento, 0.8, 35 * escala)
      if (cursor) dibujarCursor(ctx, cursor, control.progreso, escala, COLOR)
    }
    id = requestAnimationFrame(dibujar)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [camara.videoRef, separador.resultadoRef, separador.resultadoIdRef, manos.manosRef])

  const estado = combinarDetectores(separador, manos)

  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} aria-label="Cámara con el fondo cambiado" />
          <BarraModo
            titulo="Fondo mágico"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="herramientas-pintar barra-fase3" role="toolbar" aria-label="Efectos de fondo">
            {EFECTOS.map((nombre, i) => (
              <button
                key={nombre}
                className={`herramienta ${efecto === i ? 'activa' : ''}`}
                data-control-mano={`efecto-${i}`}
                aria-pressed={efecto === i}
                onClick={() => setEfecto(i)}
              >
                {nombre}
              </button>
            ))}
            <button className="herramienta capturar" data-control-mano="capturar" onClick={capturar}>
              Capturar fondo
            </button>
          </div>
          <div className="panel-inferior">
            <span>
              Sensibilidad: {sensibilidad} (+ / -) · Invisible usa una foto del lugar vacío: si cambia la luz
              o mueves la cámara, captúrala otra vez
            </span>
            <strong>
              {EFECTOS[efecto]}
              {efecto === INVISIBLE && !hayFondo ? ' · sin foto' : ''}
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
        ruta="fondo-magico"
        titulo="Cambia el fondo o vuélvete invisible"
        icono="fondo"
        color={COLOR}
        descripcion="Un modelo separa tu silueta del fondo, aquí mismo en tu dispositivo. Puedes desenfocar, cambiar o borrar lo que hay detrás."
        pasos={[
          {
            titulo: 'Elige un fondo',
            texto: 'Desenfoque, playa, espacio, color o silueta: funcionan al instante.',
          },
          {
            titulo: 'Para ser invisible',
            texto:
              'Pulsa «Capturar fondo» (o f), sal de la imagen 3 segundos y vuelve. La cámara debe quedarse quieta.',
          },
          {
            titulo: 'Ajusta el borde',
            texto: 'Con + y − cambias la sensibilidad si el recorte se come tu silueta.',
          },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
