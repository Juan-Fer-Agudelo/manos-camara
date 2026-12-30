import { useEffect, useMemo, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { aPixeles, dibujarEsqueleto, dibujarVideo, prepararCanvas, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco } from '../motor/geometria'
import { useAudio } from '../motor/Audio'
import { barrido, mezclar, ruido, tono } from '../motor/sintesis'
import type { Punto } from '../tipos'

const COLOR = '#8e24aa',
  PUNTAS = [4, 8, 12, 16, 20],
  NOMBRES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
  SEMITONOS = [0, 2, 4, 5, 7, 9, 11],
  NEGRAS: Record<number, number> = { 0: 1, 1: 3, 3: 6, 4: 8, 5: 10 }
type Caja = { c: [number, number, number, number]; s: number; n: string }
const TAMBORES = [
  ['Platillo', 0.14, 0.42, 0.12, '#e6c828'],
  ['Hi-hat', 0.3, 0.62, 0.1, '#c8c8c8'],
  ['Tom 1', 0.42, 0.4, 0.1, '#d23c3c'],
  ['Tom 2', 0.58, 0.4, 0.1, '#e6823c'],
  ['Caja', 0.7, 0.62, 0.11, '#e6e6e6'],
  ['Bombo', 0.5, 0.78, 0.15, '#282828'],
] as const
function teclado(ancho: number, alto: number) {
  const blancas: Caja[] = [],
    negras: Caja[] = [],
    y = alto * 0.6,
    w = ancho / 14
  for (let i = 0; i < 14; i++) {
    const [o, g] = [Math.floor(i / 7), i % 7]
    blancas.push({ c: [i * w, y, (i + 1) * w, alto], s: o * 12 + SEMITONOS[g], n: NOMBRES[g] })
    if (NEGRAS[g] !== undefined && i < 13) {
      const x = (i + 1) * w
      negras.push({ c: [x - w * 0.3, y, x + w * 0.3, y + (alto - y) * 0.6], s: o * 12 + NEGRAS[g], n: '' })
    }
  }
  return { blancas, negras }
}
const enCaja = (p: Punto, c: number[]) => p.x >= c[0] && p.x <= c[2] && p.y >= c[1] && p.y <= c[3]

export function PianoBateria() {
  const { canvasRef, camara, detector } = useModoManos(2),
    tutorial = useTutorial(),
    audio = useAudio(),
    [modo, setModo] = useState<'piano' | 'bateria'>('piano'),
    modoRef = useRef(modo)
  modoRef.current = modo
  const notas = useMemo(
    () =>
      Array.from({ length: 24 }, (_, s) =>
        tono(
          261.63 * 2 ** (s / 12),
          2.2,
          [
            [1, 1],
            [2, 0.6],
            [3, 0.3],
            [4, 0.15],
            [5, 0.08],
          ],
          1.2,
        ),
      ),
    [],
  )
  const golpes = useMemo(
    () => [
      ruido(1.4, 3, true),
      ruido(0.12, 40, true),
      barrido(260, 180, 0.45, 18, 8),
      barrido(190, 130, 0.5, 18, 7),
      mezclar({ datos: ruido(0.25, 18), nivel: 0.7 }, { datos: barrido(220, 180, 0.25, 30, 22) }),
      barrido(140, 50, 0.5, 25, 7),
    ],
    [],
  )
  const controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco()),
    dedoEn = useRef(new Map<string, string | null>()),
    prevY = useRef(new Map<string, number>()),
    ultimo = useRef(new Map<string, number>()),
    brillo = useRef(new Map<string, number>()),
    ultimoResultado = useRef(-1),
    [hayManos, setHayManos] = useState(false)
  useEffect(() => {
    dedoEn.current.clear()
    prevY.current.clear()
  }, [modo])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'i') setModo((m) => (m === 'piano' ? 'bateria' : 'piano'))
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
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
      dibujarVideo(ctx, video, ancho, alto)
      const ahora = ms / 1000,
        manos = detector.manosRef.current,
        nueva = ultimoResultado.current !== detector.resultadoIdRef.current
      ultimoResultado.current = detector.resultadoIdRef.current
      const t = teclado(ancho, alto),
        tocando = new Set<string>(),
        puntas: { p: Punto; id: string }[] = []
      if (nueva)
        for (const mano of manos) {
          const pts = aPixeles(mano.puntos, ancho, alto)
          for (const punta of PUNTAS) {
            const p = pts[punta],
              ident = `${mano.clave}-${punta}`
            let objetivo: string | null = null
            if (modoRef.current === 'piano') {
              const tecla = [...t.negras, ...t.blancas].find((k) => enCaja(p, k.c))
              if (tecla) objetivo = `n${tecla.s}`
            } else {
              const i = TAMBORES.findIndex(
                ([, fx, fy, fr]) => Math.hypot(p.x - fx * ancho, p.y - fy * alto) < fr * alto,
              )
              if (i >= 0) objetivo = `t${i}`
            }
            const antes = dedoEn.current.get(ident) ?? null,
              baja = p.y - (prevY.current.get(ident) ?? p.y)
            prevY.current.set(ident, p.y)
            if (objetivo) {
              tocando.add(objetivo)
              if (
                objetivo !== antes &&
                (modoRef.current === 'piano' || baja > 2 * escala) &&
                ahora - (ultimo.current.get(objetivo) ?? 0) > 0.12
              ) {
                ultimo.current.set(objetivo, ahora)
                brillo.current.set(objetivo, ahora)
                const indice = Number(objetivo.slice(1))
                audio.reproducir(
                  objetivo[0] === 'n' ? notas[indice] : golpes[indice],
                  objetivo[0] === 'n' ? 0.45 : 0.6,
                  (p.x / ancho) * 2 - 1,
                )
              }
            }
            dedoEn.current.set(ident, objetivo)
            puntas.push({ p, id: ident })
          }
        }
      else
        for (const mano of manos) {
          const pts = aPixeles(mano.puntos, ancho, alto)
          for (const punta of PUNTAS) puntas.push({ p: pts[punta], id: `${mano.clave}-${punta}` })
        }
      const vistos = new Set(puntas.map((x) => x.id))
      for (const key of dedoEn.current.keys())
        if (!vistos.has(key)) {
          dedoEn.current.delete(key)
          prevY.current.delete(key)
        }
      for (const objetivo of dedoEn.current.values()) if (objetivo) tocando.add(objetivo)
      if (modoRef.current === 'piano') {
        for (const k of t.blancas) {
          const enc = tocando.has(`n${k.s}`),
            luz = Math.max(0, 1 - (ahora - (brillo.current.get(`n${k.s}`) ?? -9)) / 0.4)
          ctx.fillStyle = luz
            ? `rgba(255,178,80,${0.72 + 0.25 * luz})`
            : enc
              ? 'rgba(255,230,180,.86)'
              : 'rgba(255,255,255,.78)'
          ctx.fillRect(k.c[0], k.c[1], k.c[2] - k.c[0], k.c[3] - k.c[1])
          ctx.strokeStyle = '#444'
          ctx.lineWidth = 2 * escala
          ctx.strokeRect(k.c[0], k.c[1], k.c[2] - k.c[0], k.c[3] - k.c[1])
          texto(ctx, k.n, (k.c[0] + k.c[2]) / 2, k.c[3] - 22 * escala, 17 * escala, {
            centro: true,
            color: '#222',
          })
        }
        for (const k of t.negras) {
          const activo = tocando.has(`n${k.s}`) || ahora - (brillo.current.get(`n${k.s}`) ?? -9) < 0.3
          ctx.fillStyle = activo ? '#e6a05a' : '#191919'
          ctx.fillRect(k.c[0], k.c[1], k.c[2] - k.c[0], k.c[3] - k.c[1])
        }
      } else
        for (let i = 0; i < TAMBORES.length; i++) {
          const [n, fx, fy, fr, color] = TAMBORES[i],
            luz = Math.max(0, 1 - (ahora - (brillo.current.get(`t${i}`) ?? -9)) / 0.3),
            x = fx * ancho,
            y = fy * alto,
            r = fr * alto * (1 + 0.12 * luz)
          ctx.globalAlpha = 0.58 + 0.38 * luz
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fillStyle = color
          ctx.fill()
          ctx.globalAlpha = 1
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = (luz ? 3 : 2) * escala
          ctx.stroke()
          texto(ctx, n, x, y, 20 * escala, { centro: true, peso: 800 })
        }
      for (const mano of manos) dibujarEsqueleto(ctx, aPixeles(mano.puntos, ancho, alto), escala)
      for (const { p } of puntas) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 9 * escala, 0, Math.PI * 2)
        ctx.fillStyle = '#ffd800'
        ctx.fill()
      }
      if (Boolean(manos.length) !== prev) {
        prev = Boolean(manos.length)
        setHayManos(prev)
      }
      const primera = manos[0],
        pts = primera ? aPixeles(primera.puntos, ancho, alto) : null,
        cursor = pts?.[8] ?? null,
        toma = primera && pts ? pellizco.current.actualizar(primera.clave, pts).evento === 'toma' : false,
        control = controles.current.actualizar(canvas, cursor, ms / 1000, Boolean(toma), 0.8, 35 * escala)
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
  }, [audio, canvasRef, camara.videoRef, detector.manosRef, detector.resultadoIdRef, golpes, notas])
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Piano y batería"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="selector-instrumento" style={{ '--color': COLOR } as React.CSSProperties}>
            <button
              className={modo === 'piano' ? 'activo' : ''}
              data-control-mano="piano"
              onClick={() => setModo('piano')}
            >
              Piano
            </button>
            <button
              className={modo === 'bateria' ? 'activo' : ''}
              data-control-mano="bateria"
              onClick={() => setModo('bateria')}
            >
              Batería
            </button>
          </div>
          {!hayManos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Muestra una o dos manos para tocar</div>
          )}
          <div className="panel-inferior">
            <span>
              {modo === 'piano'
                ? 'Entra en una tecla con cualquier punta de dedo'
                : 'Entra en un tambor con un movimiento hacia abajo'}
            </span>
            <strong>I: cambiar instrumento</strong>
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
        ruta="piano-bateria"
        titulo="Piano y batería"
        icono="piano"
        color={COLOR}
        descripcion="Toca dos octavas o seis tambores con las puntas de los dedos."
        pasos={[
          { titulo: 'Elige', texto: 'Cambia entre Piano y Batería con el botón o la tecla I.' },
          { titulo: 'Piano', texto: 'Entra en cualquier tecla con una punta de dedo.' },
          { titulo: 'Batería', texto: 'Golpea cada círculo con un movimiento hacia abajo.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
