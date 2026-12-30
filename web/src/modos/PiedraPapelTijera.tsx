import { useEffect, useMemo, useRef } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { aPixeles, dibujarEsqueleto, dibujarVideo, panel, prepararCanvas, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { dedosLevantados, Pellizco } from '../motor/geometria'
import { useAudio } from '../motor/Audio'
import { concatenar, tono } from '../motor/sintesis'
import type { Punto } from '../tipos'

const COLOR = '#43a047',
  JUGADAS = ['Piedra', 'Papel', 'Tijera'] as const,
  CUENTA = ['Piedra…', 'papel…', 'tijera…', '¡Ya!'],
  GANA: Record<string, string> = { Piedra: 'Tijera', Papel: 'Piedra', Tijera: 'Papel' }
type Jugada = (typeof JUGADAS)[number]
type Estado = 'espera' | 'cuenta' | 'resultado'
function leerJugada(p: Punto[]): Jugada | null {
  const d = dedosLevantados(p).slice(1)
  if (d.filter(Boolean).length === 0) return 'Piedra'
  if (d.filter(Boolean).length >= 4) return 'Papel'
  if (d[0] && d[1] && !d[2] && !d[3]) return 'Tijera'
  return null
}
function moda(v: Jugada[]) {
  return (
    JUGADAS.map((j) => [j, v.filter((x) => x === j).length] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ??
    null
  )
}
function icono(ctx: CanvasRenderingContext2D, j: Jugada, x: number, y: number, t: number) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (j === 'Piedra') {
    ctx.fillStyle = '#7d8288'
    ctx.strokeStyle = '#444'
    ctx.lineWidth = t * 0.04
    ctx.beginPath()
    for (let i = 0; i < 14; i++) {
      const a = (Math.PI * 2 * i) / 14,
        r = t * (0.85 + 0.15 * Math.sin(i * 2.7)),
        px = x + r * Math.cos(a),
        py = y + r * 0.8 * Math.sin(a)
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  } else if (j === 'Papel') {
    ctx.fillStyle = '#fafafa'
    ctx.strokeStyle = '#666'
    ctx.lineWidth = t * 0.03
    ctx.beginPath()
    ctx.rect(x - t * 0.7, y - t, x + t * 1.4, t * 2)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = '#c9a98c'
    for (let k = 0; k < 5; k++) {
      const yy = y - t * 0.45 + k * t * 0.28
      ctx.beginPath()
      ctx.moveTo(x - t * 0.5, yy)
      ctx.lineTo(x + t * 0.5, yy)
      ctx.stroke()
    }
  } else {
    ctx.strokeStyle = '#d0d0d8'
    ctx.lineWidth = t * 0.13
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - t * 0.55, y - t)
    ctx.moveTo(x, y)
    ctx.lineTo(x + t * 0.55, y - t)
    ctx.stroke()
    ctx.strokeStyle = '#dc2828'
    ctx.lineWidth = t * 0.1
    ctx.beginPath()
    ctx.arc(x - t * 0.35, y + t * 0.6, t * 0.25, 0, Math.PI * 2)
    ctx.moveTo(x + t * 0.6, y + t * 0.6)
    ctx.arc(x + t * 0.35, y + t * 0.6, t * 0.25, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

export function PiedraPapelTijera() {
  const { canvasRef, camara, detector } = useModoManos(1),
    tutorial = useTutorial(),
    audio = useAudio()
  const sonidos = useMemo(
    () => ({
      tic: tono(880, 0.12, undefined, 20),
      ya: tono(1320, 0.25, undefined, 10),
      gana: concatenar(
        ...[523, 659, 784].map((f) => tono(f, 0.14, undefined, 8)),
        tono(1046, 0.6, undefined, 4),
      ),
      pierde: concatenar(
        tono(392, 0.2, undefined, 6),
        tono(349, 0.2, undefined, 6),
        tono(262, 0.6, undefined, 4),
      ),
      empate: concatenar(tono(660, 0.15, undefined, 8), tono(660, 0.4, undefined, 6)),
    }),
    [],
  )
  const estado = useRef<Estado>('espera'),
    desde = useRef(performance.now() / 1000),
    pasoSonado = useRef(-1),
    lecturas = useRef<Jugada[]>([]),
    tuya = useRef<Jugada | null>(null),
    compu = useRef<Jugada | null>(null),
    resultado = useRef(''),
    marcador = useRef([0, 0, 0]),
    ultimoResultado = useRef(-1),
    controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco())
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r') marcador.current = [0, 0, 0]
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])
  useEffect(() => {
    let id = 0
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const ahora = ms / 1000,
        { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const manos = detector.manosRef.current,
        pts = manos[0] ? aPixeles(manos[0].puntos, ancho, alto) : null,
        jugada = pts ? leerJugada(pts) : null,
        nueva = ultimoResultado.current !== detector.resultadoIdRef.current
      ultimoResultado.current = detector.resultadoIdRef.current
      if (pts) dibujarEsqueleto(ctx, pts, escala)
      if (estado.current === 'espera') {
        if (!pts) desde.current = ahora
        else if (ahora - desde.current > 0.8) {
          estado.current = 'cuenta'
          desde.current = ahora
          pasoSonado.current = -1
          lecturas.current = []
        }
        texto(ctx, 'Muestra tu mano para jugar', ancho / 2, alto / 2, 44 * escala, {
          centro: true,
          peso: 800,
        })
      } else if (estado.current === 'cuenta') {
        const paso = Math.floor((ahora - desde.current) / 0.65)
        if (paso !== pasoSonado.current && paso < 4) {
          audio.reproducir(paso === 3 ? sonidos.ya : sonidos.tic, paso === 3 ? 0.5 : 0.4)
          pasoSonado.current = paso
        }
        if (paso < 4)
          texto(ctx, CUENTA[paso], ancho / 2, alto / 2, 78 * escala, {
            centro: true,
            peso: 800,
            color: paso === 3 ? '#78e6ff' : '#fff',
          })
        if (paso === 3 && jugada && nueva) lecturas.current.push(jugada)
        if (ahora - desde.current > 2.75) {
          tuya.current = lecturas.current.length ? moda(lecturas.current) : null
          compu.current = JUGADAS[Math.floor(Math.random() * 3)]
          if (!tuya.current) resultado.current = 'No entendí tu jugada'
          else if (tuya.current === compu.current) {
            resultado.current = '¡Empate!'
            marcador.current[2]++
            audio.reproducir(sonidos.empate, 0.4)
          } else if (GANA[tuya.current] === compu.current) {
            resultado.current = '¡Ganaste!'
            marcador.current[0]++
            audio.reproducir(sonidos.gana, 0.5)
          } else {
            resultado.current = 'Perdiste'
            marcador.current[1]++
            audio.reproducir(sonidos.pierde, 0.5)
          }
          estado.current = 'resultado'
          desde.current = ahora
        }
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.5)'
        ctx.fillRect(0, 70 * escala, ancho, alto - 120 * escala)
        for (const [x, n, j] of [
          [ancho * 0.25, 'Tú', tuya.current],
          [ancho * 0.75, 'Computadora', compu.current],
        ] as const) {
          texto(ctx, n, x, 130 * escala, 30 * escala, { centro: true, peso: 800 })
          if (j) {
            icono(ctx, j, x, alto * 0.47, 95 * escala)
            texto(ctx, j, x, alto * 0.47 + 130 * escala, 28 * escala, { centro: true })
          } else texto(ctx, '?', x, alto * 0.47, 100 * escala, { centro: true, peso: 800 })
        }
        texto(ctx, 'vs', ancho / 2, alto * 0.47, 42 * escala, { centro: true, peso: 800 })
        texto(ctx, resultado.current, ancho / 2, alto - 105 * escala, 52 * escala, {
          centro: true,
          peso: 800,
          color:
            resultado.current === '¡Ganaste!'
              ? '#78ff78'
              : resultado.current === 'Perdiste'
                ? '#ff5a64'
                : '#78e6ff',
        })
        if (ahora - desde.current > 3) {
          estado.current = pts ? 'cuenta' : 'espera'
          desde.current = ahora
          pasoSonado.current = -1
          lecturas.current = []
        }
      }
      panel(ctx, 12 * escala, 80 * escala, ancho - 24 * escala, 50 * escala, 14 * escala, 'rgba(8,11,20,.68)')
      texto(
        ctx,
        `Tú ${marcador.current[0]}  —  ${marcador.current[1]} Computadora      (empates: ${marcador.current[2]})`,
        ancho / 2,
        105 * escala,
        25 * escala,
        { centro: true, peso: 800 },
      )
      if (estado.current !== 'resultado' && pts)
        texto(ctx, `Veo: ${jugada ?? '…'}`, 24 * escala, alto - 78 * escala, 24 * escala, { peso: 800 })
      const cursor = pts?.[8] ?? null,
        toma = manos[0] && pts ? pellizco.current.actualizar(manos[0].clave, pts).evento === 'toma' : false,
        control = controles.current.actualizar(canvas, cursor, ahora, Boolean(toma), 0.8, 35 * escala)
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
        ctx.arc(cursor.x, cursor.y, 8 * escala, 0, Math.PI * 2)
        ctx.fillStyle = '#fff'
        ctx.fill()
      }
    }
    id = requestAnimationFrame(bucle)
    return () => {
      cancelAnimationFrame(id)
      controles.current.limpiar()
    }
  }, [audio, camara.videoRef, canvasRef, detector.manosRef, detector.resultadoIdRef, sonidos])
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Piedra, papel o tijera"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="panel-inferior">
            <span>Puño: piedra · mano abierta: papel · índice y medio: tijera</span>
            <strong>R: reiniciar marcador</strong>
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
        ruta="piedra-papel-tijera"
        titulo="Piedra, papel o tijera"
        icono="ppt"
        color={COLOR}
        descripcion="Haz tu jugada al llegar a ¡Ya! y compite contra la computadora."
        pasos={[
          { titulo: 'Muestra una mano', texto: 'La cuenta empieza después de 0,8 segundos.' },
          { titulo: 'Forma la jugada', texto: 'Puño, mano abierta o índice y medio.' },
          { titulo: 'Juega otra vez', texto: 'La siguiente cuenta empieza sola después de 3 segundos.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
