export type Ficha = 'X' | 'O'
export type Casilla = Ficha | null
export const LINEAS = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
] as const

export function ganador(tablero: Casilla[]) {
  for (const linea of LINEAS) {
    const [a, b, c] = linea
    if (tablero[a] && tablero[a] === tablero[b] && tablero[a] === tablero[c])
      return { resultado: tablero[a] as Ficha | 'empate', linea }
  }
  return { resultado: tablero.every(Boolean) ? ('empate' as const) : null, linea: null }
}

function minimax(tablero: Casilla[], turno: Ficha, yo: Ficha): [number, number | null] {
  const { resultado } = ganador(tablero)
  if (resultado === yo) return [10, null]
  if (resultado === 'empate') return [0, null]
  if (resultado) return [-10, null]
  let mejor: [number, number | null] = turno === yo ? [-99, null] : [99, null]
  const otro: Ficha = turno === 'X' ? 'O' : 'X'
  for (let i = 0; i < 9; i++) {
    if (tablero[i]) continue
    tablero[i] = turno
    let puntaje = minimax(tablero, otro, yo)[0]
    tablero[i] = null
    puntaje -= Math.sign(puntaje)
    if ((turno === yo && puntaje > mejor[0]) || (turno !== yo && puntaje < mejor[0])) mejor = [puntaje, i]
  }
  return mejor
}

export function jugadaPc(tablero: Casilla[], dificil: boolean) {
  const libres = tablero.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0)
  if (dificil) {
    if (libres.length === 9) return [0, 2, 4, 6, 8][Math.floor(Math.random() * 5)]
    return minimax(tablero, 'O', 'O')[1]!
  }
  for (const quien of ['O', 'X'] as Ficha[]) {
    for (const i of libres) {
      tablero[i] = quien
      const gana = ganador(tablero).resultado === quien
      tablero[i] = null
      if (gana && Math.random() < 0.8) return i
    }
  }
  return libres[Math.floor(Math.random() * libres.length)]
}
