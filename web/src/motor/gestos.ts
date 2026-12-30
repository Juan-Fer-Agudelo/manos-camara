import type { Punto } from '../tipos'
import { dedosLevantados, distancia } from './geometria'

export function nombrarGesto(p: Punto[], d = dedosLevantados(p)) {
  const tam = distancia(p[0], p[9]) + 1e-6
  const [pulgar, indice, medio, anular, menique] = d
  if (distancia(p[4], p[8]) / tam < 0.28 && medio && anular && menique) return 'OK'
  if (!d.some(Boolean)) return 'Puño'
  if (d.every(Boolean)) return 'Mano abierta'
  if (pulgar && !d.slice(1).some(Boolean)) {
    if (p[4].y < p[2].y - 0.3 * tam) return 'Pulgar arriba'
    if (p[4].y > p[2].y + 0.3 * tam) return 'Pulgar abajo'
    return 'Pulgar'
  }
  if (indice && medio && !anular && !menique) return 'Victoria'
  if (indice && !medio && !anular && !menique) return p[8].y < p[5].y ? 'Señalando' : 'Señalando abajo'
  if (pulgar && indice && menique && !medio && !anular) return 'Te quiero'
  if (indice && menique && !medio && !anular) return 'Rock'
  if (pulgar && menique && !indice && !medio && !anular) return 'Llámame'
  if (pulgar && indice && !medio && !anular && !menique) return 'Pistola'
  return `${d.filter(Boolean).length} dedos`
}

export function moda(valores: string[]) {
  const cuentas = new Map<string, number>()
  valores.forEach((v) => cuentas.set(v, (cuentas.get(v) ?? 0) + 1))
  return [...cuentas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
