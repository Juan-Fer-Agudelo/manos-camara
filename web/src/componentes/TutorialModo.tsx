import { useEffect, useState } from 'react'
import { IconoModo } from './IconoModo'
import { useAudio } from '../motor/Audio'

type Paso = { titulo: string; texto: string }
type Props = {
  ruta: string
  titulo: string
  icono: string
  color: string
  descripcion: string
  pasos: Paso[]
  forzar?: number
  alCerrar?: () => void
}

export function TutorialModo({
  ruta,
  titulo,
  icono,
  color,
  descripcion,
  pasos,
  forzar = 0,
  alCerrar,
}: Props) {
  const clave = `tutorial-visto:${ruta}`
  const [visible, setVisible] = useState(() => localStorage.getItem(clave) !== 'si')
  const audio = useAudio()
  useEffect(() => {
    if (forzar > 0) setVisible(true)
  }, [forzar])
  if (!visible) return null
  const cerrar = async () => {
    localStorage.setItem(clave, 'si')
    await audio.habilitar()
    setVisible(false)
    alCerrar?.()
  }
  return (
    <div className="tutorial-fondo" role="dialog" aria-modal="true" aria-labelledby="tutorial-titulo">
      <section className="tutorial" style={{ '--color': color } as React.CSSProperties}>
        <div className="tutorial-cabecera">
          <span className="tutorial-icono">
            <IconoModo nombre={icono} />
          </span>
          <div>
            <h2 id="tutorial-titulo">{titulo}</h2>
            <p>{descripcion}</p>
          </div>
        </div>
        <div className="pasos">
          {pasos.map((paso, i) => (
            <div className="paso" key={paso.titulo}>
              <b>
                {i + 1}. {paso.titulo}
              </b>
              <span>{paso.texto}</span>
            </div>
          ))}
        </div>
        <button className="boton-principal" onClick={cerrar}>
          Empezar
        </button>
      </section>
    </div>
  )
}
