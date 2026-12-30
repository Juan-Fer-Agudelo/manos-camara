import { Link, useLocation, useParams } from 'react-router-dom'
import { IconoModo } from '../componentes/IconoModo'
import { modoPorRuta } from '../datos/modos'

export function Pendiente() {
  const { ruta } = useParams()
  const ubicacion = useLocation()
  const rutaActual = ruta ?? ubicacion.pathname.replace(/^\//, '')
  const modo = modoPorRuta(rutaActual)
  if (!modo) return <div className="pendiente"><div className="pendiente-tarjeta"><h1>Esta página no existe</h1><Link className="enlace-volver" to="/">Volver al inicio</Link></div></div>
  return <main className="pendiente" style={{ '--color': modo.color } as React.CSSProperties}>
    <section className="pendiente-tarjeta">
      <IconoModo nombre={modo.icono}/><h1>{modo.titulo}</h1>
      <p>{modo.descripcion}</p><p>Este modo se incorporará en la Fase {modo.fase}. Su ruta ya está preparada para conservar el enlace directo.</p>
      <Link className="enlace-volver" to="/">Volver al inicio</Link>
    </section>
  </main>
}