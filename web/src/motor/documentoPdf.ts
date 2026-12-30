// Lee la hoja de vida en PDF con pdf.js: páginas dibujadas, secciones (barras de título) y enlaces.
// Equivale a la clase Documento de hoja_de_vida.py (que usa PyMuPDF).
// Todas las medidas están en puntos del PDF con el origen arriba a la izquierda.

export type Rect = [number, number, number, number]
export type Seccion = { titulo: string; rect: Rect }
export type Enlace = { rect: Rect; url: string }
export type PaginaPdf = {
  grande: HTMLCanvasElement // página a alta resolución (lupa y tarjetas)
  normal: HTMLCanvasElement // página para verla entera
  reverso: HTMLCanvasElement // papel con el texto apenas transparentándose
  zoom: number // píxeles de "grande" por punto del PDF
  anchoPt: number
  altoPt: number
  secciones: Seccion[]
  enlaces: Enlace[]
}
export type DocumentoPdf = { paginas: PaginaPdf[]; nombre: string; cargo: string }
type Linea = { rect: Rect; texto: string; tam: number }

const FONDO_HV = '#e9ecf1'
const ALTO_GRANDE = 2400 // píxeles de alto de la página a alta resolución
const ALTO_NORMAL = 1100

const capitalizar = (t: string) => (t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : t)
const centroX = (r: Rect) => (r[0] + r[2]) / 2
const centroY = (r: Rect) => (r[1] + r[3]) / 2

/** Barras de título: rectángulos rellenos de un color oscuro, bajitos (8–30 pt) y anchos (> 80 pt). */
function buscarBarras(canvas: HTMLCanvasElement, zoom: number): Rect[] {
  const W = canvas.width,
    H = canvas.height
  const datos = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data
  const minAncho = 80 * zoom,
    minAlto = 8 * zoom,
    maxAlto = 30 * zoom
  const revisadas: [number, number, number, number][] = [] // en píxeles
  const barras: Rect[] = []
  const parecido = (i: number, r: number, g: number, b: number) =>
    Math.abs(datos[i] - r) < 40 && Math.abs(datos[i + 1] - g) < 40 && Math.abs(datos[i + 2] - b) < 40
  for (let y = 0; y < H; y++) {
    let x = 0
    while (x < W) {
      const i = (y * W + x) * 4
      if (datos[i] + datos[i + 1] + datos[i + 2] >= 510) {
        x++
        continue
      }
      const zona = revisadas.find((z) => x >= z[0] && x < z[2] && y >= z[1] && y < z[3])
      if (zona) {
        x = zona[2]
        continue
      }
      const r = datos[i],
        g = datos[i + 1],
        b = datos[i + 2],
        x0 = x
      while (x < W && parecido((y * W + x) * 4, r, g, b)) x++
      if (x - x0 < minAncho) continue
      // Fila larga de un solo color: baja mientras al menos la mitad de la fila siga igual
      // (el texto blanco del título ocupa menos de la mitad)
      let y1 = y
      while (y1 + 1 < H) {
        let iguales = 0,
          total = 0
        for (let xx = x0; xx < x; xx += 2) {
          total++
          if (parecido(((y1 + 1) * W + xx) * 4, r, g, b)) iguales++
        }
        if (iguales < total * 0.5) break
        y1++
      }
      revisadas.push([x0, y, x, y1 + 1])
      const alto = y1 + 1 - y
      if (alto > minAlto && alto < maxAlto) barras.push([x0 / zoom, y / zoom, x / zoom, (y1 + 1) / zoom])
    }
  }
  return barras
}

