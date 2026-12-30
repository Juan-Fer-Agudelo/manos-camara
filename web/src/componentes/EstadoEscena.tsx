import type { EstadoCamara, EstadoModelo } from '../tipos'

type Props = {
  camara: EstadoCamara
  modelo: EstadoModelo
  progreso: number
  mensaje: string
  detalle?: string
  color: string
  reintentar: () => void
}
export function EstadoEscena({ camara, modelo, progreso, mensaje, detalle, color, reintentar }: Props) {
  if (camara === 'lista' && modelo === 'listo') return null
  let titulo = 'Pidiendo permiso para usar la cámara'
  let texto =
    'La cámara permite reconocer tus movimientos. Las imágenes se procesan aquí y nunca se envían a un servidor.'
  let boton = false
  if (camara === 'denegada') {
    titulo = 'El permiso de cámara está bloqueado'
    texto = 'Permite la cámara desde el icono junto a la dirección del sitio y vuelve a intentarlo.'
    boton = true
  }
  if (camara === 'ocupada') {
    titulo = 'La cámara está ocupada'
    texto = 'Cierra Zoom, Meet u otra aplicación que esté usando la cámara.'
    boton = true
  }
  if (camara === 'sin-camara') {
    titulo = 'No encontramos una cámara'
    texto = 'Conecta una cámara y comprueba que Windows y el navegador tengan permiso para usarla.'
    boton = true
  }
  if (camara === 'incompatible') {
    titulo = 'Este navegador no es compatible'
    texto = 'Usa una versión reciente de Chrome, Edge, Firefox o Safari con acceso seguro HTTPS.'
  }
  if (camara === 'error') {
    titulo = 'No pudimos abrir la cámara'
    texto = detalle || 'Revisa los permisos y vuelve a intentarlo.'
    boton = true
  }
  if (camara === 'lista' && modelo === 'cargando') {
    titulo = mensaje
    texto = 'La primera carga puede tardar unos segundos. El modelo quedará guardado por el navegador.'
  }
  if (modelo === 'error') {
    titulo = 'No pudimos cargar el detector'
    texto = `${mensaje}. Comprueba tu conexión a internet y recarga la página.`
  }
  return (
    <div className="estado-superpuesto" style={{ '--color': color } as React.CSSProperties}>
      <div className="estado-contenido">
        <div className="cargador" />
        <h2>{titulo}</h2>
        <p>{texto}</p>
        {camara === 'lista' && modelo === 'cargando' && (
          <div className="barra-progreso">
            <i style={{ '--progreso': `${progreso}%` } as React.CSSProperties} />
          </div>
        )}
        {boton && (
          <button className="boton-principal" onClick={reintentar}>
            Volver a intentar
          </button>
        )}
      </div>
    </div>
  )
}
