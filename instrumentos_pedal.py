"""Instrumentos con teclas y pedal: bateria y piano con un pedal USB.

- Bateria con el cuerpo (sentado; la camara debe ver de los hombros a las rodillas o los pies):
    mano derecha golpea muslo izquierdo = hi-hat · cualquier mano en el muslo derecho = redoblante
    pie derecho = bombo (y tambien el pedal USB) · pie izquierdo = pedal del hi-hat
    platillo, crash y toms: circulos arriba, con las manos.
- Piano de 3 octavas. Se toca con el teclado de la PC (y tambien con los dedos):
      negras:   W  E     T  Y  U     O  P
      blancas: A  S  D  F  G  H  J  K  L  Ñ
               Do Re Mi Fa Sol La Si Do Re Mi
  Z / X (o flechas) mueven ese patron a otra octava para llegar a todo el piano.
  El pedal es de sostenido: sin pisarlo, la nota se apaga al soltar la tecla;
  pisandolo, las notas siguen sonando.
La primera vez pulsa F2 y pisa el pedal una vez para que el programa lo reconozca
(sirve para pedales que funcionan como tecla, como control de juego o como MIDI).
Teclas: F2 aprender pedal, Tab cambiar instrumento, Esc salir.
"""
import ctypes
import threading
import time

import cv2
import numpy as np

from bateria_cuerpo import BateriaCuerpo
from comun import (BarraBotones, DetectorManos, DetectorPostura, abrir_camara, crear_sonido,
                   dibujar_esqueleto, iniciar_sonido, panel_transparente, textos)
from pedal import Pedal
from piano import ESPERA_REPETIR, PUNTAS, TAMBORES, Teclado, sonido_piano

ONDA_BOMBO = next(t[4] for t in TAMBORES if t[0] == "Bombo")

# Piano en pantalla: 3 octavas, de Do3 a Do6 (22 teclas blancas)
PRIMERA_NOTA, BLANCAS_PIANO = -12, 22
ULTIMA_NOTA = PRIMERA_NOTA + 36

# Teclado de la PC -> semitono dentro de la zona (0 = Do). Patron: Do=A, Do#=W, Re=S, Re#=E...
# blancas en la fila A-Ñ, negras arriba en el mismo lugar que en un piano
# (Q, R e I quedan como el hueco que hay entre Mi-Fa y Si-Do).
TECLAS_PIANO = {"A": 0, "W": 1, "S": 2, "E": 3, "D": 4, "F": 5, "T": 6, "G": 7, "Y": 8, "H": 9,
                "U": 10, "J": 11, "K": 12, "O": 13, "L": 14, "P": 15, "Ñ": 16}
NEGRAS_RELATIVAS = {1, 3, 6, 8, 10, 13, 15}
VK_TAB, VK_F2, VK_ESC = 0x09, 0x71, 0x1B


def codigo_tecla(letra):
    """Codigo de Windows de la tecla, segun la distribucion del teclado (la Ñ cambia)."""
    if letra.isascii():
        return ord(letra)
    vk = ctypes.windll.user32.VkKeyScanW(ord(letra.lower())) & 0xFFFF
    return None if vk == 0xFFFF else vk & 0xFF


