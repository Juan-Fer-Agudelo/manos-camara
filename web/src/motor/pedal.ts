/**
 * Lee un pedal USB, sea del tipo que sea, sin instalar nada (copia de pedal.py).
 *
 * Los pedales USB llegan al navegador de una de estas formas:
 * - como una tecla del teclado (los "foot switch" mas comunes),
 * - como un boton o eje de control de juego (Gamepad API),
 * - como MIDI (pedales de bateria electronica, Web MIDI API).
 * Con aprender() se pisa el pedal una vez y se detecta cual es. Se guarda en localStorage.
 */
import { letraPiano } from './tecladoPiano'

export type ConfigPedal =
  | { tipo: 'tecla'; codigo: string; nombre: string }
  | { tipo: 'boton'; joy: number; boton: number }
  | { tipo: 'eje'; joy: number; eje: number; reposo: number }
  | { tipo: 'midi'; nota: number }

const CLAVE = 'pedal-instrumentos'
// Esc, Tab, F2, flechas y las letras que usa el programa: nunca se toman como pedal
const CODIGOS_DEL_PROGRAMA = new Set(['Escape', 'Tab', 'F2', 'ArrowLeft', 'ArrowRight'])
const LETRAS_DEL_PROGRAMA = new Set([...'QWERTYUIOPASDFGHJKLZXÑ'])
const NOMBRES_TECLA: Record<string, string> = {
  Space: 'Espacio',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  ShiftLeft: 'Shift izq.',
  ShiftRight: 'Shift der.',
  ControlLeft: 'Ctrl izq.',
  ControlRight: 'Ctrl der.',
  AltLeft: 'Alt izq.',
  AltRight: 'Alt der.',
  PageUp: 'RePág',
  PageDown: 'AvPág',
  ArrowUp: 'Flecha arriba',
  ArrowDown: 'Flecha abajo',
}
const NOMBRES_EJE = ['X', 'Y', 'Z', 'R', 'U', 'V']
// Los ejes van de -1 a 1. En pedal.py (0..65535) los umbrales eran 15000 y 8000.
const UMBRAL_EJE = 15000 / 32767.5,
  UMBRAL_EJE_SOLTAR = 8000 / 32767.5

type TeclaEvento = { code: string; key: string; repeat: boolean }

export function esTeclaDelPrograma(e: { code: string; key: string }) {
  if (CODIGOS_DEL_PROGRAMA.has(e.code)) return true
  return e.key.length === 1 && (LETRAS_DEL_PROGRAMA.has(e.key.toUpperCase()) || letraPiano(e.key) !== null)
}

export function nombreTecla(e: { code: string; key: string }) {
  if (NOMBRES_TECLA[e.code]) return NOMBRES_TECLA[e.code]
  if (e.key.length === 1 && e.key !== ' ') return e.key.toUpperCase()
  if (/^F\d+$/.test(e.code)) return e.code
  return e.code || e.key
}

function cargar(): ConfigPedal | null {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE) ?? 'null')
    return c && typeof c.tipo === 'string' ? (c as ConfigPedal) : null
  } catch {
    return null
  }
}

type FotoControles = Map<number, { botones: boolean[]; ejes: number[] }>
function fotoControles(): FotoControles {
  const foto: FotoControles = new Map()
  for (const control of navigator.getGamepads?.() ?? [])
    if (control)
      foto.set(control.index, { botones: control.buttons.map((b) => b.pressed), ejes: [...control.axes] })
  return foto
}

export class Pedal {
  config = cargar()
  pisado = false
  aprendiendo = false
  ultimoPisoton = -10
  /** Aviso para mostrar (por ejemplo, si el navegador no tiene MIDI). */
  aviso = ''
  /** Se llama cuando cambia algo que se muestra (aprendiendo, configuracion o aviso). */
  alCambiarEstado: () => void = () => {}
  private base: FotoControles | null = null
  private midi: MIDIAccess | null = null
  private pidiendoMidi = false

  constructor(
    private alPisar: () => void,
    private alSoltar: () => void,
  ) {}

  descripcion() {
    const c = this.config
    if (this.aprendiendo) return 'Pisa tu pedal ahora...'
    if (!c) return 'Pedal sin configurar: pulsa F2 y pisa el pedal'
    if (c.tipo === 'tecla') return `Pedal: tecla ${c.nombre}`
    if (c.tipo === 'boton') return `Pedal: control de juego ${c.joy + 1}, botón ${c.boton + 1}`
    if (c.tipo === 'eje')
      return `Pedal: control de juego ${c.joy + 1}, eje ${NOMBRES_EJE[c.eje] ?? c.eje + 1}`
    return `Pedal: MIDI, nota ${c.nota}`
  }

  /** F2: empieza a aprender o lo cancela. */
  aprender() {
    this.base = null
    this.aprendiendo = !this.aprendiendo
    if (this.aprendiendo) void this.abrirMidi()
    this.alCambiarEstado()
  }

  cancelar() {
    if (!this.aprendiendo) return
    this.aprendiendo = false
    this.alCambiarEstado()
  }

