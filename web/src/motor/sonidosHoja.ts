// Sonidos sintetizados del modo Hoja de vida (los mismos de crear_sonidos en hoja_de_vida.py).
import { TASA, normalizar } from './sintesis'

export type SonidoHoja = 'hoja' | 'abrir' | 'cerrar' | 'pop' | 'tic' | 'enlace'
export const VOLUMEN_HOJA: Record<SonidoHoja, number> = {
  hoja: 0.35,
  abrir: 0.45,
  cerrar: 0.4,
  pop: 0.3,
  tic: 0.12,
  enlace: 0.4,
}

let cache: Record<SonidoHoja, Float32Array> | null = null

export function sonidosHoja() {
  if (cache) return cache
  let estado = 7
  const azar = () => {
    // xorshift: ruido repetible (semilla 7, como en Python)
    estado ^= estado << 13
    estado ^= estado >>> 17
    estado ^= estado << 5
    return ((estado >>> 0) / 4294967296) * 2 - 1
  }
  const muestras = (seg: number) => Math.floor(TASA * seg)
  const ruido = (n: number, k: number) => {
    const crudo = Float32Array.from({ length: n }, azar),
      salida = new Float32Array(n)
    let suma = 0
    for (let i = 0; i < n + k; i++) {
      if (i < n) suma += crudo[i]
      if (i - k >= 0) suma -= crudo[i - k]
      const j = i - (k >> 1)
      if (j >= 0 && j < n) salida[j] = suma / k
    }
    return normalizar(salida)
  }
  const campana = (f: number, t: number, caida: number) =>
    Math.sin(2 * Math.PI * f * t) * Math.exp(-t * caida) * Math.min(t / 0.004, 1)
  const nota = (f: number, t: number, desde: number, caida = 5) =>
    t >= desde ? campana(f, t - desde, caida) : 0
  const crear = (seg: number, fn: (t: number, i: number) => number) => {
    const salida = new Float32Array(muestras(seg))
    for (let i = 0; i < salida.length; i++) salida[i] = fn(i / TASA, i)
    return normalizar(salida)
  }

  const ruidoHoja = ruido(muestras(0.35), 7)
  const hoja = crear(0.35, (t, i) => ruidoHoja[i] * Math.sin((Math.PI * t) / 0.35) ** 2 * (1 - t / 0.5))
  const ruidoSoplo = ruido(muestras(1), 25)
  const soplo = (t: number, i: number) => ruidoSoplo[i] * Math.exp(-(((t - 0.16) / 0.08) ** 2))
  cache = {
    hoja,
    abrir: crear(1, (t, i) => 0.7 * soplo(t, i) + 0.5 * nota(784, t, 0.12) + 0.45 * nota(1175, t, 0.22)),
    cerrar: crear(1, (t, i) => 0.7 * soplo(t, i) + 0.5 * nota(1175, t, 0.05) + 0.45 * nota(784, t, 0.15)),
    enlace: crear(1, (t) => nota(659, t, 0) + nota(880, t, 0.08) + nota(1319, t, 0.16)),
    pop: crear(0.3, (t) => campana(880, t, 14) + 0.5 * campana(1760, t, 20)),
    tic: crear(0.05, (t) => campana(2200, t, 90)),
  }
  return cache
}
