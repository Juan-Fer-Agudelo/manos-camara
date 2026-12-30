import { useCallback, useEffect, useRef, useState } from 'react'
import type { EstadoModelo, Punto, ResultadoVision, TareaVision } from '../tipos'

/**
 * Detector de cuerpo, cara o silueta (vision.worker.ts), con la misma forma que useDetectorManos.
 *
 * - continuo = true: detecta cada fotograma (unos 30 por segundo) y deja el ultimo resultado en resultadoRef.
 * - continuo = false (recortar objetos): solo detecta cuando se llama a solicitar(punto).
 */
export function useVision(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  activo: boolean,
  tarea: TareaVision,
  continuo = true,
) {
  const resultadoRef = useRef<ResultadoVision>({})
  const resultadoIdRef = useRef(0)
  const trabajadorRef = useRef<Worker | null>(null)
  const libreRef = useRef(false)
  const pendientes = useRef(new Map<number, (r: ResultadoVision | null) => void>())
  const siguienteId = useRef(1)
  const [estado, setEstado] = useState<EstadoModelo>('inicial')
  const [progreso, setProgreso] = useState(0)
  const [mensaje, setMensaje] = useState('Preparando el detector')
  const [delegado, setDelegado] = useState<'GPU' | 'CPU' | null>(null)

  useEffect(() => {
    if (!activo) {
      setEstado('inicial')
      resultadoRef.current = {}
      return
    }
    const trabajador = new Worker(new URL('../trabajadores/vision.worker.ts', import.meta.url), {
      type: 'module',
    })
    trabajadorRef.current = trabajador
    let vivo = true,
      enviando = false,
      ultimoEnvio = 0,
      id = 0
    libreRef.current = false
    setEstado('cargando')
    trabajador.onmessage = (evento) => {
      if (!vivo) return
      const dato = evento.data
      if (dato.tipo === 'progreso') {
        setProgreso(dato.porcentaje)
        setMensaje(dato.texto)
      }
      if (dato.tipo === 'listo') {
        libreRef.current = true
        setDelegado(dato.delegado)
        setProgreso(100)
        setEstado('listo')
      }
      if (dato.tipo === 'resultado' || dato.tipo === 'errorDeteccion') {
        const resultado: ResultadoVision | null =
          dato.tipo === 'resultado'
            ? { postura: dato.postura, caras: dato.caras, mascara: dato.mascara }
            : null
        const esperando = pendientes.current.get(dato.id)
        if (esperando) {
          pendientes.current.delete(dato.id)
          esperando(resultado)
        } else if (resultado) {
          resultadoRef.current = resultado
          resultadoIdRef.current += 1
        }
      }
      if (dato.tipo === 'libre') {
        libreRef.current = true
        enviando = false
      }
      if (dato.tipo === 'error') {
        setEstado('error')
        setMensaje(dato.mensaje)
      }
    }
    trabajador.postMessage({ tipo: 'iniciar', tarea })

    const bucle = async (ahora: number) => {
      id = requestAnimationFrame(bucle)
      const video = videoRef.current
      if (!continuo || !libreRef.current || enviando || !video || video.readyState < 2) return
      if (ahora - ultimoEnvio < 33) return
      libreRef.current = false
      enviando = true
      ultimoEnvio = ahora
      try {
        const imagen = await createImageBitmap(video)
        if (!vivo) return imagen.close()
        trabajador.postMessage({ tipo: 'detectar', imagen, tiempo: performance.now(), id: 0 }, [imagen])
      } catch {
        libreRef.current = true
        enviando = false
      }
    }
    id = requestAnimationFrame(bucle)
    return () => {
      vivo = false
      cancelAnimationFrame(id)
      trabajador.terminate()
      trabajadorRef.current = null
      resultadoRef.current = {}
      for (const esperando of pendientes.current.values()) esperando(null)
      pendientes.current.clear()
    }
  }, [videoRef, activo, tarea, continuo])

  /** Detecta una sola vez en el fotograma actual. lazo: puntos 0..1 de la imagen en espejo (para recortar). */
  const solicitar = useCallback(
    async (lazo?: Punto[]): Promise<ResultadoVision | null> => {
      const trabajador = trabajadorRef.current,
        video = videoRef.current
      if (!trabajador || !video || video.readyState < 2) return null
      // Espera a que el detector termine lo que este haciendo (como mucho 2 segundos)
      for (let i = 0; i < 100 && !libreRef.current; i++) await new Promise((r) => setTimeout(r, 20))
      if (!libreRef.current) return null
      libreRef.current = false
      const imagen = await createImageBitmap(video)
      const id = siguienteId.current++
      return new Promise((resolver) => {
        pendientes.current.set(id, resolver)
        trabajador.postMessage(
          {
            tipo: 'detectar',
            imagen,
            tiempo: performance.now(),
            id,
            extra: lazo?.map((p) => ({ x: p.x, y: p.y })),
          },
          [imagen],
        )
      })
    },
    [videoRef],
  )

  return { resultadoRef, resultadoIdRef, estado, progreso, mensaje, delegado, solicitar }
}
