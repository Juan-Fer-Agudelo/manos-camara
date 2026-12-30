import { useRef } from 'react'
import { useCamara } from './useCamara'
import { useDetectorManos } from './useDetectorManos'

export function useModoManos(numManos = 2) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camara = useCamara()
  const detector = useDetectorManos(camara.videoRef, camara.estado === 'lista', numManos)
  return { canvasRef, camara, detector }
}
