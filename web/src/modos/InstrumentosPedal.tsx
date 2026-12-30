/**
 * Instrumentos con teclas y pedal (instrumentos_pedal.py): bateria con el cuerpo y piano de 3 octavas.
 *
 * - Bateria (modelo de postura): mano derecha -> muslo izquierdo = hi-hat · cualquier mano -> muslo
 *   derecho = redoblante · pie derecho o pedal = bombo · pie izquierdo = pedal del hi-hat ·
 *   platillo, toms y crash en circulos arriba.
 * - Piano (modelo de manos): teclado de la PC (A W S E D F T G Y H U J K O L P Ñ, Z/X o flechas
 *   para la octava) y tambien con los dedos. El pedal es de sostenido.
 * F2 aprende el pedal (tecla, control de juego o MIDI), Tab cambia de instrumento.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { BarraModo } from '../componentes/BarraModo'
import { EstadoEscena } from '../componentes/EstadoEscena'
import { TutorialModo } from '../componentes/TutorialModo'
import { useCamara } from '../hooks/useCamara'
import { useDetectorManos } from '../hooks/useDetectorManos'
import { useTutorial } from '../hooks/useTutorial'
import { useVision } from '../hooks/useVision'
import { useAudio } from '../motor/Audio'
import { BateriaCuerpo } from '../motor/bateriaCuerpo'
import { aPixeles, dibujarEsqueleto, dibujarVideo, prepararCanvas, texto } from '../motor/canvas'
import { ControlesMano } from '../motor/ControlesMano'
import { Pellizco } from '../motor/geometria'
import { Pedal } from '../motor/pedal'
import {
  MotorInstrumentos,
  ondaPiano,
  prepararPiano,
  sonidosBateria,
  VOLUMEN_PIANO,
  type Voz,
} from '../motor/sonidosInstrumentos'
import { crearTeclado, letraPiano, PRIMERA_NOTA, TecladoPC, ULTIMA_NOTA } from '../motor/tecladoPiano'
import type { Punto } from '../tipos'
import '../estilos/fase3-c.css'

const COLOR = '#5e35b1',
  PUNTAS = [4, 8, 12, 16, 20],
  ESPERA_REPETIR = 0.12
type Instrumento = 'bateria' | 'piano'

const esCampoDeTexto = (destino: EventTarget | null) =>
  destino instanceof HTMLInputElement ||
  destino instanceof HTMLSelectElement ||
  destino instanceof HTMLTextAreaElement

export function InstrumentosPedal() {
  const canvasRef = useRef<HTMLCanvasElement>(null),
    camara = useCamara(),
    tutorial = useTutorial(),
    audio = useAudio(),
    [instrumento, setInstrumento] = useState<Instrumento>('bateria'),
    piano = instrumento === 'piano',
    lista = camara.estado === 'lista',
    // Solo un detector a la vez: manos para el piano, cuerpo para la bateria
    detector = useDetectorManos(camara.videoRef, lista && piano, 2),
    vision = useVision(camara.videoRef, lista && !piano, 'postura'),
    pianoRef = useRef(piano)
  pianoRef.current = piano

  const motor = useRef<MotorInstrumentos>(null!),
    pedal = useRef<Pedal>(null!),
    bateria = useRef<BateriaCuerpo>(null!),
    tecladoPC = useRef<TecladoPC>(null!),
    sostenidas = useRef<Voz[]>([]), // notas que siguen sonando gracias al pedal
    canalTecla = useRef(new Map<number, Voz>()), // semitono -> nota del teclado de la PC
    canalDedo = useRef(new Map<string, Voz>()), // dedo -> nota que toca ese dedo
    dedoEn = useRef(new Map<string, number | null>()),
    ultimo = useRef(new Map<number, number>()),
    encendido = useRef(new Map<number, number>()),
    ultimoBombo = useRef(-10),
    indicadorRef = useRef<HTMLDivElement>(null),
    [pedalInfo, setPedalInfo] = useState({ descripcion: '', aprendiendo: false, sinConfig: true, aviso: '' })

  // Las piezas se crean una sola vez (sus funciones leen las referencias de arriba)
  if (!motor.current) {
    motor.current = new MotorInstrumentos()
    const ahora = () => performance.now() / 1000
    const soltar = (voz: Voz, ms: number) => {
      if (pedal.current.pisado) sostenidas.current.push(voz)
      else voz.apagar(ms)
    }
    /** Lo llaman el pedal y la camara (pie derecho). Si llegan casi a la vez, suena una sola vez. */
    const tocarBombo = () => {
      const t = ahora()
      if (t - ultimoBombo.current < 0.18) return false
      ultimoBombo.current = t
      const { onda, volumen } = sonidosBateria().bombo
      motor.current.tocar(onda, volumen)
      bateria.current.brillo.set('bombo', t)
      return true
    }
    bateria.current = new BateriaCuerpo(tocarBombo, (sonido) => {
      const { onda, volumen } = sonidosBateria()[sonido]
      motor.current.tocar(onda, volumen)
    })
    pedal.current = new Pedal(
      () => {
        if (!pianoRef.current) tocarBombo()
      },
      () => {
        if (!pianoRef.current) return
        const pendientes = sostenidas.current
        sostenidas.current = []
        for (const voz of pendientes) voz.apagar(300)
      },
    )
    tecladoPC.current = new TecladoPC(
      (s) => {
        if (!pianoRef.current) return
        const anterior = canalTecla.current.get(s)
        if (anterior) soltar(anterior, 250) // la misma nota desde otra letra (otra octava)
        const voz = motor.current.tocar(ondaPiano(s), VOLUMEN_PIANO)
        encendido.current.set(s, ahora())
        if (voz) canalTecla.current.set(s, voz)
        else canalTecla.current.delete(s)
      },
      (s) => {
        const voz = canalTecla.current.get(s)
        if (!voz) return
        canalTecla.current.delete(s)
        soltar(voz, 250)
      },
    )
  }

  const actualizarPedal = useCallback(() => {
    const p = pedal.current
    setPedalInfo({
      descripcion: p.descripcion(),
      aprendiendo: p.aprendiendo,
      sinConfig: !p.config || p.aprendiendo,
      aviso: p.aviso,
    })
  }, [])

  useEffect(() => {
    pedal.current.alCambiarEstado = actualizarPedal
    if (pedal.current.config?.tipo === 'midi') void pedal.current.abrirMidi()
    actualizarPedal()
    const cancelar = prepararPiano(PRIMERA_NOTA, ULTIMA_NOTA)
    sonidosBateria()
    const m = motor.current,
      p = pedal.current
    return () => {
      cancelar()
      p.cerrar()
      m.cerrar()
    }
  }, [actualizarPedal])

  useEffect(() => {
    motor.current.silenciado = audio.silenciado
    if (audio.silenciado) motor.current.callar()
  }, [audio.silenciado])

  // Al cambiar de instrumento: los dedos que tocaban sueltan su nota
  useEffect(() => {
    for (const voz of canalDedo.current.values())
      if (pedal.current.pisado) sostenidas.current.push(voz)
      else voz.apagar(250)
    canalDedo.current.clear()
    dedoEn.current.clear()
  }, [instrumento])

  // Teclado de la PC: piano, octava, Tab, F2, Esc y el pedal si es una tecla
  useEffect(() => {
    const abajo = (e: KeyboardEvent) => {
      if (esCampoDeTexto(e.target)) return
      motor.current.despertar()
      if (pedal.current.teclaAbajo(e)) return e.preventDefault()
      if (e.code === 'F2') {
        e.preventDefault()
        if (!e.repeat) pedal.current.aprender()
        return
      }
      if (e.code === 'Escape') {
        if (pedal.current.aprendiendo) {
          e.preventDefault()
          pedal.current.cancelar()
        }
        return
      }
      if (e.code === 'Tab') {
        e.preventDefault()
        if (!e.repeat) setInstrumento((i) => (i === 'piano' ? 'bateria' : 'piano'))
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const tecla = e.key.length === 1 ? e.key.toUpperCase() : ''
      if (tecla === 'Z' || e.code === 'ArrowLeft' || tecla === 'X' || e.code === 'ArrowRight') {
        e.preventDefault()
        if (!e.repeat) tecladoPC.current.moverOctava(tecla === 'Z' || e.code === 'ArrowLeft' ? -1 : 1)
        return
      }
      const letra = letraPiano(e.key)
      if (letra) {
        e.preventDefault()
        if (!e.repeat) tecladoPC.current.bajar(e.code, letra)
      }
    }
    const arriba = (e: KeyboardEvent) => {
      if (pedal.current.teclaArriba(e)) return e.preventDefault()
      tecladoPC.current.subir(e.code)
    }
    const sinFoco = () => {
      tecladoPC.current.soltarTodo()
      pedal.current.perderFoco()
    }
    const visibilidad = () => document.hidden && sinFoco()
    const despertar = () => motor.current.despertar()
    addEventListener('keydown', abajo)
    addEventListener('keyup', arriba)
    addEventListener('blur', sinFoco)
    addEventListener('pointerdown', despertar)
    document.addEventListener('visibilitychange', visibilidad)
    return () => {
      removeEventListener('keydown', abajo)
      removeEventListener('keyup', arriba)
      removeEventListener('blur', sinFoco)
      removeEventListener('pointerdown', despertar)
      document.removeEventListener('visibilitychange', visibilidad)
      tecladoPC.current.soltarTodo()
    }
  }, [])

  // Bucle de dibujo
  const controles = useRef(new ControlesMano()),
    pellizco = useRef(new Pellizco()),
    ultimaMano = useRef(-1),
    ultimaPostura = useRef(-1)
  useEffect(() => {
    let id = 0
    const bucle = (ms: number) => {
      id = requestAnimationFrame(bucle)
      pedal.current.sondear() // controles de juego
      const canvas = canvasRef.current,
        video = camara.videoRef.current
      if (!canvas || !video) return
      const { ctx, ancho, alto, escala: s } = prepararCanvas(canvas)
      dibujarVideo(ctx, video, ancho, alto)
      const ahora = ms / 1000,
        tam = (n: number) => Math.max(11, n * s),
        enPiano = pianoRef.current
      let cursor: Punto | null = null,
        toma = false

      if (enPiano) {
        const teclado = crearTeclado(ancho, alto),
          manos = detector.manosRef.current,
          nueva = ultimaMano.current !== detector.resultadoIdRef.current,
          puntas: Punto[] = []
        ultimaMano.current = detector.resultadoIdRef.current
        for (const mano of manos) {
          const pts = aPixeles(mano.puntos, ancho, alto)
          for (const punta of PUNTAS) {
            const p = pts[punta],
              idDedo = `${mano.clave}-${punta}`
            puntas.push(p)
            if (!nueva) continue
            const objetivo = teclado.teclaEn(p),
              antes = dedoEn.current.get(idDedo) ?? null
            if (objetivo !== antes && canalDedo.current.has(idDedo)) {
              const voz = canalDedo.current.get(idDedo)! // el dedo dejo su tecla
              canalDedo.current.delete(idDedo)
              if (pedal.current.pisado) sostenidas.current.push(voz)
              else voz.apagar(250)
            }
            if (
              objetivo !== null &&
              objetivo !== antes &&
              ahora - (ultimo.current.get(objetivo) ?? 0) > ESPERA_REPETIR
            ) {
              ultimo.current.set(objetivo, ahora)
              encendido.current.set(objetivo, ahora)
              const voz = motor.current.tocar(ondaPiano(objetivo), VOLUMEN_PIANO, p.x / ancho)
              if (voz) canalDedo.current.set(idDedo, voz)
            }
            dedoEn.current.set(idDedo, objetivo)
          }
        }
        if (nueva) {
          const vistos = new Set(manos.flatMap((m) => PUNTAS.map((punta) => `${m.clave}-${punta}`)))
          for (const idDedo of [...dedoEn.current.keys()])
            if (!vistos.has(idDedo)) {
              dedoEn.current.delete(idDedo)
              const voz = canalDedo.current.get(idDedo)
              if (voz) {
                canalDedo.current.delete(idDedo)
                if (pedal.current.pisado) sostenidas.current.push(voz)
                else voz.apagar(250)
              }
            }
        }

        const tocando = tecladoPC.current.semitonos()
        for (const objetivo of dedoEn.current.values()) if (objetivo !== null) tocando.add(objetivo)
        const letraDe = tecladoPC.current.letrasEnPantalla()
        for (const { c, s: nota, nombre } of teclado.blancas) {
          const brillo = Math.max(0, 1 - (ahora - (encendido.current.get(nota) ?? -9)) / 0.4),
            base = tocando.has(nota) ? [255, 230, 180] : [255, 255, 255],
            [r, g, b] = base.map((v, i) => Math.round(v * (1 - brillo) + [255, 200, 80][i] * brillo))
          ctx.fillStyle = `rgba(${r},${g},${b},.75)`
          ctx.fillRect(c[0], c[1], c[2] - c[0], c[3] - c[1])
          ctx.strokeStyle = '#3c3c3c'
          ctx.lineWidth = Math.max(1, 2 * s)
          ctx.strokeRect(c[0], c[1], c[2] - c[0], c[3] - c[1])
          texto(ctx, nombre, (c[0] + c[2]) / 2, c[3] - 22 * s, tam(17), { centro: true, color: '#282828' })
          const letra = letraDe.get(nota)
          if (letra)
            texto(ctx, letra, (c[0] + c[2]) / 2, c[3] - 60 * s, tam(26), {
              centro: true,
              peso: 800,
              color: '#145ac8',
            })
        }
        for (const { c, s: nota } of teclado.negras) {
          const activo = tocando.has(nota) || ahora - (encendido.current.get(nota) ?? -9) < 0.3
          ctx.fillStyle = activo ? '#e6a05a' : '#191919'
          ctx.fillRect(c[0], c[1], c[2] - c[0], c[3] - c[1])
          const letra = letraDe.get(nota)
          if (letra)
            texto(ctx, letra, (c[0] + c[2]) / 2, c[3] - 22 * s, tam(22), {
              centro: true,
              peso: 800,
              color: '#96dcff',
            })
        }
        // Zona del piano que tocan las letras ahora (barra de color encima de esas teclas)
        const zona = teclado.blancas.filter((k) => letraDe.has(k.s))
        if (zona.length) {
          const y = teclado.blancas[0].c[1],
            x0 = zona[0].c[0],
            x1 = zona[zona.length - 1].c[2]
          ctx.fillStyle = '#ffc800'
          ctx.fillRect(x0, y - 12 * s, x1 - x0, 10 * s)
          texto(
            ctx,
            `Octava ${tecladoPC.current.octava + 1} de 3   ·   Z / X  (o ← →) para mover`,
            (x0 + x1) / 2,
            y - 32 * s,
            tam(19),
            { centro: true, peso: 800, color: '#ffe678' },
          )
        }
        for (const mano of manos) dibujarEsqueleto(ctx, aPixeles(mano.puntos, ancho, alto), s)
        for (const p of puntas) {
          ctx.beginPath()
          ctx.arc(p.x, p.y, 9 * s, 0, Math.PI * 2)
          ctx.fillStyle = '#ffdc00'
          ctx.fill()
        }
        const primera = manos[0],
          pts = primera ? aPixeles(primera.puntos, ancho, alto) : null
        cursor = pts?.[8] ?? null
        toma = primera && pts ? pellizco.current.actualizar(primera.clave, pts).evento === 'toma' : false
      } else {
        if (ultimaPostura.current !== vision.resultadoIdRef.current) {
          ultimaPostura.current = vision.resultadoIdRef.current
          const postura = vision.resultadoRef.current.postura
          bateria.current.procesar(
            postura ? postura.map((p) => ({ ...p, x: p.x * ancho, y: p.y * alto })) : null,
            ahora,
            ancho,
            alto,
          )
        }
        bateria.current.dibujar(ctx, ahora, ancho, alto, s)
        const manos = bateria.current.vista?.manos ?? []
        cursor = (manos.find((m) => m.nombre === 'der') ?? manos[0])?.p ?? null
      }

      // Indicador: sostenido (piano) o luz del bombo (bateria)
      const indicador = indicadorRef.current
      if (indicador) {
        const luz = enPiano ? 0 : bateria.current.luz('bombo', ahora)
        indicador.classList.toggle('encendido', enPiano ? pedal.current.pisado : luz > 0)
        indicador.style.setProperty('--luz', String(luz))
      }

      const control = controles.current.actualizar(canvas, cursor, ahora, toma, 0.8, 35 * s)
      if (cursor && control.progreso > 0) {
        ctx.beginPath()
        ctx.arc(cursor.x, cursor.y, 22 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * control.progreso)
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 4 * s
        ctx.stroke()
      }
    }
    id = requestAnimationFrame(bucle)
    const c = controles.current
    return () => {
      cancelAnimationFrame(id)
      c.limpiar()
    }
  }, [
    camara.videoRef,
    detector.manosRef,
    detector.resultadoIdRef,
    vision.resultadoRef,
    vision.resultadoIdRef,
  ])

  const activo = piano ? detector : vision
  return (
    <main className="pagina-modo">
      <div className="marco-modo">
        <div className="escena" style={{ '--color': COLOR } as React.CSSProperties}>
          <video ref={camara.videoRef} playsInline muted />
          <canvas ref={canvasRef} />
          <BarraModo
            titulo="Instrumentos con teclas y pedal"
            color={COLOR}
            camaras={camara.camaras}
            camaraId={camara.camaraId}
            cambiarCamara={camara.cambiarCamara}
            mostrarAyuda={tutorial.mostrar}
          />
          <div className="selector-instrumento" style={{ '--color': COLOR } as React.CSSProperties}>
            <button
              className={!piano ? 'activo' : ''}
              data-control-mano="bateria"
              onClick={() => setInstrumento('bateria')}
            >
              Batería
            </button>
            <button
              className={piano ? 'activo' : ''}
              data-control-mano="piano"
              onClick={() => setInstrumento('piano')}
            >
              Piano
            </button>
          </div>
          <div className={`instr-pedal${pedalInfo.sinConfig ? ' sin-config' : ''}`}>
            <strong>{pedalInfo.descripcion}</strong>
            <button
              onClick={(e) => {
                pedal.current.aprender()
                e.currentTarget.blur() // para que Espacio o Enter (si son el pedal) no lo vuelvan a pulsar
              }}
            >
              {pedalInfo.aprendiendo ? 'Cancelar' : 'Aprender pedal (F2)'}
            </button>
            {pedalInfo.aviso && <small>{pedalInfo.aviso}</small>}
          </div>
          <div ref={indicadorRef} className={`instr-indicador${piano ? ' piano' : ''}`}>
            {piano ? (
              <>
                <span className="si">Sostenido: PISADO</span>
                <span className="no">Sostenido: suelto</span>
              </>
            ) : (
              'BOMBO'
            )}
          </div>
          {pedalInfo.aprendiendo && (
            <div className="instr-aprendiendo">
              <strong>Pisa tu pedal una vez...</strong>
              <span>(F2 o Esc para cancelar)</span>
            </div>
          )}
          <div className={`panel-inferior${piano ? ' instr-ayuda-piano' : ''}`}>
            <span>
              {piano
                ? 'Teclado: Do=A, Do#=W, Re=S, Re#=E, Mi=D, Fa=F... hasta Ñ · también con los dedos · pedal: sostener'
                : 'Mano der. → muslo izq. = hi-hat · cualquier mano → muslo der. = redoblante · pie der. o pedal = bombo · pie izq. = pedal hi-hat'}
            </span>
            <strong>F2: aprender pedal · Tab: instrumento</strong>
          </div>
          <EstadoEscena
            camara={camara.estado}
            modelo={activo.estado}
            progreso={activo.progreso}
            mensaje={activo.mensaje}
            detalle={camara.detalle}
            color={COLOR}
            reintentar={camara.iniciar}
          />
        </div>
      </div>
      <TutorialModo
        ruta="instrumentos-pedal"
        titulo="Instrumentos con teclas y pedal"
        icono="instrumentos"
        color={COLOR}
        descripcion="Batería con tu cuerpo y piano de 3 octavas con el teclado, más un pedal USB."
        pasos={[
          {
            titulo: 'Pedal',
            texto: 'Pulsa F2 y pisa tu pedal una vez: sirve si funciona como tecla, control de juego o MIDI.',
          },
          {
            titulo: 'Batería',
            texto:
              'Siéntate y que la cámara vea de los hombros a las rodillas. Golpea tus muslos, levanta y baja los pies y toca los círculos de arriba.',
          },
          {
            titulo: 'Piano',
            texto:
              'Toca con el teclado: A = Do, W = Do#, S = Re... hasta Ñ. Z / X cambian de octava y el pedal sostiene las notas. Tab cambia de instrumento.',
          },
        ]}
        forzar={tutorial.version}
      />
    </main>
  )
}