/** Divide la página en secciones usando las barras de título de cada columna (como leer_secciones). */
function leerSecciones(
  barrasSinOrden: Rect[],
  lineas: Linea[],
  altoPt: number,
  ultimaPorColumna: Map<number, string>,
): Seccion[] {
  const barras = [...barrasSinOrden].sort((a, b) => a[1] - b[1])
  const columnas: [number, number][] = []
  for (const r of [...barras].sort((a, b) => a[0] - b[0] || a[1] - b[1]))
    if (!columnas.some((c) => Math.abs(r[0] - c[0]) < 10)) columnas.push([r[0], r[2]])
  const tituloDe = (barra: Rect) => {
    const linea = lineas.find(
      (l) =>
        barra[0] <= centroX(l.rect) &&
        centroX(l.rect) <= barra[2] &&
        barra[1] <= centroY(l.rect) &&
        centroY(l.rect) <= barra[3],
    )
    return linea ? capitalizar(linea.texto) : 'Sección'
  }
  const secciones: Seccion[] = [],
    encabezado: Rect[] = []
  for (const [cx0, cx1] of columnas) {
    const clave = Math.round(cx0 / 10)
    const propias = barras.filter((b) => Math.abs(b[0] - cx0) < 10)
    const enColumna = lineas.filter((l) => cx0 - 2 <= centroX(l.rect) && centroX(l.rect) <= cx1 + 2)
    const primera = propias.length ? propias[0][1] : altoPt
    const arriba = enColumna.filter((l) => l.rect[3] <= primera + 1).map((l) => l.rect)
    if (arriba.length) {
      const previa = ultimaPorColumna.get(clave)
      if (previa) {
        // sigue la sección de la página anterior
        secciones.push({
          titulo: `${previa} (continuación)`,
          rect: [
            cx0 - 1,
            Math.min(...arriba.map((r) => r[1])) - 5,
            cx1 + 1,
            Math.max(...arriba.map((r) => r[3])) + 5,
          ],
        })
      } else encabezado.push(...arriba)
    }
    propias.forEach((barra, i) => {
      const limite = i + 1 < propias.length ? propias[i + 1][1] : altoPt
      const debajo = enColumna
        .filter((l) => l.rect[1] >= barra[3] - 1 && l.rect[3] <= limite + 1)
        .map((l) => l.rect[3])
      const fondo = Math.min(Math.max(...debajo, barra[3]) + 5, limite - 1)
      const titulo = tituloDe(barra)
      secciones.push({ titulo, rect: [cx0 - 1, barra[1] - 2, cx1 + 1, fondo] })
      ultimaPorColumna.set(clave, titulo)
    })
  }
  if (encabezado.length && columnas.length) {
    const tope = Math.min(...barras.map((b) => b[1])) - 2
    secciones.push({
      titulo: 'Contacto',
      rect: [
        Math.min(...columnas.map((c) => c[0])) - 1,
        Math.min(...encabezado.map((r) => r[1])) - 6,
        Math.max(...columnas.map((c) => c[1])) + 1,
        Math.min(Math.max(...encabezado.map((r) => r[3])) + 6, tope),
      ],
    })
  }
  return secciones
}

export function nombreEnlace(url: string) {
  if (url.startsWith('mailto:')) return `Escribir a ${url.slice(7)}`
  try {
    const u = new URL(url)
    const sitio = u.hostname.replace('www.', ''),
      ruta = u.pathname.replace(/^\/+|\/+$/g, '')
    if (sitio === 'github.com') return ruta ? `Abrir GitHub: ${ruta}` : 'Abrir GitHub'
    if (sitio === 'linkedin.com') return 'Abrir LinkedIn'
    return `Abrir ${sitio}`
  } catch {
    return 'Abrir enlace'
  }
}

/** Solo se abren enlaces web o de correo (nunca javascript: ni otros esquemas). */
export const enlaceSeguro = (url: string) => /^(https?:|mailto:)/i.test(url)

