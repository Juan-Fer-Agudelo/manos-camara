/// <reference lib="webworker" />
import { FilesetResolver } from '@mediapipe/tasks-vision'

export const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'

/**
 * Carga los archivos WASM de MediaPipe dentro de un worker de tipo módulo.
 * En estos workers no existe importScripts y MediaPipe acaba importando su cargador como
 * módulo ES, donde `var ModuleFactory` no llega a ser global ("ModuleFactory not set").
 * Por eso se ejecuta antes el cargador en el ámbito global con eval indirecto.
 */
export async function cargarVision() {
  const fileset = await FilesetResolver.forVisionTasks(WASM)
  const global = self as unknown as { ModuleFactory?: unknown }
  if (!global.ModuleFactory) {
    const respuesta = await fetch(fileset.wasmLoaderPath)
    if (!respuesta.ok) throw new Error(`No se pudo descargar MediaPipe (${respuesta.status})`)
    const codigo = await respuesta.text()
    ;(0, eval)(`${codigo}\n;self.ModuleFactory = self.ModuleFactory || ModuleFactory;`)
  }
  return fileset
}
