type Particula = { x: number; y: number; vx: number; vy: number; vida: number; color: string; radio: number }

export class Particulas {
  private items: Particula[] = []
  estallido(x: number, y: number, cantidad: number, velocidad: number, color = '#ffc846') {
    for (let i = 0; i < cantidad; i++) {
      const a = Math.random() * Math.PI * 2,
        v = velocidad * (0.35 + Math.random() * 0.65)
      this.items.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vida: 0.45 + Math.random() * 0.35,
        color,
        radio: 2 + Math.random() * 3,
      })
    }
  }
  dibujar(ctx: CanvasRenderingContext2D, dt: number, escala: number) {
    this.items = this.items.filter((p) => {
      p.vida -= dt
      if (p.vida <= 0) return false
      p.x += p.vx * dt * escala
      p.y += p.vy * dt * escala
      p.vy += 340 * dt
      ctx.globalAlpha = Math.min(1, p.vida * 2)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radio * escala, 0, Math.PI * 2)
      ctx.fill()
      return true
    })
    ctx.globalAlpha = 1
  }
  limpiar() {
    this.items = []
  }
}
