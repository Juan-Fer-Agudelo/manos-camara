import { TASA, concatenar, normalizar, tono } from './sintesis'

export function popBurbuja(f: number) {
  const n = Math.floor(TASA * 0.12),
    o = new Float32Array(n)
  let fase = 0
  for (let i = 0; i < n; i++) {
    const t = i / TASA,
      fi = f * (1 + 2 * Math.exp(-t * 60))
    fase += (2 * Math.PI * fi) / TASA
    o[i] = Math.sin(fase) * Math.exp(-t * 30)
  }
  return normalizar(o)
}
export const sonidoDorada = () => concatenar(tono(1046, 0.12, undefined, 8), tono(1568, 0.5, undefined, 6))
export function sonidoBomba() {
  const n = Math.floor(TASA * 0.6),
    o = new Float32Array(n)
  let fase = 0,
    estado = 1
  for (let i = 0; i < n; i++) {
    const t = i / TASA
    estado ^= estado << 13
    estado ^= estado >>> 17
    estado ^= estado << 5
    const r = ((estado >>> 0) / 4294967296) * 2 - 1,
      f = 60 + 80 * Math.exp(-t * 15)
    fase += (2 * Math.PI * f) / TASA
    o[i] = r * Math.exp(-t * 7) + Math.sin(fase) * Math.exp(-t * 5)
  }
  return normalizar(o)
}
export const sonidoFin = () => concatenar(...[784, 659, 523].map((f) => tono(f, 0.18, undefined, 6)))
