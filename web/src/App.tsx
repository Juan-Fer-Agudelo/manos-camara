import { Navigate, Route, Routes } from 'react-router-dom'
import { MODOS } from './datos/modos'
import { Burbujas } from './modos/Burbujas'
import { Figuras } from './modos/Figuras'
import { Gestos } from './modos/Gestos'
import { LineasMusicales } from './modos/LineasMusicales'
import { PianoBateria } from './modos/PianoBateria'
import { PiedraPapelTijera } from './modos/PiedraPapelTijera'
import { Pintar } from './modos/Pintar'
import { PuntosMano } from './modos/PuntosMano'
import { Triki } from './modos/Triki'
import { Inicio } from './paginas/Inicio'
import { Pendiente } from './paginas/Pendiente'

export function App() {
  const pendientes = MODOS.filter((modo) => modo.fase === 3)
  return <Routes>
    <Route path="/" element={<Inicio/>}/>
    <Route path="/lineas-musicales" element={<LineasMusicales/>}/>
    <Route path="/puntos-mano" element={<PuntosMano/>}/>
    <Route path="/figuras" element={<Figuras/>}/>
    <Route path="/gestos" element={<Gestos/>}/>
    <Route path="/pintar" element={<Pintar/>}/>
    <Route path="/piano-bateria" element={<PianoBateria/>}/>
    <Route path="/burbujas" element={<Burbujas/>}/>
    <Route path="/piedra-papel-tijera" element={<PiedraPapelTijera/>}/>
    <Route path="/triki" element={<Triki/>}/>
    {pendientes.map((modo) => <Route key={modo.ruta} path={`/${modo.ruta}`} element={<Pendiente/>}/>) }
    <Route path="/modo/:ruta" element={<Pendiente/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>
}