  /** Devuelve true si la tecla es del pedal (o se acaba de aprender): el programa no debe usarla. */
  teclaAbajo(e: TeclaEvento) {
    if (this.aprendiendo) {
      if (e.repeat || esTeclaDelPrograma(e)) return false
      this.guardar({ tipo: 'tecla', codigo: e.code, nombre: nombreTecla(e) })
      return true
    }
    if (this.config?.tipo !== 'tecla' || e.code !== this.config.codigo) return false
    if (!e.repeat) this.cambiar(true)
    return true
  }

  teclaArriba(e: TeclaEvento) {
    if (this.config?.tipo !== 'tecla' || e.code !== this.config.codigo) return false
    this.cambiar(false)
    return true
  }

  /** La ventana perdio el foco: si el pedal es una tecla, ya no llegara el "soltar". */
  perderFoco() {
    if (this.config?.tipo === 'tecla') this.cambiar(false)
  }

  /** Revisa los controles de juego. Llamarlo en cada cuadro (requestAnimationFrame). */
  sondear() {
    const c = this.config
    if (this.aprendiendo) {
      const foto = fotoControles()
      if (!this.base) {
        this.base = foto // lo que ya estaba pisado no cuenta
        return
      }
      for (const [joy, { botones, ejes }] of foto) {
        const antes = this.base.get(joy)
        if (!antes) continue
        const boton = botones.findIndex((p, i) => p && !antes.botones[i])
        if (boton >= 0) return this.guardar({ tipo: 'boton', joy, boton })
        const eje = ejes.findIndex((v, i) => Math.abs(v - (antes.ejes[i] ?? 0)) > UMBRAL_EJE)
        if (eje >= 0) return this.guardar({ tipo: 'eje', joy, eje, reposo: antes.ejes[eje] ?? 0 })
      }
      return
    }
    if (!c || (c.tipo !== 'boton' && c.tipo !== 'eje')) return
    const control = navigator.getGamepads?.()[c.joy]
    if (!control) return this.cambiar(false)
    if (c.tipo === 'boton') return this.cambiar(Boolean(control.buttons[c.boton]?.pressed))
    const distancia = Math.abs((control.axes[c.eje] ?? c.reposo) - c.reposo)
    this.cambiar(distancia > (this.pisado ? UMBRAL_EJE_SOLTAR : UMBRAL_EJE)) // dos umbrales: no rebota
  }

  cerrar() {
    if (this.midi) for (const entrada of this.midi.inputs.values()) entrada.onmidimessage = null
    this.midi = null
  }

  // ---------- MIDI ----------
  /** Pide acceso MIDI (el navegador puede preguntar). Se llama al aprender o si el pedal guardado es MIDI. */
  async abrirMidi() {
    if (this.midi || this.pidiendoMidi) return
    if (!('requestMIDIAccess' in navigator)) {
      this.aviso = 'Este navegador no tiene MIDI: el pedal puede ser una tecla o un control de juego.'
      this.alCambiarEstado()
      return
    }
    this.pidiendoMidi = true
    try {
      const acceso = await navigator.requestMIDIAccess()
      this.midi = acceso
      const conectar = () => {
        for (const entrada of acceso.inputs.values()) entrada.onmidimessage = (ev) => this.mensajeMidi(ev)
      }
      conectar()
      acceso.onstatechange = conectar
    } catch {
      this.aviso = 'Sin permiso para MIDI: el pedal puede ser una tecla o un control de juego.'
      this.alCambiarEstado()
    } finally {
      this.pidiendoMidi = false
    }
  }

  private mensajeMidi(ev: MIDIMessageEvent) {
    const datos = ev.data
    if (!datos || datos.length < 3) return
    const tipo = datos[0] & 0xf0,
      nota = datos[1],
      velocidad = datos[2],
      encendida = tipo === 0x90 && velocidad > 0,
      apagada = tipo === 0x80 || (tipo === 0x90 && velocidad === 0)
    if (this.aprendiendo) {
      if (encendida) this.guardar({ tipo: 'midi', nota })
      return
    }
    if (this.config?.tipo !== 'midi' || nota !== this.config.nota) return
    if (encendida) {
      this.cambiar(false) // cada golpe MIDI cuenta aunque no llegue el "soltar"
      this.cambiar(true)
    } else if (apagada) this.cambiar(false)
  }

  // ---------- comun ----------
  private guardar(nuevo: ConfigPedal) {
    this.config = nuevo
    try {
      localStorage.setItem(CLAVE, JSON.stringify(nuevo))
    } catch {
      // sin localStorage (modo privado estricto): se usa solo en esta visita
    }
    this.aprendiendo = false
    this.pisado = true // hay que soltarlo antes de que suene
    this.alCambiarEstado()
  }

  private cambiar(pisado: boolean) {
    if (pisado === this.pisado) return
    this.pisado = pisado
    if (pisado) {
      this.ultimoPisoton = performance.now() / 1000
      this.alPisar()
    } else this.alSoltar()
  }
}
