// Efectos de cámara con WebGL 2 (equivalente a efectos.py, que usa OpenCV).
// Cada efecto es una cadena de pasadas de shaders sobre la imagen de la cámara en espejo.
// La ecualización (térmica) y la detección de movimiento usan una copia pequeña en la CPU.

export const EFECTOS = [
  'Normal',
  'Caricatura',
  'Lápiz',
  'Térmica',
  'Neón',
  'Espejo',
  'Espejo x4',
  'Fantasma',
  'Movimiento',
  'Pixel',
  'Retro',
] as const

export type CajaMovimiento = { x: number; y: number; w: number; h: number } // normalizada 0..1

const VERTICES = `#version 300 es
out vec2 v;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

const CABECERA = `#version 300 es
precision highp float;
in vec2 v;
out vec4 color;
uniform sampler2D t0;
uniform sampler2D t1;
uniform sampler2D t2;
uniform vec2 px;      // tamaño de un píxel de t0
uniform vec2 paso;    // dirección del desenfoque
uniform float sigma;
uniform float radio;
uniform float tiempo;
uniform float semilla;
float gris(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`

const SOMBREADORES = {
  // Cámara en espejo (como cv2.flip(cuadro, 1))
  copiarVideo: `void main() { color = vec4(texture(t0, vec2(1.0 - v.x, v.y)).rgb, 1.0); }`,
  copiar: `void main() { color = texture(t0, v); }`,
  gris: `void main() { color = vec4(vec3(gris(texture(t0, v).rgb)), 1.0); }`,
  // Desenfoque gaussiano separable (una dirección por pasada)
  desenfoque: `void main() {
    vec4 suma = vec4(0.0); float total = 0.0;
    for (int i = -32; i <= 32; i++) {
      float k = float(i);
      if (abs(k) > radio) continue;
      float w = exp(-k * k / (2.0 * sigma * sigma));
      suma += texture(t0, v + paso * px * k) * w; total += w;
    }
    color = suma / total;
  }`,
  // Filtro bilateral 9x9 (suaviza sin borrar bordes)
  bilateral: `void main() {
    vec3 centro = texture(t0, v).rgb; vec3 suma = vec3(0.0); float total = 0.0;
    for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
      vec3 c = texture(t0, v + vec2(float(x), float(y)) * px).rgb;
      vec3 d = abs(c - centro) * 255.0;
      float dc = d.r + d.g + d.b;
      float w = exp(-dc * dc / (2.0 * 60.0 * 60.0)) * exp(-float(x * x + y * y) / (2.0 * 60.0 * 60.0));
      suma += c * w; total += w;
    }
    color = vec4(suma / total, 1.0);
  }`,
  // Promedio de gris en una ventana cuadrada de lado 2*radio+1
  mediaGris: `void main() {
    float suma = 0.0; float n = 0.0;
    for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
      if (abs(float(x)) > radio || abs(float(y)) > radio) continue;
      suma += gris(texture(t0, v + vec2(float(x), float(y)) * px).rgb); n += 1.0;
    }
    color = vec4(vec3(suma / n), 1.0);
  }`,
  caricatura: `void main() {
    vec3 c = floor(texture(t0, v).rgb * 255.0 / 40.0) * 40.0 + 20.0;
    float borde = texture(t1, v).r > texture(t2, v).r - 5.0 / 255.0 ? 1.0 : 0.0;
    color = vec4(clamp(c / 255.0, 0.0, 1.0) * borde, 1.0);
  }`,
  lapiz: `void main() {
    float g = texture(t0, v).r; float b = texture(t1, v).r;
    float d = b < 0.5 / 255.0 ? 0.0 : min(1.0, 256.0 * g / (255.0 * b));
    color = vec4(vec3(d), 1.0);
  }`,
  ecualizar: `void main() {
    float g = gris(texture(t0, v).rgb);
    color = vec4(vec3(texture(t1, vec2((floor(g * 255.0 + 0.5) + 0.5) / 256.0, 0.5)).r), 1.0);
  }`,
  termica: `
  const vec3 P[11] = vec3[](vec3(0, 0, 4), vec3(22, 11, 57), vec3(66, 10, 104), vec3(106, 23, 110),
    vec3(147, 38, 103), vec3(188, 55, 84), vec3(221, 81, 58), vec3(243, 120, 25), vec3(252, 165, 10),
    vec3(246, 215, 70), vec3(252, 255, 164));
  void main() {
    float t = clamp(texture(t0, v).r, 0.0, 1.0) * 10.0;
    int i = int(min(floor(t), 9.0));
    color = vec4(mix(P[i], P[i + 1], t - float(i)) / 255.0, 1.0);
  }`,
  grisSuave: `void main() {
    float k[5] = float[](1.0, 4.0, 6.0, 4.0, 1.0); float suma = 0.0;
    for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++)
      suma += k[x] * k[y] * gris(texture(t0, v + vec2(float(x - 2), float(y - 2)) * px).rgb);
    color = vec4(vec3(suma / 256.0), 1.0);
  }`,
  // Bordes (Sobel con umbral, engrosados 3x3) pintados con un arco iris que se mueve
  neon: `
  float g(vec2 p) { return texture(t0, p).r * 255.0; }
  float sobel(vec2 p) {
    float a = g(p + vec2(-1, 1) * px), b = g(p + vec2(0, 1) * px), c = g(p + vec2(1, 1) * px);
    float d = g(p + vec2(-1, 0) * px), f = g(p + vec2(1, 0) * px);
    float h = g(p + vec2(-1, -1) * px), i = g(p + vec2(0, -1) * px), j = g(p + vec2(1, -1) * px);
    return abs(c + 2.0 * f + j - a - 2.0 * d - h) + abs(a + 2.0 * b + c - h - 2.0 * i - j);
  }
  vec3 hsv(float h) { vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0, 1.0) / 3.0) * 6.0 - 3.0) - 1.0, 0.0, 1.0); return k; }
  void main() {
    float m = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) m = max(m, sobel(v + vec2(float(x), float(y)) * px));
    float borde = m > 70.0 ? 1.0 : 0.0;
    color = vec4(hsv(fract(v.x + tiempo * 40.0 / 180.0)) * borde, 1.0);
  }`,
  sumarBrillo: `void main() { color = vec4(min(texture(t0, v).rgb + 2.0 * texture(t1, v).rgb, 1.0), 1.0); }`,
  espejo: `void main() { color = texture(t0, vec2(v.x > 0.5 ? 1.0 - v.x : v.x, v.y)); }`,
  espejo4: `void main() {
    float x = v.x < 0.5 ? v.x * 2.0 : 2.0 - v.x * 2.0;
    float y = v.y > 0.5 ? v.y * 2.0 - 1.0 : 1.0 - v.y * 2.0;
    color = texture(t0, vec2(x, y));
  }`,
  // Acumulado con estela: acumulado = 0.88 * acumulado + 0.12 * cuadro
  fantasma: `void main() { color = vec4(mix(texture(t1, v).rgb, texture(t0, v).rgb, semilla), 1.0); }`,
  movimiento: `void main() {
    vec3 c = texture(t0, v).rgb; float m = texture(t1, vec2(v.x, 1.0 - v.y)).r;
    color = vec4(mix(c, 0.45 * vec3(1.0, 0.0, 0.0) + 0.55 * c, m), 1.0);
  }`,
  // Promedio de bloques de 16x16 (4x4 muestras)
  bloques: `void main() {
    vec3 suma = vec3(0.0);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++)
      suma += texture(t0, v + (vec2(float(x), float(y)) - 1.5) * px * 4.0).rgb;
    color = vec4(suma / 16.0, 1.0);
  }`,
  pixel: `void main() {
    vec2 n = vec2(textureSize(t0, 0));
    vec3 c = texture(t0, (floor(v * n) + 0.5) / n).rgb;
    color = vec4((floor(c * 255.0 / 51.0) * 51.0 + 25.0) / 255.0, 1.0);
  }`,
  retro: `
  float azar(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 c = texture(t0, v).rgb;
    vec3 sepia = min(vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)),
      dot(c, vec3(0.272, 0.534, 0.131))), 1.0);
    vec2 d = (v - 0.5) / 0.5;
    float vineta = clamp(1.25 - 0.55 * length(d), 0.0, 1.0);
    vec2 p = floor(v / px) + semilla * 17.0;
    float grano = (azar(p) + azar(p + 3.1) + azar(p + 7.7) + azar(p + 11.3) - 2.0) * 1.732 * 12.0 / 255.0;
    color = vec4(clamp(sepia * vineta + grano, 0.0, 1.0), 1.0);
  }`,
}
type NombreSombreador = keyof typeof SOMBREADORES
type Programa = { programa: WebGLProgram; ubicaciones: Map<string, WebGLUniformLocation | null> }
type Lienzo = { textura: WebGLTexture; fbo: WebGLFramebuffer; ancho: number; alto: number }
type Uniformes = Partial<Record<'paso' | 'sigma' | 'radio' | 'tiempo' | 'semilla', number | [number, number]>>

const ANALISIS_ANCHO = 160,
  ANALISIS_ALTO = 90

export class MotorEfectos {
  private gl: WebGL2RenderingContext
  private programas = new Map<NombreSombreador, Programa>()
  private vertice: WebGLShader
  private video: WebGLTexture
  private lut: WebGLTexture
  private mascara: WebGLTexture
  private lienzos = new Map<string, Lienzo>()
  private flotante: boolean
  private tam = ''
  private fantasmaActual = 0
  private fantasmaListo = false
  private cuadros = 0
  // Análisis en la CPU (copia pequeña de la cámara)
  private analisis = document.createElement('canvas')
  private ctxAnalisis: CanvasRenderingContext2D
  private grisPrevio: Float32Array | null = null

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      preserveDrawingBuffer: true, // para poder descargar la foto
    })
    if (!gl) throw new Error('WebGL 2 no está disponible en este navegador')
    this.gl = gl
    this.flotante = Boolean(gl.getExtension('EXT_color_buffer_float'))
    this.vertice = this.compilar(gl.VERTEX_SHADER, VERTICES)
    gl.bindVertexArray(gl.createVertexArray())
    this.video = this.crearTextura()
    this.lut = this.crearTextura()
    this.mascara = this.crearTextura()
    this.analisis.width = ANALISIS_ANCHO
    this.analisis.height = ANALISIS_ALTO
    this.ctxAnalisis = this.analisis.getContext('2d', { willReadFrequently: true })!
  }

  private compilar(tipo: number, fuente: string) {
    const gl = this.gl,
      s = gl.createShader(tipo)!
    gl.shaderSource(s, fuente)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    return s
  }

  private programa(nombre: NombreSombreador) {
    let p = this.programas.get(nombre)
    if (p) return p
    const gl = this.gl,
      programa = gl.createProgram()!
    gl.attachShader(programa, this.vertice)
    gl.attachShader(programa, this.compilar(gl.FRAGMENT_SHADER, CABECERA + SOMBREADORES[nombre]))
    gl.linkProgram(programa)
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(programa) ?? 'programa')
    p = { programa, ubicaciones: new Map() }
    this.programas.set(nombre, p)
    return p
  }

  private crearTextura() {
    const gl = this.gl,
      t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }

  private lienzo(nombre: string, ancho: number, alto: number, flotante = false) {
    const existente = this.lienzos.get(nombre)
    if (existente && existente.ancho === ancho && existente.alto === alto) return existente
    const gl = this.gl
    if (existente) {
      gl.deleteTexture(existente.textura)
      gl.deleteFramebuffer(existente.fbo)
    }
    const textura = this.crearTextura()
    if (flotante && this.flotante)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, ancho, alto, 0, gl.RGBA, gl.HALF_FLOAT, null)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ancho, alto, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    const fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textura, 0)
    const l = { textura, fbo, ancho, alto }
    this.lienzos.set(nombre, l)
    return l
  }

  private pasada(
    nombre: NombreSombreador,
    destino: Lienzo | null,
    entradas: WebGLTexture[],
    uniformes: Uniformes = {},
    tamEntrada?: { ancho: number; alto: number },
  ) {
    const gl = this.gl,
      p = this.programa(nombre)
    gl.useProgram(p.programa)
    gl.bindFramebuffer(gl.FRAMEBUFFER, destino?.fbo ?? null)
    gl.viewport(0, 0, destino?.ancho ?? this.canvas.width, destino?.alto ?? this.canvas.height)
    const ubicar = (u: string) => {
      if (!p.ubicaciones.has(u)) p.ubicaciones.set(u, gl.getUniformLocation(p.programa, u))
      return p.ubicaciones.get(u) ?? null
    }
    entradas.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.uniform1i(ubicar(`t${i}`), i)
    })
    if (tamEntrada) gl.uniform2f(ubicar('px'), 1 / tamEntrada.ancho, 1 / tamEntrada.alto)
    for (const [clave, valor] of Object.entries(uniformes)) {
      if (Array.isArray(valor)) gl.uniform2f(ubicar(clave), valor[0], valor[1])
      else gl.uniform1f(ubicar(clave), valor as number)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private desenfocar(origen: Lienzo, temporal: Lienzo, destino: Lienzo, sigma: number, radio: number) {
    this.pasada('desenfoque', temporal, [origen.textura], { paso: [1, 0], sigma, radio }, origen)
    this.pasada('desenfoque', destino, [temporal.textura], { paso: [0, 1], sigma, radio }, temporal)
  }

  /** Copia pequeña de la cámara (en espejo) en gris, para la ecualización y el movimiento. */
  private grisPequeno(video: HTMLVideoElement) {
    const c = this.ctxAnalisis
    c.save()
    c.translate(ANALISIS_ANCHO, 0)
    c.scale(-1, 1)
    c.drawImage(video, 0, 0, ANALISIS_ANCHO, ANALISIS_ALTO)
    c.restore()
    const datos = c.getImageData(0, 0, ANALISIS_ANCHO, ANALISIS_ALTO).data
    const gris = new Float32Array(ANALISIS_ANCHO * ANALISIS_ALTO)
    for (let i = 0; i < gris.length; i++)
      gris[i] = datos[i * 4] * 0.299 + datos[i * 4 + 1] * 0.587 + datos[i * 4 + 2] * 0.114
    return gris
  }

  private subirR8(textura: WebGLTexture, datos: Uint8Array, ancho: number, alto: number) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, textura)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ancho, alto, 0, gl.RED, gl.UNSIGNED_BYTE, datos)
  }

  /** Tabla de ecualización del histograma (cv2.equalizeHist). */
  private actualizarLut(gris: Float32Array) {
    const hist = new Uint32Array(256)
    for (const g of gris) hist[Math.min(255, Math.round(g))]++
    const lut = new Uint8Array(256)
    let acumulado = 0,
      minimo = -1
    const total = gris.length
    for (let i = 0; i < 256; i++) {
      acumulado += hist[i]
      if (minimo < 0 && acumulado > 0) minimo = acumulado
      lut[i] = total === minimo ? i : Math.round((Math.max(acumulado - minimo, 0) / (total - minimo)) * 255)
    }
    this.subirR8(this.lut, lut, 256, 1)
  }

  /** Movimiento: diferencia con el cuadro anterior, máscara y cajas de las zonas grandes. */
  private detectarMovimiento(gris: Float32Array): CajaMovimiento[] {
    const W = ANALISIS_ANCHO,
      H = ANALISIS_ALTO
    // Desenfoque (dos cajas de radio 2, parecido a GaussianBlur 21x21 en 1280x720)
    const borroso = new Float32Array(gris)
    const tmp = new Float32Array(gris.length)
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          let s = 0
          for (let k = -2; k <= 2; k++) s += borroso[y * W + Math.min(W - 1, Math.max(0, x + k))]
          tmp[y * W + x] = s / 5
        }
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          let s = 0
          for (let k = -2; k <= 2; k++) s += tmp[Math.min(H - 1, Math.max(0, y + k)) * W + x]
          borroso[y * W + x] = s / 5
        }
    }
    const previo = this.grisPrevio
    this.grisPrevio = borroso
    const mascara = new Uint8Array(W * H)
    if (!previo) {
      this.subirR8(this.mascara, mascara, W, H)
      return []
    }
    const cambio = new Uint8Array(W * H)
    for (let i = 0; i < cambio.length; i++) cambio[i] = Math.abs(borroso[i] - previo[i]) > 22 ? 1 : 0
    // Dilatar (3x3) para unir las zonas cercanas
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let m = 0
        for (let dy = -1; dy <= 1 && !m; dy++)
          for (let dx = -1; dx <= 1 && !m; dx++) {
            const xx = x + dx,
              yy = y + dy
            if (xx >= 0 && yy >= 0 && xx < W && yy < H && cambio[yy * W + xx]) m = 1
          }
        mascara[y * W + x] = m ? 255 : 0
      }
    this.subirR8(this.mascara, mascara, W, H)
    // Zonas conectadas; las grandes (área > 2500 px en 1280x720) llevan caja
    const minimo = (2500 * W * H) / (1280 * 720)
    const visto = new Uint8Array(W * H),
      pila: number[] = [],
      cajas: CajaMovimiento[] = []
    for (let inicio = 0; inicio < mascara.length; inicio++) {
      if (!mascara[inicio] || visto[inicio]) continue
      let area = 0,
        x0 = W,
        y0 = H,
        x1 = 0,
        y1 = 0
      pila.push(inicio)
      visto[inicio] = 1
      while (pila.length) {
        const i = pila.pop()!,
          x = i % W,
          y = (i / W) | 0
        area++
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
        for (const j of [i - 1, i + 1, i - W, i + W]) {
          if (j < 0 || j >= mascara.length || visto[j] || !mascara[j]) continue
          if ((j === i - 1 && x === 0) || (j === i + 1 && x === W - 1)) continue
          visto[j] = 1
          pila.push(j)
        }
      }
      if (area > minimo) cajas.push({ x: x0 / W, y: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H })
    }
    return cajas
  }

  /** Dibuja un cuadro con el efecto. Devuelve las cajas de movimiento (solo en "Movimiento"). */
  dibujar(video: HTMLVideoElement, efecto: number, tiempo: number, ancho: number, alto: number) {
    const gl = this.gl
    if (this.canvas.width !== ancho || this.canvas.height !== alto) {
      this.canvas.width = ancho
      this.canvas.height = alto
    }
    if (video.readyState < 2 || !video.videoWidth) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, ancho, alto)
      gl.clearColor(0.055, 0.075, 0.125, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      return []
    }
    // Resolución de trabajo: la de la cámara, como mucho 1280 de ancho
    const factor = Math.min(1, 1280 / video.videoWidth)
    const W = Math.max(2, Math.round(video.videoWidth * factor)),
      H = Math.max(2, Math.round(video.videoHeight * factor))
    const w2 = Math.max(1, W >> 1),
      h2 = Math.max(1, H >> 1)
    const firma = `${W}x${H}`
    if (firma !== this.tam) {
      this.tam = firma
      this.fantasmaListo = false
      this.grisPrevio = null
    }
    gl.bindTexture(gl.TEXTURE_2D, this.video)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    const cuadro = this.lienzo('cuadro', W, H)
    this.pasada('copiarVideo', cuadro, [this.video])
    const nombre = EFECTOS[efecto] ?? 'Normal'
    if (nombre !== 'Fantasma') this.fantasmaListo = false
    if (nombre !== 'Movimiento') this.grisPrevio = null
    this.cuadros++
    let cajas: CajaMovimiento[] = []

    switch (nombre) {
      case 'Caricatura': {
        const a = this.lienzo('m1', w2, h2),
          b = this.lienzo('m2', w2, h2),
          c = this.lienzo('m3', w2, h2),
          d = this.lienzo('m4', w2, h2)
        this.pasada('copiar', a, [cuadro.textura]) // imagen a la mitad de tamaño
        this.pasada('mediaGris', c, [a.textura], { radio: 3 }, a) // gris suavizado (≈ medianBlur 7)
        this.pasada('mediaGris', d, [c.textura], { radio: 4 }, c) // media 9x9 (umbral adaptativo)
        this.pasada('bilateral', b, [a.textura], {}, a)
        this.pasada('bilateral', a, [b.textura], {}, b) // a = color suavizado
        this.pasada('caricatura', null, [a.textura, c.textura, d.textura])
        break
      }
      case 'Lápiz': {
        const a = this.lienzo('m1', w2, h2),
          b = this.lienzo('m2', w2, h2),
          c = this.lienzo('m3', w2, h2)
        this.pasada('gris', a, [cuadro.textura])
        this.desenfocar(a, b, c, 3.5, 10)
        this.pasada('lapiz', null, [a.textura, c.textura])
        break
      }
      case 'Térmica': {
        this.actualizarLut(this.grisPequeno(video))
        const a = this.lienzo('g1', W, H),
          b = this.lienzo('g2', W, H)
        this.pasada('ecualizar', a, [cuadro.textura, this.lut])
        this.desenfocar(a, b, a, 1.7, 4)
        this.pasada('termica', null, [a.textura])
        break
      }
      case 'Neón': {
        const a = this.lienzo('g1', W, H),
          b = this.lienzo('g2', W, H),
          m1 = this.lienzo('m1', w2, h2),
          m2 = this.lienzo('m2', w2, h2)
        this.pasada('grisSuave', a, [cuadro.textura], {}, cuadro)
        this.pasada('neon', b, [a.textura], { tiempo }, a)
        this.pasada('copiar', m1, [b.textura])
        this.desenfocar(m1, m2, m1, 3, 9)
        this.pasada('sumarBrillo', null, [b.textura, m1.textura])
        break
      }
      case 'Espejo':
        this.pasada('espejo', null, [cuadro.textura])
        break
      case 'Espejo x4':
        this.pasada('espejo4', null, [cuadro.textura])
        break
      case 'Fantasma': {
        const previo = this.lienzo(`f${this.fantasmaActual}`, W, H, true)
        const nuevo = this.lienzo(`f${1 - this.fantasmaActual}`, W, H, true)
        this.pasada('fantasma', nuevo, [cuadro.textura, previo.textura], {
          semilla: this.fantasmaListo ? 0.12 : 1,
        })
        this.fantasmaListo = true
        this.fantasmaActual = 1 - this.fantasmaActual
        this.pasada('copiar', null, [nuevo.textura])
        break
      }
      case 'Movimiento':
        cajas = this.detectarMovimiento(this.grisPequeno(video))
        this.pasada('movimiento', null, [cuadro.textura, this.mascara])
        break
      case 'Pixel': {
        const mini = this.lienzo('mini', Math.max(1, Math.floor(W / 16)), Math.max(1, Math.floor(H / 16)))
        this.pasada('bloques', mini, [cuadro.textura], {}, cuadro)
        this.pasada('pixel', null, [mini.textura])
        break
      }
      case 'Retro':
        this.pasada('retro', null, [cuadro.textura], { semilla: this.cuadros % 4 }, cuadro)
        break
      default:
        this.pasada('copiar', null, [cuadro.textura])
    }
    return cajas
  }

  liberar() {
    const gl = this.gl
    for (const l of this.lienzos.values()) {
      gl.deleteTexture(l.textura)
      gl.deleteFramebuffer(l.fbo)
    }
    for (const p of this.programas.values()) gl.deleteProgram(p.programa)
    ;[this.video, this.lut, this.mascara].forEach((t) => gl.deleteTexture(t))
    this.lienzos.clear()
    this.programas.clear()
  }
}
