import type { Modo } from '../tipos'

export const MODOS: Modo[] = [
  { ruta: 'lineas-musicales', titulo: 'Líneas musicales', descripcion: 'Dibuja cuerdas en el aire y tócalas con el índice.', color: '#7c4dff', icono: 'lineas', fase: 2 },
  { ruta: 'puntos-mano', titulo: 'Puntos de la mano', descripcion: 'Descubre los 21 puntos que reconoce la cámara.', color: '#1a73e8', icono: 'puntos', fase: 2 },
  { ruta: 'figuras', titulo: 'Figuras', descripcion: 'Toma, coloca, gira y cambia el tamaño de figuras.', color: '#00a884', icono: 'figuras', fase: 2 },
  { ruta: 'gestos', titulo: 'Gestos', descripcion: 'Reconoce gestos y cuenta los dedos levantados.', color: '#f4511e', icono: 'gestos', fase: 1 },
  { ruta: 'caras-filtros', titulo: 'Caras y filtros', descripcion: 'Lentes, sombreros, bigotes y más sobre tu cara.', color: '#d81b60', icono: 'caras', fase: 3 },
  { ruta: 'fondo-magico', titulo: 'Fondo mágico', descripcion: 'Cambia el fondo o vuélvete invisible.', color: '#00897b', icono: 'fondo', fase: 3 },
  { ruta: 'recortar', titulo: 'Recortar objetos', descripcion: 'Convierte objetos reales en calcomanías.', color: '#6d4c41', icono: 'recortar', fase: 3 },
  { ruta: 'pintar', titulo: 'Pintar en el aire', descripcion: 'Pinta con el índice y guarda tu dibujo.', color: '#e53935', icono: 'pintar', fase: 1 },
  { ruta: 'piano-bateria', titulo: 'Piano y batería', descripcion: 'Toca un piano o seis tambores con los dedos.', color: '#8e24aa', icono: 'piano', fase: 2 },
  { ruta: 'burbujas', titulo: 'Burbujas', descripcion: 'Revienta burbujas durante 45 segundos.', color: '#039be5', icono: 'burbujas', fase: 2 },
  { ruta: 'piedra-papel-tijera', titulo: 'Piedra, papel o tijera', descripcion: 'Juega contra la computadora con tu mano.', color: '#43a047', icono: 'ppt', fase: 2 },
  { ruta: 'efectos', titulo: 'Efectos de cámara', descripcion: 'Transforma la imagen y descarga fotos.', color: '#fb8c00', icono: 'efectos', fase: 3 },
  { ruta: 'instrumentos-pedal', titulo: 'Instrumentos con teclas y pedal', descripcion: 'Piano de tres octavas y batería con el cuerpo.', color: '#5e35b1', icono: 'instrumentos', fase: 3, pantallaGrande: true },
  { ruta: 'hoja-de-vida', titulo: 'Hoja de vida', descripcion: 'Explora un PDF con gestos, tarjetas y lupa.', color: '#1f3992', icono: 'documento', fase: 3, pantallaGrande: true },
  { ruta: 'triki', titulo: 'Triki', descripcion: 'Pellizca una casilla. La PC imposible nunca pierde.', color: '#c2185b', icono: 'triki', fase: 1 },
]

export const modoPorRuta = (ruta?: string) => MODOS.find((modo) => modo.ruta === ruta)
