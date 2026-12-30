import { useCallback, useEffect, useRef, useState } from 'react'
import type { EstadoCamara } from '../tipos'

export type DispositivoCamara = { id: string; nombre: string }

export function useCamara() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const flujoRef = useRef<MediaStream | null>(null)
  const solicitudRef = useRef(0)
  const [estado, setEstado] = useState<EstadoCamara>('inicial')
  const [camaras, setCamaras] = useState<DispositivoCamara[]>([])
  const [camaraId, setCamaraId] = useState('')
  const [detalle, setDetalle] = useState('')

  const detener = useCallback(() => {
    solicitudRef.current += 1
    flujoRef.current?.getTracks().forEach((pista) => pista.stop())
    flujoRef.current = null
  }, [])

  const iniciar = useCallback(
    async (deviceId?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstado('incompatible')
        return
      }
      setEstado('solicitando')
      setDetalle('')
      detener()
      const solicitud = solicitudRef.current
      try {
        const video: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 } }
        if (deviceId) video.deviceId = { exact: deviceId }
        else video.facingMode = { ideal: 'user' }
        const flujo = await navigator.mediaDevices.getUserMedia({ video, audio: false })
        if (solicitud !== solicitudRef.current) {
          flujo.getTracks().forEach((pista) => pista.stop())
          return
        }
        flujoRef.current = flujo
        if (videoRef.current) {
          videoRef.current.srcObject = flujo
          await videoRef.current.play()
        }
        const dispositivos = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === 'videoinput',
        )
        setCamaras(dispositivos.map((d, i) => ({ id: d.deviceId, nombre: d.label || `Cámara ${i + 1}` })))
        const idActivo = flujo.getVideoTracks()[0]?.getSettings().deviceId || deviceId || ''
        setCamaraId(idActivo)
        setEstado('lista')
      } catch (error) {
        if (solicitud !== solicitudRef.current) return
        const nombre = error instanceof DOMException ? error.name : ''
        const mensaje = error instanceof Error ? error.message : String(error)
        setDetalle(mensaje)
        if (nombre === 'NotAllowedError' || nombre === 'SecurityError') setEstado('denegada')
        else if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError') setEstado('sin-camara')
        else if (nombre === 'NotReadableError' || nombre === 'AbortError') setEstado('ocupada')
        else setEstado('error')
      }
    },
    [detener],
  )
  useEffect(() => {
    iniciar()
    return detener
  }, [iniciar, detener])

  const cambiarCamara = useCallback(
    (id: string) => {
      setCamaraId(id)
      iniciar(id)
    },
    [iniciar],
  )

  return { videoRef, estado, camaras, camaraId, detalle, iniciar, cambiarCamara }
}