class TecladoPC:
    """Lee las teclas del piano en un hilo aparte (acordes, y sabe cuando se sueltan).

    Solo escucha cuando la ventana del programa esta al frente, para no sonar
    mientras escribes en otra aplicacion. La octava se cambia con mover_octava().
    """

    def __init__(self, ventana, al_bajar, al_subir):
        self.ventana, self.al_bajar, self.al_subir = ventana, al_bajar, al_subir
        self.octava = 1  # 0: la A es Do3 · 1: Do4 (central) · 2: Do5
        self.codigos = {letra: codigo_tecla(letra) for letra in TECLAS_PIANO}
        self.codigos = {l: c for l, c in self.codigos.items() if c}
        self.pisadas = set()
        self._sonando = {}  # letra -> nota que empezo a sonar (aunque luego cambie la octava)
        self._hwnd = 0
        self._vivo = True
        threading.Thread(target=self._bucle, daemon=True).start()

    def nota(self, letra):
        s = PRIMERA_NOTA + 12 * self.octava + TECLAS_PIANO[letra]
        return s if PRIMERA_NOTA <= s <= ULTIMA_NOTA else None

    def mover_octava(self, cambio):
        self.octava = max(0, min(2, self.octava + cambio))

    def letras_en_pantalla(self):
        """{nota: letra} de la zona activa, para dibujarlas sobre las teclas."""
        return {self.nota(l): l for l in self.codigos if self.nota(l) is not None}

    def _al_frente(self):
        user32 = ctypes.windll.user32
        if not self._hwnd:
            self._hwnd = user32.FindWindowW(None, self.ventana)
        return self._hwnd and user32.GetForegroundWindow() == self._hwnd

    def _bucle(self):
        leer = ctypes.windll.user32.GetAsyncKeyState
        while self._vivo:
            activas = set()
            if self._al_frente():
                activas = {letra for letra, vk in self.codigos.items() if leer(vk) & 0x8000}
            for letra in activas - self.pisadas:
                s = self.nota(letra)
                if s is not None:
                    self._sonando[letra] = s
                    self.al_bajar(s)
            for letra in self.pisadas - activas:
                s = self._sonando.pop(letra, None)
                if s is not None:
                    self.al_subir(s)
            self.pisadas = activas
            time.sleep(0.001)

    def semitonos(self):
        return set(self._sonando.values())

    def cerrar(self):
        self._vivo = False