export async function cargarDocumento(url: string): Promise<DocumentoPdf> {
  const [pdfjs, { default: trabajador }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = trabajador
  // Fuentes estándar (Helvetica, Times...) y mapas de caracteres para PDFs que no las incrustan
  const cdn = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}`
  const pdf = await pdfjs.getDocument({
    url,
    standardFontDataUrl: `${cdn}/standard_fonts/`,
    cMapUrl: `${cdn}/cmaps/`,
    cMapPacked: true,
  }).promise
  const paginas: PaginaPdf[] = []
  let nombre = '',
    cargo = ''
  const ultimaPorColumna = new Map<number, string>()
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const pagina = await pdf.getPage(n)
      const base = pagina.getViewport({ scale: 1 })
      const zoom = ALTO_GRANDE / base.height
      const vista = pagina.getViewport({ scale: zoom })
      const grande = document.createElement('canvas')
      grande.width = Math.round(vista.width)
      grande.height = Math.round(vista.height)
      await pagina.render({ canvas: grande, viewport: vista, background: FONDO_HV }).promise

      const normal = document.createElement('canvas')
      normal.height = ALTO_NORMAL
      normal.width = Math.round((ALTO_NORMAL * grande.width) / grande.height)
      const cn = normal.getContext('2d')!
      cn.imageSmoothingQuality = 'high'
      cn.drawImage(grande, 0, 0, normal.width, normal.height)
      const reverso = document.createElement('canvas')
      reverso.width = normal.width
      reverso.height = normal.height
      const cr = reverso.getContext('2d')!
      cr.fillStyle = FONDO_HV
      cr.fillRect(0, 0, reverso.width, reverso.height)
      cr.globalAlpha = 0.15
      cr.drawImage(normal, 0, 0)

      // Líneas de texto (agrupando los trozos que comparten renglón y están cerca)
      const contenido = await pagina.getTextContent()
      const trozos: Linea[] = []
      for (const item of contenido.items) {
        if (!('str' in item) || !item.str.trim()) continue
        const m = pdfjs.Util.transform(base.transform, item.transform)
        const tam = Math.hypot(m[2], m[3]) || item.height
        const x = m[4],
          y = m[5]
        trozos.push({ rect: [x, y - tam * 0.95, x + item.width, y + tam * 0.25], texto: item.str, tam })
      }
      trozos.sort((a, b) => a.rect[3] - b.rect[3] || a.rect[0] - b.rect[0])
      const lineas: Linea[] = []
      for (const t of trozos) {
        const l = lineas.find(
          (l) =>
            Math.abs(l.rect[3] - t.rect[3]) < Math.max(l.tam, t.tam) * 0.3 &&
            t.rect[0] - l.rect[2] < Math.max(l.tam, t.tam) * 1.5 &&
            t.rect[2] > l.rect[0],
        )
        if (l) {
          const separador = t.rect[0] - l.rect[2] > t.tam * 0.15 && !l.texto.endsWith(' ') ? ' ' : ''
          l.texto = l.rect[0] <= t.rect[0] ? l.texto + separador + t.texto : t.texto + separador + l.texto
          l.rect = [
            Math.min(l.rect[0], t.rect[0]),
            Math.min(l.rect[1], t.rect[1]),
            Math.max(l.rect[2], t.rect[2]),
            Math.max(l.rect[3], t.rect[3]),
          ]
          l.tam = Math.max(l.tam, t.tam)
        } else lineas.push({ ...t, rect: [...t.rect] as Rect })
      }
      lineas.forEach((l) => (l.texto = l.texto.trim()))

      const anotaciones = await pagina.getAnnotations()
      const enlaces: Enlace[] = []
      for (const a of anotaciones) {
        if (a.subtype !== 'Link' || typeof a.url !== 'string' || !enlaceSeguro(a.url)) continue
        const [x0, y0, x1, y1] = base.convertToViewportRectangle(a.rect)
        enlaces.push({
          rect: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)],
          url: a.url,
        })
      }

      paginas.push({
        grande,
        normal,
        reverso,
        zoom,
        anchoPt: base.width,
        altoPt: base.height,
        secciones: leerSecciones(buscarBarras(grande, zoom), lineas, base.height, ultimaPorColumna),
        enlaces,
      })
      if (n === 1 && lineas.length) {
        const ordenadas = [...lineas].sort((a, b) => a.rect[1] - b.rect[1])
        const principal = ordenadas.reduce((a, b) => (b.tam > a.tam ? b : a))
        nombre = principal.texto
        cargo = ordenadas.find((l) => l !== principal && l.rect[1] >= principal.rect[3] - 1)?.texto ?? ''
      }
      pagina.cleanup()
    }
  } finally {
    void pdf.destroy()
  }
  if (!paginas.length) throw new Error('El PDF no tiene páginas')
  return { paginas, nombre, cargo }
}
