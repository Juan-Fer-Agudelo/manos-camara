import type { Punto } from '../tipos'

export class Permanencia {
  objetivo: string | null = null
  progreso = 0
  private desde = 0
  private hecho = false
  private ancla: Punto | null = null

  actualizar(
    objetivo: string | null,
    punto: Punto | null,
    ahora: number,
    espera: number,
    tolerancia: number,
  ) {
    const movido =
      punto && this.ancla && Math.hypot(punto.x - this.ancla.x, punto.y - this.ancla.y) > tolerancia
    if (objetivo !== this.objetivo || movido) {
      if (objetivo !== this.objetivo) this.hecho = false
      this.objetivo = objetivo
      this.desde = ahora
      this.ancla = punto ? { ...punto } : null
    }
    if (!objetivo || this.hecho) {
      this.progreso = 0
      return false
    }
    this.progreso = Math.min((ahora - this.desde) / espera, 1)
    if (this.progreso >= 1) {
      this.hecho = true
      return true
    }
    return false
  }

  disparar() {
    this.hecho = true
    this.progreso = 1
  }
  reiniciar() {
    this.objetivo = null
    this.progreso = 0
    this.hecho = false
    this.ancla = null
  }
}