def main():
    iniciar_sonido(bufer=256)  # menos retraso para tocar ritmo
    notas = {s: sonido_piano(s) for s in range(PRIMERA_NOTA, ULTIMA_NOTA + 1)}
    bombo = crear_sonido(ONDA_BOMBO(), 0.8)

    estado = {"piano": False}
    sostenidas = []  # canales de notas que siguen sonando gracias al pedal
    candado_bombo = threading.Lock()
    ultimo_bombo = [-10.0]

    def tocar_bombo(origen):
        """Lo llaman el pedal USB y la camara (pie derecho). Si los dos llegan casi
        a la vez (pisas el pedal y la camara ve bajar el pie), suena una sola vez."""
        with candado_bombo:
            ahora = time.monotonic()
            if ahora - ultimo_bombo[0] < 0.18:
                return False
            ultimo_bombo[0] = ahora
        bombo.play()
        bateria.brillo["bombo"] = ahora
        return True

    bateria = BateriaCuerpo(tocar_bombo)

    def al_pisar():  # corre en el hilo del pedal: suena sin esperar a la camara
        if not estado["piano"]:
            tocar_bombo("pedal")

    def al_soltar():
        if estado["piano"]:
            pendientes = list(sostenidas)  # copia: la otra parte del programa tambien usa la lista
            sostenidas.clear()
            for canal in pendientes:
                canal.fadeout(300)

    pedal = Pedal(al_pisar, al_soltar)
    camara = abrir_camara()
    detector = DetectorManos()
    postura = DetectorPostura()
    ventana = "Instrumentos con teclas y pedal (Esc para salir)"
    barra = BarraBotones(ventana, ["Batería", "Piano"])
    teclado = None
    dedo_en, ultimo, encendido, alto_previo = {}, {}, {}, {}
    canal_dedo = {}   # (mano, punta) -> canal de la nota que toca ese dedo
    canal_tecla = {}  # semitono -> canal de la nota que suena por el teclado de la PC

    def tecla_baja(semitono):  # hilo del teclado: suena al instante
        if not estado["piano"]:
            return
        canal = notas[semitono].play()
        encendido[semitono] = time.monotonic()
        if canal:
            canal_tecla[semitono] = canal

    def tecla_sube(semitono):
        canal = canal_tecla.pop(semitono, None)
        if canal:
            (sostenidas.append(canal) if pedal.pisado else canal.fadeout(250))

    teclado_pc = TecladoPC(ventana, tecla_baja, tecla_sube)

    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()
        if teclado is None:
            teclado = Teclado(ancho, alto, BLANCAS_PIANO, PRIMERA_NOTA)
        piano = barra.activo == 1
        if piano != estado["piano"]:
            estado["piano"] = piano
            dedo_en.clear()

        # Piano: modelo de manos (dedos). Bateria: modelo de postura (piernas y manos).
        manos = detector.detectar(cuadro) if piano else []
        cuerpo = None if piano else postura.detectar(cuadro)
        tocando = set()
        puntas_vistas = []
        for clave, pts, _ in manos:
            for punta in PUNTAS:
                p = pts[punta]
                id_dedo = (clave, punta)
                puntas_vistas.append((p, id_dedo))
                objetivo = teclado.tecla_en(p)
                antes = dedo_en.get(id_dedo)
                baja = p[1] - alto_previo.get(id_dedo, p[1])
                alto_previo[id_dedo] = p[1]

                if piano and objetivo != antes and id_dedo in canal_dedo:
                    canal = canal_dedo.pop(id_dedo)  # el dedo dejo su tecla
                    if pedal.pisado:
                        sostenidas.append(canal)
                    else:
                        canal.fadeout(250)
                if objetivo is not None:
                    tocando.add(objetivo)
                    if objetivo != antes and ahora - ultimo.get(objetivo, 0) > ESPERA_REPETIR:
                        ultimo[objetivo] = encendido[objetivo] = ahora
                        canal = notas[objetivo].play()
                        if canal:
                            x = p[0] / ancho
                            canal.set_volume(min(1.0, 2 * (1 - x)), min(1.0, 2 * x))
                            canal_dedo[id_dedo] = canal
                dedo_en[id_dedo] = objetivo
        vistos = {i for _, i in puntas_vistas}
        for id_dedo in list(dedo_en):
            if id_dedo not in vistos:
                dedo_en.pop(id_dedo)
                alto_previo.pop(id_dedo, None)
                canal = canal_dedo.pop(id_dedo, None)
                if canal:
                    (sostenidas.append(canal) if pedal.pisado else canal.fadeout(250))

        rotulos = []
        if piano:
            tocando |= teclado_pc.semitonos()
            letra_de = teclado_pc.letras_en_pantalla()
            for caja, s, nombre in teclado.blancas:
                x0, y0, x1, y1 = (int(v) for v in caja)
                brillo = max(0.0, 1 - (ahora - encendido.get(s, -9)) / 0.4)
                color = (180, 230, 255) if s in tocando else (255, 255, 255)
                if brillo > 0:
                    color = tuple(int(c * (1 - brillo) + o * brillo) for c, o in zip(color, (80, 200, 255)))
                panel_transparente(cuadro, (x0, y0, x1, y1), color, 0.75)
                cv2.rectangle(cuadro, (x0, y0), (x1, y1), (60, 60, 60), 2)
                rotulos.append((nombre, ((x0 + x1) / 2, y1 - 22), 18, {"centrado": True, "color": (40, 40, 40)}))
                if s in letra_de:  # letra del teclado de la PC
                    rotulos.append((letra_de[s], ((x0 + x1) / 2, y1 - 60), 26,
                                    {"centrado": True, "negrita": True, "color": (200, 90, 20)}))
            for caja, s, _ in teclado.negras:
                x0, y0, x1, y1 = (int(v) for v in caja)
                activo = s in tocando or ahora - encendido.get(s, -9) < 0.3
                cv2.rectangle(cuadro, (x0, y0), (x1, y1), (90, 160, 230) if activo else (25, 25, 25), -1)
                if s in letra_de:
                    rotulos.append((letra_de[s], ((x0 + x1) / 2, y1 - 22), 22,
                                    {"centrado": True, "negrita": True, "color": (255, 220, 150)}))
            # indicador del pedal de sostenido
            caja_pedal = (ancho - 260, 70, ancho - 20, 120)
            panel_transparente(cuadro, caja_pedal, (40, 170, 60) if pedal.pisado else (50, 50, 50), 0.85)
            rotulos.append(("Sostenido: PISADO" if pedal.pisado else "Sostenido: suelto",
                            ((caja_pedal[0] + caja_pedal[2]) / 2, 95), 20, {"centrado": True, "negrita": True}))
            # zona del piano que tocan las letras ahora (barra de color encima de esas teclas)
            if letra_de:
                y_teclas = teclado.blancas[0][0][1]
                cajas_zona = [c for c, s, _ in teclado.blancas if s in letra_de]
                x0, x1 = int(cajas_zona[0][0]), int(cajas_zona[-1][2])
                cv2.rectangle(cuadro, (x0, int(y_teclas) - 12), (x1, int(y_teclas) - 2), (0, 200, 255), -1)
                rotulos.append((f"Octava {teclado_pc.octava + 1} de 3   ·   Z / X  (o ← →) para mover",
                                ((x0 + x1) / 2, y_teclas - 32), 20, {"centrado": True, "negrita": True,
                                                                     "color": (120, 230, 255)}))
            ayuda = "Teclado: Do=A, Do#=W, Re=S, Re#=E, Mi=D, Fa=F... hasta Ñ · también con los dedos · pedal: sostener"
        else:
            bateria.actualizar(cuadro, cuerpo, ahora, rotulos)
            # Luz del bombo (se enciende con el pedal USB o con el pie derecho)
            luz = max(0.0, 1 - (ahora - bateria.brillo.get("bombo", -9)) / 0.25)
            panel_transparente(cuadro, (480, 70, 620, 112), (60, 120, 255) if luz else (40, 40, 40), 0.85)
            rotulos.append(("BOMBO", (550, 91), 20, {"centrado": True, "negrita": True}))
            ayuda = ("Mano der. → muslo izq. = hi-hat  ·  cualquier mano → muslo der. = redoblante  ·  "
                     "pie der. o pedal = bombo  ·  pie izq. = pedal hi-hat")

        for _, pts, _ in manos:
            dibujar_esqueleto(cuadro, pts, (220, 220, 220), 2)
        for p, _ in puntas_vistas:
            cv2.circle(cuadro, tuple(p.astype(int)), 9, (0, 220, 255), -1, cv2.LINE_AA)

        rotulos += barra.dibujar(cuadro, (150, 60, 160))
        # estado del pedal (arriba a la izquierda)
        sin_config = not pedal.config or pedal.aprendiendo
        panel_transparente(cuadro, (10, 70, 470, 112), (0, 120, 200) if sin_config else (30, 30, 30), 0.8)
        rotulos.append((pedal.descripcion(), (20, 78), 20, {"negrita": True}))
        rotulos.append((ayuda, (20, alto - 30 if not piano else 125), 18, {"color": (230, 230, 230)}))
        rotulos.append(("F2: aprender pedal   ·   Tab: instrumento   ·   Esc: salir",
                        (20, alto - 56 if not piano else 150), 18, {"color": (230, 230, 230)}))
        if pedal.aprendiendo:
            panel_transparente(cuadro, (0, alto / 2 - 60, ancho, alto / 2 + 60), (0, 0, 0), 0.6)
            rotulos.append(("Pisa tu pedal una vez...", (ancho / 2, alto / 2 - 15), 44, {"centrado": True, "negrita": True}))
            rotulos.append(("(F2 otra vez para cancelar)", (ancho / 2, alto / 2 + 32), 22, {"centrado": True}))
        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)

        # Las letras son teclas del piano: aqui solo cuentan Esc, Tab y F2
        tecla = cv2.waitKeyEx(1)
        if tecla == VK_ESC:
            break
        if tecla == VK_TAB:
            barra.activo = 1 - barra.activo
        if tecla == VK_F2 << 16:  # asi entrega OpenCV las teclas especiales en Windows
            pedal.aprender()
        if tecla in (ord("z"), ord("Z"), 0x25 << 16):  # Z o flecha izquierda: octava abajo
            teclado_pc.mover_octava(-1)
        if tecla in (ord("x"), ord("X"), 0x27 << 16):  # X o flecha derecha: octava arriba
            teclado_pc.mover_octava(1)
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    teclado_pc.cerrar()
    pedal.cerrar()
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
