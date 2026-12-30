export function descargarCanvas(canvas: HTMLCanvasElement, prefijo: string) {
  canvas.toBlob((blob) => {
    if (!blob) return
    const fecha = new Date()
      .toISOString()
      .replaceAll(':', '-')
      .replace(/\.\d{3}Z$/, '')
    const enlace = document.createElement('a')
    enlace.href = URL.createObjectURL(blob)
    enlace.download = `${prefijo}-${fecha}.png`
    enlace.click()
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000)
  }, 'image/png')
}
