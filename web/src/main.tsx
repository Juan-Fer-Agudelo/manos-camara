import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { ProveedorAudio } from './motor/Audio'
import './estilos/global.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ProveedorAudio>
        <App />
      </ProveedorAudio>
    </BrowserRouter>
  </StrictMode>,
)
