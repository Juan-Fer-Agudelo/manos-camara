import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { prepararCanvas, dibujarVideo, aPixeles, dibujarEsqueleto, panel, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco } from '../motor/geometria'
import { Particulas } from '../motor/Particulas'
import { ganador, jugadaPc, type Casilla, type Ficha } from '../motor/triki'
import { useAudio } from '../motor/Audio'
import type { Punto } from '../tipos'

const COLOR = '#c2185b',
  COLOR_X = '#ff645a',
  COLOR_O = '#3cc8ff',
  DORADO = '#ffc846'
type Modo = 'pc_facil' | 'pc_imposible' | 'dos'
type Juego = {
  tablero: Casilla[]
  puesto: number[]
  turno: Ficha
  empezo: Ficha
  fin: Ficha | 'empate' | null
  linea: readonly number[] | null
  tFin: number
  tTurno: number
  celebrado: boolean
}
type Disposicion = { ancho: number; alto: number; x: number; y: number; lado: number; celda: number }

const juegoNuevo = (empieza: Ficha): Juego => ({
  tablero: Array(9).fill(null),
  puesto: Array(9).fill(0),
  turno: empieza,
  empezo: empieza,
  fin: null,
  linea: null,
  tFin: 0,
  tTurno: performance.now() / 1000,
  celebrado: false,
})

function dibujarFicha(
  ctx: CanvasRenderingContext2D,
  ficha: Ficha,
  x: number,
  y: number,
  tam: number,
  progreso: number,
  escala: number,
) {
  ctx.save()
  ctx.strokeStyle = ficha === 'X' ? COLOR_X : COLOR_O
  ctx.lineWidth = 15 * escala
  ctx.lineCap = 'round'
  ctx.shadowColor = ctx.strokeStyle
  ctx.shadowBlur = 14 * escala
  const r = tam * 0.27
  if (ficha === 'O') {
    ctx.beginPath()
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(progreso, 1))
    ctx.stroke()
  } else {
    const p = Math.min(progreso, 1)
    ctx.beginPath()
    if (p <= 0.5) {
      const q = p * 2
      ctx.moveTo(x - r, y - r)
      ctx.lineTo(x - r + 2 * r * q, y - r + 2 * r * q)
    } else {
      ctx.moveTo(x - r, y - r)
      ctx.lineTo(x + r, y + r)
      const q = (p - 0.5) * 2
      ctx.moveTo(x + r, y - r)
      ctx.lineTo(x + r - 2 * r * q, y - r + 2 * r * q)
    }
    ctx.stroke()
  }
  ctx.restore()
}

