import { Link } from 'react-router-dom'
import { useAudio } from '../motor/Audio'
import type { DispositivoCamara } from '../hooks/useCamara'

const Icono = ({ tipo }: { tipo: 'volver' | 'ayuda' | 'sonido' | 'silencio' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    {tipo === 'volver' ? (
      <path d="m15 18-6-6 6-6" />
    ) : tipo === 'ayuda' ? (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.8 9a2.3 2.3 0 1 1 3 2.2c-.8.3-.8 1-.8 1.8m0 3h.01" />
      </>
    ) : tipo === 'sonido' ? (
      <>
        <path d="M11 5 6 9H3v6h3l5 4zM15 9c1 2 1 4 0 6m3-9c3 4 3 8 0 12" />
      </>
    ) : (
      <>
        <path d="M11 5 6 9H3v6h3l5 4zM16 9l5 5m0-5-5 5" />
      </>
    )}
  </svg>
)

type Props = {
  titulo: string
  color: string
  camaras: DispositivoCamara[]
  camaraId: string
  cambiarCamara: (id: string) => void
  mostrarAyuda: () => void
}
export function BarraModo({ titulo, color, camaras, camaraId, cambiarCamara, mostrarAyuda }: Props) {
  const audio = useAudio()
  return (
    <header className="barra-modo" style={{ '--color': color } as React.CSSProperties}>
      <div>
        <Link to="/" className="boton-cristal" data-control-mano="volver">
          <Icono tipo="volver" />
          <span className="texto-boton">Inicio</span>
        </Link>
      </div>
      <div className="barra-centro">
        <strong>{titulo}</strong>
        <span>Procesamiento privado en tu dispositivo</span>
      </div>
      <div className="barra-acciones">
        {camaras.length > 1 && (
          <select
            className="selector-camara"
            aria-label="Elegir cámara"
            value={camaraId}
            onChange={(e) => cambiarCamara(e.target.value)}
          >
            {camaras.map((c) => (
              <option value={c.id} key={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        )}
        <button
          className="boton-cristal boton-icono"
          data-control-mano="ayuda"
          onClick={mostrarAyuda}
          aria-label="Mostrar ayuda"
        >
          <Icono tipo="ayuda" />
        </button>
        <button
          className="boton-cristal boton-icono"
          data-control-mano="sonido"
          onClick={audio.alternar}
          aria-label={audio.silenciado ? 'Activar sonido' : 'Silenciar sonido'}
        >
          <Icono tipo={audio.silenciado ? 'silencio' : 'sonido'} />
        </button>
      </div>
    </header>
  )
}
