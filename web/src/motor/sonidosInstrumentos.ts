/**
 * Sonido de "Instrumentos con teclas y pedal".
 *
 * Usa su propio AudioContext (en vez de useAudio().reproducir) porque el piano necesita
 * apagar cada nota con un fundido al soltar la tecla, o mantenerla con el pedal de sostenido,
 * como Channel.fadeout() de pygame. Respeta el boton de silencio a traves de `silenciado`.
 */
import { barrido, mezclar, ruido, tono } from './sintesis'
import type { SonidoBateria } from './bateriaCuerpo'

export type Voz = { apagar: (ms: number) => void }

export class MotorInstrumentos {
  silenciado = false
  private ac: AudioContext | null = null
  private buffers = new WeakMap<Float32Array, AudioBuffer>()
  private voces = new Set<{ fuente: AudioBufferSourceNode }>()

  /** Crea o reanuda el audio. Llamarlo tambien al tocar una tecla o hacer clic (gesto del usuario). */
  despertar() {
    this.ac ??= new AudioContext({ latencyHint: 'interactive' })
    if (this.ac.state === 'suspended') void this.ac.resume()
    return this.ac
  }

  /**
   * Toca una onda. balance: posicion 0..1 en la pantalla (como set_volume(izq, der) de pygame:
   * izquierda = min(1, 2(1-x)), derecha = min(1, 2x)); sin balance suena igual por los dos lados.
   */
  tocar(datos: Float32Array, volumen: number, balance?: number): Voz | null {
    if (this.silenciado) return null
    const ac = this.despertar()
    let buffer = this.buffers.get(datos)
    if (!buffer) {
      buffer = ac.createBuffer(1, datos.length, 44100)
      buffer.copyToChannel(new Float32Array(datos), 0)
      this.buffers.set(datos, buffer)
    }
    const fuente = ac.createBufferSource(),
      ganancia = ac.createGain()
    fuente.buffer = buffer
    ganancia.gain.value = volumen
    fuente.connect(ganancia)
    if (balance === undefined) ganancia.connect(ac.destination)
    else {
      const x = Math.max(0, Math.min(1, balance)),
        izq = ac.createGain(),
        der = ac.createGain(),
        mezcla = ac.createChannelMerger(2)
      izq.gain.value = Math.min(1, 2 * (1 - x))
      der.gain.value = Math.min(1, 2 * x)
      ganancia.connect(izq).connect(mezcla, 0, 0)
      ganancia.connect(der).connect(mezcla, 0, 1)
      mezcla.connect(ac.destination)
    }
    const voz = { fuente }
    let viva = true
    fuente.onended = () => {
      viva = false
      this.voces.delete(voz)
      ganancia.disconnect()
    }
    this.voces.add(voz)
    fuente.start()
    return {
      apagar: (ms: number) => {
        if (!viva) return
        const t = ac.currentTime
        ganancia.gain.cancelScheduledValues(t)
        ganancia.gain.setValueAtTime(ganancia.gain.value, t)
        ganancia.gain.linearRampToValueAtTime(0, t + ms / 1000)
        try {
          fuente.stop(t + ms / 1000 + 0.01)
        } catch {
          // ya estaba detenida
        }
      },
    }
  }

  /** Corta todo lo que suena (al silenciar o al salir del modo). */
  callar() {
    for (const { fuente } of this.voces)
      try {
        fuente.stop()
      } catch {
        // ya estaba detenida
      }
    this.voces.clear()
  }

  cerrar() {
    this.callar()
    void this.ac?.close()
    this.ac = null
  }
}

// ---------- Ondas (las mismas de piano.py y bateria_cuerpo.py) ----------
const ARMONICOS_PIANO: [number, number][] = [
  [1, 1],
  [2, 0.6],
  [3, 0.3],
  [4, 0.15],
  [5, 0.08],
]
const notas = new Map<number, Float32Array>()

/** Nota de piano (0 = Do central). Se calcula la primera vez que se pide y queda guardada. */
export function ondaPiano(semitono: number) {
  let onda = notas.get(semitono)
  if (!onda) {
    onda = tono(261.63 * 2 ** (semitono / 12), 2.2, ARMONICOS_PIANO, 1.2)
    notas.set(semitono, onda)
  }
  return onda
}

/** Calcula las notas poco a poco, sin trabar la pagina. Devuelve una funcion para cancelar. */
export function prepararPiano(desde: number, hasta: number) {
  let s = desde,
    id = 0
  const paso = () => {
    for (let n = 0; n < 2 && s <= hasta; n++) ondaPiano(s++)
    if (s <= hasta) id = window.setTimeout(paso, 16)
  }
  id = window.setTimeout(paso, 50)
  return () => clearTimeout(id)
}

export const VOLUMEN_PIANO = 0.45

let bateria: Record<SonidoBateria | 'bombo', { onda: Float32Array; volumen: number }> | null = null
/**
 * Sonidos de la bateria. En Python el ruido es gaussiano (desviacion 1) y aqui es uniforme
 * normalizado: la caja usa nivel 1.2 en vez de 0.7 para que el ruido pese lo mismo frente al tono.
 */
export function sonidosBateria() {
  bateria ??= {
    bombo: { onda: barrido(140, 50, 0.5, 25, 7), volumen: 0.8 },
    hhCerrado: { onda: ruido(0.09, 45, true), volumen: 0.5 },
    hhAbierto: { onda: ruido(0.7, 4.5, true, 5), volumen: 0.45 },
    hhPedal: { onda: ruido(0.05, 70, true, 11), volumen: 0.3 },
    caja: {
      onda: mezclar(
        { datos: ruido(0.25, 18, false, 13), nivel: 1.2 },
        { datos: barrido(220, 180, 0.25, 30, 22) },
      ),
      volumen: 0.65,
    },
    pad0: { onda: ruido(1.4, 3, true, 17), volumen: 0.55 },
    pad1: { onda: barrido(260, 180, 0.45, 18, 8), volumen: 0.55 },
    pad2: { onda: barrido(190, 130, 0.5, 18, 7), volumen: 0.55 },
    pad3: { onda: ruido(2.0, 2.2, true, 19), volumen: 0.55 },
  }
  return bateria
}