export function Triki() {
  const { canvasRef, camara, detector } = useModoManos(1)
  const tutorial = useTutorial(),
    audio = useAudio()
  const [modo, setModoEstado] = useState<Modo>('pc_facil')
  const modoRef = useRef(modo)
  modoRef.current = modo
  const juego = useRef<Juego>(juegoNuevo('X'))
  const marcador = useRef({ X: 0, O: 0, empate: 0 })
  const [, refrescar] = useState(0)
  const [disposicion, setDisposicion] = useState<Disposicion | null>(null)
  const disposicionRef = useRef<Disposicion | null>(null)
  const [hayMano, setHayMano] = useState(false)
  const controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco()),
    particulas = useRef(new Particulas())
  const cursor = useRef<Punto | null>(null),
    objetivoAnterior = useRef<string | null>(null),
    hover = useRef<number | null>(null)
  const sonar = useCallback(
    (nombre: 'X' | 'O' | 'tic' | 'gana' | 'empate' | 'pierde') => {
      if (nombre === 'X') audio.campanas([{ frecuencia: 392, duracion: 0.35, armonico: 0.4 }], 0.4)
      if (nombre === 'O') audio.campanas([{ frecuencia: 587, duracion: 0.35, armonico: 0.4 }], 0.4)
      if (nombre === 'tic') audio.campanas([{ frecuencia: 2000, duracion: 0.05 }], 0.12)
      if (nombre === 'gana')
        audio.campanas(
          [523, 659, 784, 1047].map((frecuencia, i) => ({
            frecuencia,
            desde: [0, 0.1, 0.2, 0.32][i],
            duracion: 1,
          })),
          0.45,
        )
      if (nombre === 'empate')
        audio.campanas(
          [
            { frecuencia: 523, duracion: 1.2 },
            { frecuencia: 392, desde: 0.18, duracion: 1 },
          ],
          0.4,
        )
      if (nombre === 'pierde')
        audio.campanas(
          [
            { frecuencia: 392, duracion: 1.2 },
            { frecuencia: 330, desde: 0.2, duracion: 1 },
            { frecuencia: 262, desde: 0.4, duracion: 1 },
          ],
          0.4,
        )
    },
    [audio],
  )

  const nuevaRonda = useCallback((empieza: Ficha) => {
    juego.current = juegoNuevo(empieza)
    refrescar((v) => v + 1)
  }, [])
  const reiniciar = useCallback(() => {
    marcador.current = { X: 0, O: 0, empate: 0 }
    nuevaRonda('X')
    sonar('empate')
  }, [nuevaRonda, sonar])
  const cambiarModo = useCallback(
    (nuevo: Modo) => {
      if (nuevo === modoRef.current) return
      setModoEstado(nuevo)
      marcador.current = { X: 0, O: 0, empate: 0 }
      nuevaRonda('X')
    },
    [nuevaRonda],
  )

  const marcar = useCallback(
    (indice: number, ahora = performance.now() / 1000, forzarPc = false) => {
      const j = juego.current
      if (j.tablero[indice] || j.fin || (!forzarPc && modoRef.current !== 'dos' && j.turno === 'O')) return
      const quien = j.turno
      j.tablero[indice] = quien
      j.puesto[indice] = ahora
      sonar(quien)
      const d = disposicionRef.current
      if (d) {
        const cx = d.x + ((indice % 3) + 0.5) * d.celda,
          cy = d.y + (Math.floor(indice / 3) + 0.5) * d.celda
        particulas.current.estallido(cx, cy, 18, 200, quien === 'X' ? COLOR_X : COLOR_O)
      }
      const final = ganador(j.tablero)
      if (final.resultado) {
        j.fin = final.resultado
        j.linea = final.linea
        j.tFin = ahora
        marcador.current[final.resultado]++
        if (final.resultado === 'empate') sonar('empate')
        else if (modoRef.current !== 'dos' && final.resultado === 'O') sonar('pierde')
        else sonar('gana')
      } else {
        j.turno = quien === 'X' ? 'O' : 'X'
        j.tTurno = ahora
      }
      refrescar((v) => v + 1)
    },
    [sonar],
  )

  useEffect(() => {
    let id = 0,
      antes = performance.now() / 1000,
      dimensiones = '',
      manoPrevia = false
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const ahora = ms / 1000,
        dt = Math.min(ahora - antes, 0.1)
      antes = ahora
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const lado = Math.min(alto * 0.68, 480 * escala),
        celda = lado / 3,
        x = (ancho - lado) / 2,
        y = (alto - lado) / 2 + 20 * escala
      const firma = `${ancho}-${alto}`
      if (firma !== dimensiones) {
        dimensiones = firma
        const d = { ancho, alto, x, y, lado, celda }
        disposicionRef.current = d
        setDisposicion(d)
      }
      panel(
        ctx,
        x - 18 * escala,
        y - 18 * escala,
        lado + 36 * escala,
        lado + 36 * escala,
        24 * escala,
        'rgba(17,10,19,.68)',
      )
      ctx.strokeStyle = 'rgba(255,255,255,.9)'
      ctx.lineWidth = 6 * escala
      ctx.lineCap = 'round'
      for (let k = 1; k < 3; k++) {
        ctx.beginPath()
        ctx.moveTo(x + k * celda, y + 10 * escala)
        ctx.lineTo(x + k * celda, y + lado - 10 * escala)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(x + 10 * escala, y + k * celda)
        ctx.lineTo(x + lado - 10 * escala, y + k * celda)
        ctx.stroke()
      }
      const manos = detector.manosRef.current
      let toma = false
      if (manos[0]) {
        const puntos = aPixeles(manos[0].puntos, ancho, alto)
        dibujarEsqueleto(ctx, puntos, escala)
        cursor.current = cursor.current
          ? { x: cursor.current.x * 0.5 + puntos[8].x * 0.5, y: cursor.current.y * 0.5 + puntos[8].y * 0.5 }
          : puntos[8]
        toma = pellizco.current.actualizar(manos[0].clave, puntos).evento === 'toma'
      } else cursor.current = null
      if (Boolean(manos.length) !== manoPrevia) {
        manoPrevia = Boolean(manos.length)
        setHayMano(manoPrevia)
      }
      const control = controles.current.actualizar(canvas, cursor.current, ahora, toma, 0.8, 35 * escala)
      if (control.objetivo !== objetivoAnterior.current && control.objetivo) {
        sonar('tic')
        objetivoAnterior.current = control.objetivo
      }
      if (!control.objetivo) objetivoAnterior.current = null
      if (control.objetivo?.startsWith('casilla-')) hover.current = Number(control.objetivo.slice(8))
      else if (cursor.current) hover.current = null
      const j = juego.current
      if (hover.current !== null && !j.tablero[hover.current] && !j.fin) {
        const i = hover.current,
          cx = x + ((i % 3) + 0.5) * celda,
          cy = y + (Math.floor(i / 3) + 0.5) * celda
        ctx.globalAlpha = 0.28
        dibujarFicha(ctx, j.turno, cx, cy, celda, 1, escala)
        ctx.globalAlpha = 1
      }
      j.tablero.forEach((ficha, i) => {
        if (ficha) {
          const cx = x + ((i % 3) + 0.5) * celda,
            cy = y + (Math.floor(i / 3) + 0.5) * celda
          dibujarFicha(ctx, ficha, cx, cy, celda, (ahora - j.puesto[i]) / 0.25, escala)
        }
      })
      if (j.linea) {
        const a = j.linea[0],
          c = j.linea[2],
          ax = x + ((a % 3) + 0.5) * celda,
          ay = y + (Math.floor(a / 3) + 0.5) * celda,
          cx = x + ((c % 3) + 0.5) * celda,
          cy = y + (Math.floor(c / 3) + 0.5) * celda,
          dx = cx - ax,
          dy = cy - ay,
          l = Math.hypot(dx, dy) || 1,
          e = celda * 0.35,
          ix = ax - (dx / l) * e,
          iy = ay - (dy / l) * e,
          fx = cx + (dx / l) * e,
          fy = cy + (dy / l) * e,
          p = Math.max(0, Math.min(1, (ahora - j.tFin - 0.25) / 0.35))
        if (p > 0) {
          ctx.lineCap = 'round'
          ctx.lineWidth = 20 * escala
          ctx.strokeStyle = '#20151d'
          ctx.beginPath()
          ctx.moveTo(ix, iy)
          ctx.lineTo(ix + (fx - ix) * p, iy + (fy - iy) * p)
          ctx.stroke()
          ctx.lineWidth = 12 * escala
          ctx.strokeStyle = DORADO
          ctx.stroke()
          if (p >= 1 && !j.celebrado) {
            j.celebrado = true
            j.linea.forEach((i) =>
              particulas.current.estallido(
                x + ((i % 3) + 0.5) * celda,
                y + (Math.floor(i / 3) + 0.5) * celda,
                30,
                300,
                DORADO,
              ),
            )
          }
        }
      }
      if (modoRef.current !== 'dos' && !j.fin && j.turno === 'O' && ahora - j.tTurno > 0.7) {
        const i = jugadaPc(j.tablero, modoRef.current === 'pc_imposible')
        j.turno = 'O'
        marcar(i, ahora, true)
      }
      if (j.fin && ahora - j.tFin > 3) nuevaRonda(j.empezo === 'X' ? 'O' : 'X')
      particulas.current.dibujar(ctx, dt, escala)
      if (cursor.current) {
        if (control.progreso > 0) {
          ctx.beginPath()
          ctx.arc(
            cursor.current.x,
            cursor.current.y,
            25 * escala,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * control.progreso,
          )
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 5 * escala
          ctx.stroke()
        }
        ctx.beginPath()
        ctx.arc(cursor.current.x, cursor.current.y, 11 * escala, 0, Math.PI * 2)
        ctx.fillStyle = j.turno === 'X' ? COLOR_X : COLOR_O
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
  }, [canvasRef, camara.videoRef, detector.manosRef, marcar, nuevaRonda, sonar])
  const j = juego.current,
    contraPc = modo !== 'dos'
  const estadoTexto =
    j.fin === 'empate'
      ? '¡Empate!'
      : j.fin === 'X'
        ? contraPc
          ? '¡Ganaste!'
          : '¡Ganó Jugador X!'
        : j.fin === 'O'
          ? contraPc
            ? '¡Ganó la PC!'
            : '¡Ganó Jugador O!'
          : contraPc && j.turno === 'O'
            ? 'La PC está pensando…'
            : contraPc
              ? 'Tu turno (X)'
              : `Turno de Jugador ${j.turno}`
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} aria-label="Tablero de triki frente a la cámara" />
          <BarraModo
            titulo="Triki"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="estado-triki" aria-live="polite">
            {estadoTexto}
          </div>
          {disposicion && (
            <div className="casillas-triki">
              {Array.from({ length: 9 }, (_, i) => (
                <button
                  key={i}
                  className="casilla-triki"
                  data-control-mano={`casilla-${i}`}
                  aria-label={`Casilla ${i + 1}${j.tablero[i] ? `, marcada con ${j.tablero[i]}` : ''}`}
                  disabled={Boolean(j.tablero[i] || j.fin || (contraPc && j.turno === 'O'))}
                  onClick={() => marcar(i)}
                  onPointerEnter={() => (hover.current = i)}
                  onPointerLeave={() => {
                    hover.current = null
                  }}
                  style={{
                    left: `${((disposicion.x + (i % 3) * disposicion.celda) / disposicion.ancho) * 100}%`,
                    top: `${((disposicion.y + Math.floor(i / 3) * disposicion.celda) / disposicion.alto) * 100}%`,
                    width: `${(disposicion.celda / disposicion.ancho) * 100}%`,
                    height: `${(disposicion.celda / disposicion.alto) * 100}%`,
                  }}
                />
              ))}
            </div>
          )}
          <aside className="marcador-triki">
            <strong>Marcador</strong>
            <div className="marcador-fila" style={{ color: COLOR_X }}>
              <span>{contraPc ? 'Tú' : 'Jugador X'}</span>
              <span>{marcador.current.X}</span>
            </div>
            <div className="marcador-fila" style={{ color: COLOR_O }}>
              <span>{contraPc ? 'PC' : 'Jugador O'}</span>
              <span>{marcador.current.O}</span>
            </div>
            <div className="marcador-fila">
              <span>Empates</span>
              <span>{marcador.current.empate}</span>
            </div>
          </aside>
          <aside className="panel-triki" aria-label="Opciones del juego">
            <button
              className={modo === 'pc_facil' ? 'activo' : ''}
              data-control-mano="modo-facil"
              onClick={() => cambiarModo('pc_facil')}
            >
              PC: fácil
            </button>
            <button
              className={modo === 'pc_imposible' ? 'activo' : ''}
              data-control-mano="modo-imposible"
              onClick={() => cambiarModo('pc_imposible')}
            >
              PC: imposible
            </button>
            <button
              className={modo === 'dos' ? 'activo' : ''}
              data-control-mano="modo-dos"
              onClick={() => cambiarModo('dos')}
            >
              2 jugadores
            </button>
            <button data-control-mano="reiniciar" onClick={reiniciar}>
              Reiniciar
            </button>
          </aside>
          {!hayMano && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">No veo tu mano; también puedes usar ratón o teclado</div>
          )}
          <div className="panel-inferior">
            <span>Pellizca o deja el dedo quieto 0,8 s sobre una casilla</span>
            <strong>
              {j.fin ? 'Otra ronda en 3 segundos' : contraPc ? 'Tú eres X' : `Turno ${j.turno}`}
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
        ruta="triki"
        titulo="Triki"
        icono="triki"
        color={COLOR}
        descripcion="Juega con la mano, el ratón o el teclado. En modo imposible, la computadora nunca pierde."
        pasos={[
          { titulo: 'Elige una casilla', texto: 'Pellizca o deja el índice quieto 0,8 segundos.' },
          { titulo: 'Cambia el rival', texto: 'Elige PC fácil, PC imposible o dos jugadores.' },
          {
            titulo: 'Siguiente ronda',
            texto: 'El marcador se conserva y la nueva ronda empieza sola en 3 segundos.',
          },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
