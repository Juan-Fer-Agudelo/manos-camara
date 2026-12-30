import { Navigate, Route, Routes } from 'react-router-dom'
import { Burbujas } from './modos/Burbujas'
import { CarasFiltros } from './modos/CarasFiltros'
import { Efectos } from './modos/Efectos'
import { Figuras } from './modos/Figuras'
import { FondoMagico } from './modos/FondoMagico'
import { Gestos } from './modos/Gestos'
import { HojaDeVida } from './modos/HojaDeVida'
import { InstrumentosPedal } from './modos/InstrumentosPedal'
import { LineasMusicales } from './modos/LineasMusicales'
import { PianoBateria } from './modos/PianoBateria'
import { PiedraPapelTijera } from './modos/PiedraPapelTijera'
import { Pintar } from './modos/Pintar'
import { PuntosMano } from './modos/PuntosMano'
import { Recortar } from './modos/Recortar'
import { Triki } from './modos/Triki'
import { Inicio } from './paginas/Inicio'

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="/lineas-musicales" element={<LineasMusicales />} />
      <Route path="/puntos-mano" element={<PuntosMano />} />
      <Route path="/figuras" element={<Figuras />} />
      <Route path="/gestos" element={<Gestos />} />
      <Route path="/caras-filtros" element={<CarasFiltros />} />
      <Route path="/fondo-magico" element={<FondoMagico />} />
      <Route path="/recortar" element={<Recortar />} />
      <Route path="/pintar" element={<Pintar />} />
      <Route path="/piano-bateria" element={<PianoBateria />} />
      <Route path="/burbujas" element={<Burbujas />} />
      <Route path="/piedra-papel-tijera" element={<PiedraPapelTijera />} />
      <Route path="/efectos" element={<Efectos />} />
      <Route path="/instrumentos-pedal" element={<InstrumentosPedal />} />
      <Route path="/hoja-de-vida" element={<HojaDeVida />} />
      <Route path="/triki" element={<Triki />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
