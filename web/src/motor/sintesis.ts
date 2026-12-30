export const TASA = 44100

export function tono(
  frecuencia: number,
  segundos = 1.5,
  armonicos: [number, number][] = [
    [1, 1],
    [2, 0.5],
    [3, 0.25],
    [4, 0.12],
  ],
  caida = 2,
) {
  const salida = new Float32Array(Math.floor(TASA * segundos))
  for (let i = 0; i < salida.length; i++) {
    const t = i / TASA,
      ataque = Math.min(t / 0.005, 1)
    let valor = 0
    for (const [k, a] of armonicos)
      valor += a * Math.sin(2 * Math.PI * frecuencia * k * t) * Math.exp(-t * (caida + 1.5 * k))
    salida[i] = valor * ataque
  }
  return normalizar(salida)
}

export function barrido(inicio: number, fin: number, segundos: number, rapidez: number, caida: number) {
  const salida = new Float32Array(Math.floor(TASA * segundos))
  let fase = 0
  for (let i = 0; i < salida.length; i++) {
    const t = i / TASA,
      f = fin + (inicio - fin) * Math.exp(-t * rapidez)
    fase += (2 * Math.PI * f) / TASA
    salida[i] = Math.sin(fase) * Math.exp(-t * caida)
  }
  return normalizar(salida)
}

export function ruido(segundos: number, caida: number, agudo = false, semilla = 3) {
  const salida = new Float32Array(Math.floor(TASA * segundos))
  let estado = semilla || 1,
    anterior = 0
  for (let i = 0; i < salida.length; i++) {
    estado ^= estado << 13
    estado ^= estado >>> 17
    estado ^= estado << 5
    const r = ((estado >>> 0) / 4294967296) * 2 - 1
    salida[i] = (agudo ? r - anterior : r) * Math.exp(-(i / TASA) * caida)
    anterior = r
  }
  return normalizar(salida)
}

export function mezclar(...ondas: { datos: Float32Array; nivel?: number; desde?: number }[]) {
  const largo = Math.max(...ondas.map((o) => (o.desde ?? 0) + o.datos.length), 0),
    salida = new Float32Array(largo)
  for (const o of ondas) {
    const desde = o.desde ?? 0,
      nivel = o.nivel ?? 1
    for (let i = 0; i < o.datos.length; i++) salida[i + desde] += o.datos[i] * nivel
  }
  return normalizar(salida)
}

export function concatenar(...ondas: Float32Array[]) {
  const salida = new Float32Array(ondas.reduce((n, o) => n + o.length, 0))
  let p = 0
  for (const onda of ondas) {
    salida.set(onda, p)
    p += onda.length
  }
  return salida
}

export function normalizar(datos: Float32Array) {
  let pico = 0
  for (const v of datos) pico = Math.max(pico, Math.abs(v))
  if (!pico) return datos
  const salida = new Float32Array(datos.length)
  for (let i = 0; i < datos.length; i++) salida[i] = datos[i] / pico
  return salida
}
