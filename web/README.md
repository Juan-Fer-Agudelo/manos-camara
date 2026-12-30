# Manos y cámara — versión web

Aplicación estática construida con Vite, React y TypeScript. La cámara y los modelos de MediaPipe se ejecutan en el navegador; ninguna imagen se envía a un servidor.

## Desarrollo

Requiere Node.js 20.19 o posterior.

```bash
npm install
npm run dev
```

Vite mostrará la URL local, normalmente `http://localhost:5173/`.

Para comprobar la compilación de producción:

```bash
npm run build
npm run preview
```

## Despliegue en Vercel

Configura el proyecto así:

- **Root Directory:** `web`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** `npm install`

`vercel.json` reescribe todas las rutas hacia `/index.html`, por lo que enlaces como `/triki` se pueden abrir y recargar directamente.

## Estado

La Fase 1 incluye:

- Sistema de diseño y portada con los 15 modos.
- Cámara, selector de dispositivo y detector de manos.
- Componentes comunes, tutoriales y estados de error.
- Triki, Gestos y Pintar en el aire.

La Fase 2 añade:

- Líneas musicales.
- Puntos de la mano.
- Figuras.
- Piano y batería con los dedos.
- Burbujas.
- Piedra, papel o tijera.

Los seis modos de la Fase 3 conservan por ahora su página temporal.

## Modelos

El detector de manos se descarga desde la URL pública utilizada por la versión Python. Se intenta usar GPU y se cambia a CPU si no está disponible. La primera carga requiere internet.
## Referencias técnicas

- [MediaPipe Hand Landmarker para Web](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js?hl=es-419)
- [Configuración de MediaPipe Tasks para Web](https://ai.google.dev/edge/mediapipe/solutions/setup_web)
- [Rewrites de Vercel](https://vercel.com/docs/routing/rewrites)

El contenido de estas referencias se resumió y adaptó para cumplir las restricciones de licencia.
