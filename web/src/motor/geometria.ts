import type { Punto } from '../tipos'

export const UNIONES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
]

export const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y)

export function dedosLevantados(p: Punto[]) {
  const tam = distancia(p[0], p[9]) + 1e-6
  const otros = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ].map(([punta, articulacion]) => distancia(p[punta], p[0]) > distancia(p[articulacion], p[0]) * 1.08)
  const pulgar = distancia(p[4], p[5]) / tam > 0.55 && distancia(p[4], p[17]) > distancia(p[3], p[17])
  return [pulgar, ...otros]
}

export class Pellizco {
  private estados = new Map<string, boolean>()
  actualizar(clave: string, puntos: Punto[]) {
    const razon = distancia(puntos[4], puntos[8]) / (distancia(puntos[0], puntos[9]) + 1e-6)
    const antes = this.estados.get(clave) ?? false
    const ahora = razon < (antes ? 0.45 : 0.3)
    this.estados.set(clave, ahora)
    const evento: 'toma' | 'suelta' | null = ahora && !antes ? 'toma' : antes && !ahora ? 'suelta' : null
    return { activo: ahora, evento }
  }
  olvidar(clave: string) {
    this.estados.delete(clave)
  }
  limpiar() {
    this.estados.clear()
  }
}

export const dentro = (c: [number, number, number, number], p: Punto) =>
  p.x >= c[0] && p.x <= c[2] && p.y >= c[1] && p.y <= c[3]
