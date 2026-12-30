import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

type Nota = { frecuencia: number; desde?: number; duracion?: number; volumen?: number; armonico?: number }
type AudioAPI = {
  silenciado: boolean
  alternar: () => void
  habilitar: () => Promise<void>
  campanas: (notas: Nota[], volumen?: number) => void
  reproducir: (datos: Float32Array, volumen?: number, paneo?: number) => void
}
const ContextoAudio = createContext<AudioAPI | null>(null)

export function ProveedorAudio({ children }: { children: ReactNode }) {
  const contexto = useRef<AudioContext | null>(null)
  const cache = useRef(new WeakMap<Float32Array, AudioBuffer>())
  const [silenciado, setSilenciado] = useState(false)
  const habilitar = useCallback(async () => {
    contexto.current ??= new AudioContext()
    if (contexto.current.state === 'suspended') await contexto.current.resume()
  }, [])
  const campanas = useCallback(
    (notas: Nota[], volumen = 0.4) => {
      if (silenciado) return
      void habilitar().then(() => {
        const ac = contexto.current!
        for (const nota of notas) {
          const inicio = ac.currentTime + (nota.desde ?? 0)
          const duracion = nota.duracion ?? 0.35
          const ganancia = ac.createGain()
          ganancia.gain.setValueAtTime(0.0001, inicio)
          ganancia.gain.exponentialRampToValueAtTime((nota.volumen ?? 1) * volumen, inicio + 0.004)
          ganancia.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion)
          ganancia.connect(ac.destination)
          const crear = (frecuencia: number, nivel: number) => {
            const oscilador = ac.createOscillator()
            const g = ac.createGain()
            oscilador.frequency.value = frecuencia
            oscilador.type = 'sine'
            g.gain.value = nivel
            oscilador.connect(g).connect(ganancia)
            oscilador.start(inicio)
            oscilador.stop(inicio + duracion + 0.02)
          }
          crear(nota.frecuencia, 1)
          if (nota.armonico) crear(nota.frecuencia * 2, nota.armonico)
        }
      })
    },
    [habilitar, silenciado],
  )
  const reproducir = useCallback(
    (datos: Float32Array, volumen = 0.5, paneo = 0) => {
      if (silenciado) return
      void habilitar().then(() => {
        const ac = contexto.current!
        let buffer = cache.current.get(datos)
        if (!buffer) {
          buffer = ac.createBuffer(1, datos.length, 44100)
          buffer.copyToChannel(new Float32Array(datos), 0)
          cache.current.set(datos, buffer)
        }
        const fuente = ac.createBufferSource(),
          ganancia = ac.createGain(),
          panner = ac.createStereoPanner()
        fuente.buffer = buffer
        ganancia.gain.value = volumen
        panner.pan.value = Math.max(-1, Math.min(1, paneo))
        fuente.connect(ganancia).connect(panner).connect(ac.destination)
        fuente.start()
      })
    },
    [habilitar, silenciado],
  )
  const valor = useMemo(
    () => ({ silenciado, alternar: () => setSilenciado((v) => !v), habilitar, campanas, reproducir }),
    [silenciado, habilitar, campanas, reproducir],
  )
  return <ContextoAudio.Provider value={valor}>{children}</ContextoAudio.Provider>
}

export function useAudio() {
  const valor = useContext(ContextoAudio)
  if (!valor) throw new Error('useAudio debe usarse dentro de ProveedorAudio')
  return valor
}
