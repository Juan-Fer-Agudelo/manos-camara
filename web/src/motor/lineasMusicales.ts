import type { Punto } from '../tipos'

export function distanciaLinea(p: Punto, pts: Punto[]) {
  let menor = Infinity
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      dx = b.x - a.x,
      dy = b.y - a.y,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy + 1e-9))),
      x = a.x + dx * t,
      y = a.y + dy * t
    menor = Math.min(menor, Math.hypot(p.x - x, p.y - y))
  }
  return menor
}
const orient = (p: Punto, q: Punto, r: Punto) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
export function cruza(p0: Punto, p1: Punto, pts: Punto[]) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1]
    if (orient(a, b, p0) * orient(a, b, p1) < 0 && orient(p0, p1, a) * orient(p0, p1, b) < 0) return true
  }
  return false
}
export function colorNota(nota: number) {
  const h = (0.8 * nota) / 15,
    s = 0.75,
    v = 1,
    i = Math.floor(h * 6),
    f = h * 6 - i,
    p = v * (1 - s),
    q = v * (1 - f * s),
    t = v * (1 - (1 - f) * s)
  const rgb = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][i % 6]
  return `rgb(${rgb.map((x) => Math.round(x * 255)).join(',')})`
}
export const notaPorAltura = (y: number, alto: number) =>
  Math.max(0, Math.min(15, Math.round((1 - y / alto) * 15)))
export function largoTrazo(p: Punto[]) {
  let n = 0
  for (let i = 0; i < p.length - 1; i++) n += Math.hypot(p[i + 1].x - p[i].x, p[i + 1].y - p[i].y)
  return n
}
