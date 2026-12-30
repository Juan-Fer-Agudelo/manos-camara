import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { prepararCanvas, dibujarVideo, aPixeles, dibujarEsqueleto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { dedosLevantados, Pellizco } from '../motor/geometria'
import { descargarCanvas } from '../motor/descargar'
import type { Punto } from '../tipos'

const COLOR_MODO = '#e53935'
const COLORES = [
  ['Rojo', '#e63232'],
  ['Naranja', '#ff8c1e'],
  ['Amarillo', '#fadc28'],
  ['Verde', '#3cbe46'],
  ['Azul', '#2882e6'],
  ['Morado', '#9646be'],
  ['Rosa', '#f56eb4'],
  ['Blanco', '#ffffff'],
  ['Negro', '#141414'],
] as const

type EstadoPincel = { color: string; borrador: boolean; grosor: number; pizarra: boolean }
const inicial: EstadoPincel = { color: COLORES[0][1], borrador: false, grosor: 8, pizarra: false }

export function Pintar() {
  const { canvasRef, camara, detector } = useModoManos(2)
  const tutorial = useTutorial()
  const [pincel, setPincel] = useState(inicial)
  const pincelRef = useRef(pincel)
  pincelRef.current = pincel
  const capa = useRef(document.createElement('canvas'))
  const controles = useRef(new ControlesMano())
  const pellizco = useRef(new Pellizco())
  const suaves = useRef(new Map<string, Punto>())
  const anteriores = useRef(new Map<string, Punto>())
  const ultimoResultado = useRef(-1)
  const [hayManos, setHayManos] = useState(false)
  const [aviso, setAviso] = useState('')

  const actualizar = (cambio: Partial<EstadoPincel>) => setPincel((actual) => ({ ...actual, ...cambio }))
  const limpiar = useCallback(() => {
    const ctx = capa.current.getContext('2d')
    ctx?.clearRect(0, 0, capa.current.width, capa.current.height)
  }, [])

  const guardar = useCallback(() => {
    const canvas = canvasRef.current,
      video = camara.videoRef.current
    if (!canvas || !video) return
    const salida = document.createElement('canvas')
    salida.width = canvas.width
    salida.height = canvas.height
    const ctx = salida.getContext('2d')!
    if (pincelRef.current.pizarra) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, salida.width, salida.height)
    } else dibujarVideo(ctx, video, salida.width, salida.height)
    ctx.drawImage(capa.current, 0, 0)
    descargarCanvas(salida, 'dibujo')
    setAviso('Dibujo descargado')
    window.setTimeout(() => setAviso(''), 3000)
  }, [canvasRef, camara.videoRef])
  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c') limpiar()
      if (e.key.toLowerCase() === 'b') actualizar({ pizarra: !pincelRef.current.pizarra })
      if (e.key.toLowerCase() === 's') guardar()
      if (e.key === '+' || e.key === '=') actualizar({ grosor: Math.min(40, pincelRef.current.grosor + 3) })
      if (e.key === '-' || e.key === '_') actualizar({ grosor: Math.max(2, pincelRef.current.grosor - 3) })
    }
    window.addEventListener('keydown', teclado)
    return () => window.removeEventListener('keydown', teclado)
  }, [guardar, limpiar])

  useEffect(() => {
    let id = 0,
      manosPrevias = false
    const dibujar = (ahora: number) => {
      id = requestAnimationFrame(dibujar)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      if (capa.current.width !== ancho || capa.current.height !== alto) {
        capa.current.width = ancho
        capa.current.height = alto
        anteriores.current.clear()
        suaves.current.clear()
      }
      if (pincelRef.current.pizarra) {
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, ancho, alto)
      } else dibujarVideo(ctx, video, ancho, alto)
      ctx.drawImage(capa.current, 0, 0)
      const manos = detector.manosRef.current
      const nueva = ultimoResultado.current !== detector.resultadoIdRef.current
      ultimoResultado.current = detector.resultadoIdRef.current
      const vistas = new Set<string>(),
        punteros: { punto: Punto; modo: string }[] = []
      let cursorControl: Punto | null = null,
        seleccionando = false,
        eventoPellizco = false
      for (const mano of manos) {
        vistas.add(mano.clave)
        const puntos = aPixeles(mano.puntos, ancho, alto)
        const dedos = dedosLevantados(puntos)
        const anteriorSuave = suaves.current.get(mano.clave)
        const punta = anteriorSuave
          ? { x: anteriorSuave.x * 0.55 + puntos[8].x * 0.45, y: anteriorSuave.y * 0.55 + puntos[8].y * 0.45 }
          : puntos[8]
        suaves.current.set(mano.clave, punta)
        const pinta = dedos[1] && !dedos[2] && !dedos[3]
        const elige = dedos[1] && dedos[2] && !dedos[3]
        if (nueva && pinta && punta.y > 125 * escala) {
          const ini = anteriores.current.get(mano.clave) ?? punta
          const c = capa.current.getContext('2d')!
          c.save()
          c.lineCap = 'round'
          c.lineJoin = 'round'
          c.globalCompositeOperation = pincelRef.current.borrador ? 'destination-out' : 'source-over'
          c.strokeStyle = pincelRef.current.color
          c.lineWidth = pincelRef.current.grosor * escala * (pincelRef.current.borrador ? 4 : 1)
          c.beginPath()
          c.moveTo(ini.x, ini.y)
          c.lineTo(punta.x, punta.y)
          c.stroke()
          c.restore()
          anteriores.current.set(mano.clave, punta)
        } else if (!pinta) anteriores.current.delete(mano.clave)
        dibujarEsqueleto(ctx, puntos, escala, 'rgba(225,228,237,.65)')
        punteros.push({ punto: punta, modo: pinta ? 'pinta' : elige ? 'elige' : 'pausa' })
        if (!cursorControl) {
          cursorControl = punta
          seleccionando = elige
          eventoPellizco = pellizco.current.actualizar(mano.clave, puntos).evento === 'toma'
        }
      }
      for (const clave of suaves.current.keys())
        if (!vistas.has(clave)) {
          suaves.current.delete(clave)
          anteriores.current.delete(clave)
        }
      if (Boolean(manos.length) !== manosPrevias) {
        manosPrevias = Boolean(manos.length)
        setHayManos(manosPrevias)
      }
      const control = controles.current.actualizar(
        canvas,
        cursorControl,
        ahora / 1000,
        eventoPellizco,
        0.8,
        35 * escala,
        seleccionando,
      )
      for (const { punto, modo } of punteros) {
        if (punto === cursorControl && control.progreso > 0) {
          ctx.beginPath()
          ctx.arc(punto.x, punto.y, 20 * escala, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * control.progreso)
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 4 * escala
          ctx.stroke()
        }
        ctx.beginPath()
        ctx.arc(punto.x, punto.y, (modo === 'elige' ? 12 : 8) * escala, 0, Math.PI * 2)
        ctx.lineWidth = 2 * escala
        if (modo === 'pinta' && !pincelRef.current.borrador) {
          ctx.fillStyle = pincelRef.current.color
          ctx.fill()
          ctx.strokeStyle = '#fff'
          ctx.stroke()
        } else {
          ctx.strokeStyle = modo === 'elige' ? '#ffe26a' : pincelRef.current.borrador ? '#fff' : '#aaa'
          ctx.stroke()
        }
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
        <div className="escena" style={{ '--color': COLOR_MODO } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} aria-label="Lienzo para pintar con las manos" />
          <BarraModo
            titulo="Pintar en el aire"
            color={COLOR_MODO}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="herramientas-pintar" role="toolbar" aria-label="Colores y herramientas">
            {COLORES.map(([nombre, color]) => (
              <button
                key={nombre}
                title={nombre}
                aria-label={nombre}
                className={`herramienta color ${!pincel.borrador && pincel.color === color ? 'activa' : ''}`}
                style={{ '--muestra': color } as React.CSSProperties}
                data-control-mano={`color-${nombre}`}
                data-requiere-seleccion="si"
                data-espera="0.35"
                onClick={() => actualizar({ color, borrador: false })}
              />
            ))}
            <button
              className={`herramienta ${pincel.borrador ? 'activa' : ''}`}
              data-control-mano="borrador"
              data-requiere-seleccion="si"
              data-espera="0.35"
              onClick={() => actualizar({ borrador: true })}
            >
              Borrador
            </button>
            <button
              className="herramienta"
              data-control-mano="menos"
              data-requiere-seleccion="si"
              data-espera="0.35"
              onClick={() => actualizar({ grosor: Math.max(2, pincel.grosor - 3) })}
            >
              Grosor −
            </button>
            <button
              className="herramienta"
              data-control-mano="mas"
              data-requiere-seleccion="si"
              data-espera="0.35"
              onClick={() => actualizar({ grosor: Math.min(40, pincel.grosor + 3) })}
            >
              Grosor +
            </button>
            <button
              className={`herramienta ${pincel.pizarra ? 'activa' : ''}`}
              data-control-mano="pizarra"
              data-requiere-seleccion="si"
              data-espera="0.35"
              onClick={() => actualizar({ pizarra: !pincel.pizarra })}
            >
              Pizarra
            </button>
            <button
              className="herramienta"
              data-control-mano="limpiar"
              data-requiere-seleccion="si"
              data-espera="0.35"
              onClick={limpiar}
            >
              Limpiar
            </button>
            <button
              className="herramienta"
              data-control-mano="guardar"
              data-requiere-seleccion="si"
              data-espera="0.35"
              onClick={guardar}
            >
              Guardar
            </button>
          </div>
          {!hayManos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">No veo tu mano</div>
          )}
          {aviso && <div className="aviso-flotante">{aviso}</div>}
          <div className="panel-inferior">
            <span>Índice: pintar · índice + medio: elegir · puño: pausa</span>
            <strong>
              {pincel.borrador ? 'Borrador' : 'Pincel'} · grosor {pincel.grosor}
            </strong>
          </div>
          <EstadoEscena
            camara={camara.estado}
            modelo={detector.estado}
            progreso={detector.progreso}
            mensaje={detector.mensaje}
            detalle={camara.detalle}
            color={COLOR_MODO}
            reintentar={camara.iniciar}
          />
        </div>
      </div>
      <TutorialModo
        ruta="pintar"
        titulo="Pinta en el aire"
        icono="pintar"
        color={COLOR_MODO}
        descripcion="Tu dedo índice es el pincel. El dibujo se procesa y se guarda en tu navegador."
        pasos={[
          { titulo: 'Pinta', texto: 'Levanta el índice y mueve la mano.' },
          {
            titulo: 'Elige',
            texto: 'Levanta índice y medio, y deja el puntero 0,35 s sobre una herramienta.',
          },
          { titulo: 'Guarda', texto: 'Pulsa Guardar o la tecla S para descargar un PNG.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
