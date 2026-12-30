import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useModoManos } from '../hooks/useModoManos'
import { useTutorial } from '../hooks/useTutorial'
import { aPixeles, dibujarEsqueleto, dibujarVideo, panel, prepararCanvas, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco } from '../motor/geometria'
import { useAudio } from '../motor/Audio'
import { popBurbuja, sonidoBomba, sonidoDorada, sonidoFin } from '../motor/sonidosJuegos'
import type { Punto } from '../tipos'

const COLOR = '#039be5',
  PUNTAS = [4, 8, 12, 16, 20],
  DURACION = 45,
  COLORES = ['#50b4ff', '#78dc78', '#ff8cdc', '#ffc85a', '#b478ff', '#ffff78']
type Tipo = 'normal' | 'dorada' | 'bomba'
type Burbuja = { tipo: Tipo; x: number; y: number; r: number; vy: number; fase: number; color: string }
type Particula = { x: number; y: number; vx: number; vy: number; vida: number; color: string }
type Flotante = { t: string; x: number; y: number; vida: number; color: string }
function crearBurbuja(ancho: number, alto: number, nivel: number, escala: number): Burbuja {
  const n = Math.random(),
    tipo = n < 0.08 + 0.04 * nivel ? 'bomba' : n < 0.16 + 0.04 * nivel ? 'dorada' : 'normal',
    r = (tipo === 'normal' ? 28 + Math.random() * 32 : 38) * escala
  return {
    tipo,
    x: r + 10 * escala + Math.random() * Math.max(1, ancho - 2 * r - 20 * escala),
    y: alto + r,
    r,
    vy: (110 + Math.random() * 80) * (1 + 0.5 * nivel) * escala,
    fase: Math.random() * 6.28,
    color: COLORES[Math.floor(Math.random() * COLORES.length)],
  }
}
function dibujarBurbuja(ctx: CanvasRenderingContext2D, b: Burbuja, escala: number) {
  if (b.tipo === 'bomba') {
    ctx.fillStyle = '#1e1e1e'
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#dc0000'
    ctx.lineWidth = 3 * escala
    ctx.stroke()
    ctx.strokeStyle = '#a0783c'
    ctx.lineWidth = 4 * escala
    ctx.beginPath()
    ctx.moveTo(b.x + b.r * 0.5, b.y - b.r + 4 * escala)
    ctx.lineTo(b.x + b.r, b.y - b.r - 12 * escala)
    ctx.stroke()
    ctx.fillStyle = '#ffb400'
    ctx.beginPath()
    ctx.arc(b.x + b.r, b.y - b.r - 14 * escala, 6 * escala, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  const color = b.tipo === 'dorada' ? '#fac828' : b.color
  ctx.globalAlpha = b.tipo === 'dorada' ? 0.72 : 0.35
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.strokeStyle = color
  ctx.lineWidth = 3 * escala
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,.9)'
  ctx.beginPath()
  ctx.ellipse(b.x - b.r / 3, b.y - b.r / 3, b.r / 4, b.r / 7, -0.7, 0, Math.PI * 2)
  ctx.fill()
}

export function Burbujas() {
  const { canvasRef, camara, detector } = useModoManos(2),
    tutorial = useTutorial(),
    audio = useAudio()
  const sonidos = useMemo(
    () => ({
      pops: [500, 650, 800, 1000].map(popBurbuja),
      dorada: sonidoDorada(),
      bomba: sonidoBomba(),
      fin: sonidoFin(),
    }),
    [],
  )
  const [etapa, setEtapa] = useState<'inicio' | 'jugando' | 'fin'>('inicio'),
    etapaRef = useRef(etapa)
  etapaRef.current = etapa
  const [puedeJugar, setPuedeJugar] = useState(true),
    [hayManos, setHayManos] = useState(false),
    burbujas = useRef<Burbuja[]>([]),
    particulas = useRef<Particula[]>([]),
    flotantes = useRef<Flotante[]>([]),
    puntos = useRef(0),
    combo = useRef(0),
    record = useRef(Number(localStorage.getItem('record-burbujas')) || 0),
    nuevoRecord = useRef(false),
    inicio = useRef(0),
    proxima = useRef(0),
    ultimoPop = useRef(0),
    controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco())
  const empezar = useCallback(() => {
    etapaRef.current = 'jugando'
    setEtapa('jugando')
    setPuedeJugar(false)
    puntos.current = 0
    combo.current = 0
    burbujas.current = []
    inicio.current = performance.now() / 1000
    proxima.current = inicio.current
    nuevoRecord.current = false
    audio.reproducir(sonidos.pops[0], 0.5)
  }, [audio, sonidos])
  useEffect(() => {
    let id = 0,
      antes = performance.now() / 1000,
      prev = false
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const ahora = ms / 1000,
        dt = Math.min(ahora - antes, 0.1)
      antes = ahora
      const { ctx, ancho, alto, escala } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const manos = detector.manosRef.current,
        puntas: Punto[] = []
      for (const mano of manos) {
        const pts = aPixeles(mano.puntos, ancho, alto)
        dibujarEsqueleto(ctx, pts, escala)
        PUNTAS.forEach((i) => puntas.push(pts[i]))
      }
      if (Boolean(manos.length) !== prev) {
        prev = Boolean(manos.length)
        setHayManos(prev)
      }
      if (etapaRef.current === 'jugando') {
        const trans = ahora - inicio.current,
          nivel = trans / DURACION
        if (ahora >= proxima.current) {
          burbujas.current.push(crearBurbuja(ancho, alto, nivel, escala))
          proxima.current = ahora + Math.max(0.25, 0.8 - 0.5 * nivel) * (0.6 + Math.random() * 0.7)
        }
        for (let i = burbujas.current.length - 1; i >= 0; i--) {
          const b = burbujas.current[i]
          b.y -= b.vy * dt
          b.x += Math.sin(ahora * 2 + b.fase) * 40 * escala * dt
          if (b.y < -b.r) {
            burbujas.current.splice(i, 1)
            continue
          }
          if (puntas.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < b.r + 8 * escala)) {
            burbujas.current.splice(i, 1)
            let valor: number, colores: string[]
            if (b.tipo === 'bomba') {
              puntos.current = Math.max(0, puntos.current - 5)
              combo.current = 0
              valor = -5
              audio.reproducir(sonidos.bomba, 0.7)
              colores = ['#ff0000', '#ffa000', '#282828']
            } else {
              combo.current = ahora - ultimoPop.current < 1 ? combo.current + 1 : 1
              ultimoPop.current = ahora
              valor = (b.tipo === 'dorada' ? 5 : 1) + Math.floor(combo.current / 5)
              puntos.current += valor
              audio.reproducir(
                b.tipo === 'dorada'
                  ? sonidos.dorada
                  : sonidos.pops[Math.min(Math.floor((60 * escala - b.r) / (9 * escala)), 3)],
                0.5,
              )
              colores = b.tipo === 'dorada' ? ['#fac828'] : [b.color, '#fff']
            }
            flotantes.current.push({
              t: valor > 0 ? `+${valor}` : '−5',
              x: b.x,
              y: b.y,
              vida: 1,
              color: valor > 0 ? '#78ffff' : '#ff5050',
            })
            for (let n = 0; n < 14; n++) {
              const a = Math.random() * Math.PI * 2,
                v = (150 + Math.random() * 230) * escala
              particulas.current.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * v,
                vy: Math.sin(a) * v,
                vida: 0.5,
                color: colores[Math.floor(Math.random() * colores.length)],
              })
            }
          }
        }
        for (const b of burbujas.current) dibujarBurbuja(ctx, b, escala)
        const queda = DURACION - trans
        panel(
          ctx,
          12 * escala,
          80 * escala,
          ancho - 24 * escala,
          54 * escala,
          14 * escala,
          'rgba(8,11,20,.58)',
        )
        texto(ctx, `Puntos: ${puntos.current}`, 30 * escala, 107 * escala, 26 * escala, { peso: 800 })
        texto(ctx, `Tiempo: ${Math.max(0, queda).toFixed(0)}`, ancho / 2, 107 * escala, 26 * escala, {
          centro: true,
          peso: 800,
          color: queda < 10 ? '#ff5a64' : '#fff',
        })
        if (combo.current >= 3)
          texto(ctx, `Combo x${combo.current}`, ancho - 30 * escala, 107 * escala, 26 * escala, {
            peso: 800,
            color: '#78e6ff',
          })
        if (queda <= 0) {
          etapaRef.current = 'fin'
          setEtapa('fin')
          burbujas.current = []
          audio.reproducir(sonidos.fin, 0.5)
          if (puntos.current > record.current) {
            record.current = puntos.current
            nuevoRecord.current = true
            localStorage.setItem('record-burbujas', String(record.current))
          }
          setTimeout(() => setPuedeJugar(true), 1500)
        }
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.38)'
        ctx.fillRect(0, 0, ancho, alto)
        texto(
          ctx,
          etapaRef.current === 'inicio' ? 'Burbujas' : `¡${puntos.current} puntos!`,
          ancho / 2,
          alto / 2 - 150 * escala,
          62 * escala,
          { centro: true, peso: 800, color: etapaRef.current === 'inicio' ? '#fff' : '#78e6ff' },
        )
        texto(
          ctx,
          etapaRef.current === 'inicio'
            ? 'Normales +1 · doradas +5 · bombas −5'
            : nuevoRecord.current
              ? '¡Nuevo récord!'
              : `Récord: ${record.current}`,
          ancho / 2,
          alto / 2 - 88 * escala,
          24 * escala,
          { centro: true },
        )
        if (
          puedeJugar &&
          puntas.some((p) => Math.hypot(p.x - ancho / 2, p.y - (alto / 2 + 40 * escala)) < 90 * escala)
        )
          empezar()
      }
      for (let i = particulas.current.length - 1; i >= 0; i--) {
        const p = particulas.current[i]
        p.vida -= dt
        if (p.vida <= 0) {
          particulas.current.splice(i, 1)
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += 500 * escala * dt
        ctx.globalAlpha = p.vida / 0.5
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, Math.max(1, (7 * p.vida) / 0.5) * escala, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      for (let i = flotantes.current.length - 1; i >= 0; i--) {
        const f = flotantes.current[i]
        f.vida -= dt
        f.y -= 60 * escala * dt
        if (f.vida <= 0) {
          flotantes.current.splice(i, 1)
          continue
        }
        texto(ctx, f.t, f.x, f.y, 32 * escala, { centro: true, peso: 800, color: f.color })
      }
      for (const p of puntas) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 8 * escala, 0, Math.PI * 2)
        ctx.fillStyle = '#fff'
        ctx.fill()
      }
      const primera = manos[0],
        pts = primera ? aPixeles(primera.puntos, ancho, alto) : null,
        cursor = pts?.[8] ?? null,
        toma = primera && pts ? pellizco.current.actualizar(primera.clave, pts).evento === 'toma' : false,
        control = controles.current.actualizar(canvas, cursor, ahora, Boolean(toma), 0.8, 35 * escala)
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
  }, [audio, canvasRef, camara.videoRef, detector.manosRef, empezar, puedeJugar, sonidos])
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Burbujas"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          {etapa !== 'jugando' && puedeJugar && (
            <button className="boton-burbuja" data-control-mano="jugar" onClick={empezar}>
              {etapa === 'inicio' ? 'JUGAR' : 'OTRA VEZ'}
            </button>
          )}
          {!hayManos && camara.estado === 'lista' && detector.estado === 'listo' && (
            <div className="aviso-no-detectado">Muestra una o dos manos para jugar</div>
          )}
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
        ruta="burbujas"
        titulo="Burbujas"
        icono="burbujas"
        color={COLOR}
        descripcion="Tienes 45 segundos para conseguir la mayor puntuación."
        pasos={[
          { titulo: 'Empieza', texto: 'Toca la burbuja JUGAR con cualquier punta.' },
          { titulo: 'Suma', texto: 'Normales +1 y doradas +5. Los combos añaden puntos.' },
          { titulo: 'Evita bombas', texto: 'Las negras restan 5 puntos y rompen el combo.' },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
