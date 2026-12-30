import type { Punto } from '../tipos'
import { Permanencia } from './Permanencia'

export class ControlesMano {
  private permanencia = new Permanencia()
  private anterior: HTMLElement | null = null

  actualizar(
    canvas: HTMLCanvasElement,
    punto: Punto | null,
    ahora: number,
    pellizco: boolean,
    espera: number,
    tolerancia: number,
    permitirSeleccion = true,
  ) {
    let elemento: HTMLElement | null = null
    if (punto) {
      const caja = canvas.getBoundingClientRect()
      const clienteX = caja.left + (punto.x / canvas.width) * caja.width
      const clienteY = caja.top + (punto.y / canvas.height) * caja.height
      elemento =
        document.elementFromPoint(clienteX, clienteY)?.closest<HTMLElement>('[data-control-mano]') ?? null
      if (elemento?.matches(':disabled, [aria-disabled="true"]')) elemento = null
      if (elemento?.dataset.requiereSeleccion === 'si' && !permitirSeleccion) elemento = null
      if (elemento && !canvas.parentElement?.contains(elemento)) elemento = null
    }
    if (this.anterior && this.anterior !== elemento) this.anterior.style.setProperty('--progreso-mano', '0')
    const objetivo = elemento?.dataset.controlMano ?? null
    const esperaElemento = elemento?.dataset.espera ? Number(elemento.dataset.espera) : espera
    let disparo = this.permanencia.actualizar(objetivo, punto, ahora, esperaElemento, tolerancia)
    if (objetivo && pellizco) {
      this.permanencia.disparar()
      disparo = true
    }
    elemento?.style.setProperty('--progreso-mano', String(this.permanencia.progreso))
    if (disparo && elemento && !elemento.matches(':disabled')) elemento.click()
    this.anterior = elemento
    return { sobreControl: Boolean(elemento), objetivo, progreso: this.permanencia.progreso }
  }

  limpiar() {
    this.anterior?.style.setProperty('--progreso-mano', '0')
    this.anterior = null
    this.permanencia.reiniciar()
  }
}
