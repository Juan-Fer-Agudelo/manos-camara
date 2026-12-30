/** Piano de 3 octavas (Do3 a Do6) para "Instrumentos con teclas y pedal" (instrumentos_pedal.py y piano.py). */
import type { Punto } from '../tipos'

// Semitonos contados desde el Do central (0). En pantalla: de Do3 a Do6 (22 teclas blancas).
export const PRIMERA_NOTA = -12,
  BLANCAS_PIANO = 22,
  ULTIMA_NOTA = PRIMERA_NOTA + 36

const NOMBRES_NOTA = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
  SEMITONO_BLANCA = [0, 2, 4, 5, 7, 9, 11],
  NEGRAS_TRAS: Record<number, number> = { 0: 1, 1: 3, 3: 6, 4: 8, 5: 10 } // blanca -> negra que le sigue

/**
 * Teclado de la PC -> semitono dentro de la zona (0 = Do). Patron: Do=A, Do#=W, Re=S, Re#=E...
 * Blancas en la fila A-Ñ, negras arriba en el mismo lugar que en un piano
 * (Q, R e I quedan como el hueco que hay entre Mi-Fa y Si-Do).
 */
export const TECLAS_PIANO: Record<string, number> = {
  A: 0,
  W: 1,
  S: 2,
  E: 3,
  D: 4,
  F: 5,
  T: 6,
  G: 7,
  Y: 8,
  H: 9,
  U: 10,
  J: 11,
  K: 12,
  O: 13,
  L: 14,
  P: 15,
  Ñ: 16,
}

/** Letra del piano de un KeyboardEvent.key ('a', 'A', 'ñ', 'Ñ'...), o null. */
export function letraPiano(key: string) {
  if (key.length !== 1) return null
  const letra = key.toUpperCase()
  return letra in TECLAS_PIANO ? letra : null
}

export type Tecla = { c: [number, number, number, number]; s: number; nombre: string }

/** blancas: cuantas teclas blancas; base: semitono de la primera (0 = Do central). */
export function crearTeclado(ancho: number, alto: number, blancas = BLANCAS_PIANO, base = PRIMERA_NOTA) {
  const listaBlancas: Tecla[] = [],
    listaNegras: Tecla[] = [],
    y0 = alto * 0.6,
    w = ancho / blancas
  for (let i = 0; i < blancas; i++) {
    const octava = Math.floor(i / 7),
      grado = i % 7
    listaBlancas.push({
      c: [i * w, y0, (i + 1) * w, alto],
      s: base + octava * 12 + SEMITONO_BLANCA[grado],
      nombre: NOMBRES_NOTA[grado],
    })
    if (NEGRAS_TRAS[grado] !== undefined && i < blancas - 1) {
      const cx = (i + 1) * w
      listaNegras.push({
        c: [cx - w * 0.3, y0, cx + w * 0.3, y0 + (alto - y0) * 0.6],
        s: base + octava * 12 + NEGRAS_TRAS[grado],
        nombre: '',
      })
    }
  }
  return {
    blancas: listaBlancas,
    negras: listaNegras,
    /** Semitono de la tecla bajo el punto (las negras estan encima), o null. */
    teclaEn(p: Punto) {
      for (const lista of [listaNegras, listaBlancas])
        for (const { c, s } of lista) if (c[0] <= p.x && p.x <= c[2] && c[1] <= p.y && p.y <= c[3]) return s
      return null
    },
  }
}

/**
 * Teclas del piano en el teclado de la PC (acordes, y sabe cuando se sueltan).
 * Cada tecla se recuerda por su codigo fisico (KeyboardEvent.code): al soltarla se apaga
 * la nota que empezo a sonar, aunque mientras tanto se haya cambiado la octava.
 */
export class TecladoPC {
  octava = 1 // 0: la A es Do3 · 1: Do4 (central) · 2: Do5
  private sonando = new Map<string, number>() // codigo -> nota que empezo a sonar

  constructor(
    private alBajar: (semitono: number) => void,
    private alSubir: (semitono: number) => void,
  ) {}

  nota(letra: string) {
    const s = PRIMERA_NOTA + 12 * this.octava + TECLAS_PIANO[letra]
    return s >= PRIMERA_NOTA && s <= ULTIMA_NOTA ? s : null
  }

  moverOctava(cambio: number) {
    this.octava = Math.max(0, Math.min(2, this.octava + cambio))
  }

  /** {nota: letra} de la zona activa, para dibujarlas sobre las teclas. */
  letrasEnPantalla() {
    const mapa = new Map<number, string>()
    for (const letra of Object.keys(TECLAS_PIANO)) {
      const s = this.nota(letra)
      if (s !== null) mapa.set(s, letra)
    }
    return mapa
  }

  /** Una tecla bajo (sin contar la repeticion automatica del teclado). */
  bajar(codigo: string, letra: string) {
    if (this.sonando.has(codigo)) return
    const s = this.nota(letra)
    if (s === null) return
    this.sonando.set(codigo, s)
    this.alBajar(s)
  }

  subir(codigo: string) {
    const s = this.sonando.get(codigo)
    if (s === undefined) return
    this.sonando.delete(codigo)
    this.alSubir(s)
  }

  /** La ventana perdio el foco: ya no llegan los "soltar", asi que se sueltan todas. */
  soltarTodo() {
    for (const codigo of [...this.sonando.keys()]) this.subir(codigo)
  }

  semitonos() {
    return new Set(this.sonando.values())
  }
}
