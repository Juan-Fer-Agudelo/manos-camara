import { useEffect, useRef, useState } from 'react'
import type { ManoDetectada, EstadoModelo } from '../tipos'

export function useDetectorManos(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  activo: boolean,
  numManos = 2,
) {
  const manosRef = useRef<ManoDetectada[]>([])
  const resultadoIdRef = useRef(0)
  const [estado, setEstado] = useState<EstadoModelo>('inicial')
  const [progreso, setProgreso] = useState(0)
  const [mensaje, setMensaje] = useState('Preparando el detector')
  const [delegado, setDelegado] = useState<'GPU' | 'CPU' | null>(null)

  useEffect(() => {
    if (!activo) {
      setEstado('inicial')
      manosRef.current = []
      return
    }
    const trabajador = new Worker(new URL('../trabajadores/detectorManos.worker.ts', import.meta.url), {
      type: 'module',
    })
    let vivo = true,
      libre = false,
      enviando = false,
      ultimoEnvio = 0
    setEstado('cargando')
    trabajador.onmessage = (evento) => {
      if (!vivo) return
      const dato = evento.data
      if (dato.tipo === 'progreso') {
        setProgreso(dato.porcentaje)
        setMensaje(dato.texto)
      }
      if (dato.tipo === 'listo') {
        libre = true
        setDelegado(dato.delegado)
        setProgreso(100)
        setEstado('listo')
      }
      if (dato.tipo === 'resultado') {
        manosRef.current = dato.manos
        resultadoIdRef.current += 1
      }
      if (dato.tipo === 'libre') {
        libre = true
        enviando = false
      }
      if (dato.tipo === 'error') {
        setEstado('error')
        setMensaje(dato.mensaje)
      }
    }
    trabajador.postMessage({ tipo: 'iniciar', numManos })

    let id = 0
    const detectar = async (ahora: number) => {
      id = requestAnimationFrame(detectar)
      const video = videoRef.current
      if (!activo || !libre || enviando || !video || video.readyState < 2 || ahora - ultimoEnvio < 33) return
      libre = false
      enviando = true
      ultimoEnvio = ahora
      try {
        const imagen = await createImageBitmap(video)
        if (!vivo) {
          imagen.close()
          return
        }
        trabajador.postMessage(
          { tipo: 'detectar', imagen, tiempo: performance.now(), tiempoVideo: video.currentTime },
          [imagen],
        )
      } catch {
        libre = true
        enviando = false
      }
    }
    id = requestAnimationFrame(detectar)
    return () => {
      vivo = false
      cancelAnimationFrame(id)
      trabajador.terminate()
      manosRef.current = []
    }
  }, [videoRef, activo, numManos])

  return { manosRef, resultadoIdRef, estado, progreso, mensaje, delegado }
}
