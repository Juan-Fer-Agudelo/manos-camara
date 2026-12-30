import { Link } from 'react-router-dom'
import { IconoModo } from '../componentes/IconoModo'
import { MODOS } from '../datos/modos'

function Escudo() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z" />
      <path d="m9 12 2 2 4-5" />
    </svg>
  )
}

export function Inicio() {
  return (
    <main className="pagina-inicio">
      <header className="contenedor portada">
        <div className="marca">
          <span className="marca-punto" />
          Experiencias con visión artificial
        </div>
        <h1>
          Manos
          <br />y cámara
        </h1>
        <p>
          Convierte tus movimientos en música, dibujos y juegos. Quince experiencias interactivas que
          funcionan directamente en tu navegador.
        </p>
        <div className="privacidad">
          <Escudo />
          Todo se procesa en tu dispositivo. Ninguna imagen se sube a un servidor.
        </div>
      </header>
      <section className="contenedor seccion-modos" aria-labelledby="titulo-modos">
        <div className="encabezado-seccion">
          <div>
            <h2 id="titulo-modos">Elige un modo</h2>
            <p>Usa tus manos, el teclado o el ratón.</p>
          </div>
        </div>
        <div className="aviso-movil">
          Para detectar mejor los gestos, usa un computador con cámara y deja espacio frente a ti.
        </div>
        <div className="cuadricula-modos">
          {MODOS.map((modo) => (
            <Link
              className="tarjeta-modo"
              style={{ '--color': modo.color } as React.CSSProperties}
              to={`/${modo.ruta}`}
              key={modo.ruta}
            >
              <span className="etiqueta-fase disponible">Disponible</span>
              <span className="icono-tarjeta">
                <IconoModo nombre={modo.icono} />
              </span>
              <h3>{modo.titulo}</h3>
              <p>{modo.descripcion}</p>
            </Link>
          ))}
        </div>
      </section>
      <footer className="contenedor pie-inicio">
        Diseñado primero para computador. Cámara y procesamiento local en el navegador.
      </footer>
    </main>
  )
}
