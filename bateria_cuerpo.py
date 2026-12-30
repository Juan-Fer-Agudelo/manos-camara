"""Bateria con el cuerpo (sentado): la camara ve tus piernas y tus manos.

- Mano derecha golpea el muslo izquierdo  -> hi-hat (cerrado o abierto segun el pie izquierdo)
- Cualquier mano golpea el muslo derecho  -> redoblante (caja); alternando las dos: redoble
- Pie derecho baja                        -> bombo (ademas del pedal USB)
- Pie izquierdo baja                      -> pedal del hi-hat ("chick"); mientras esta abajo el
                                             hi-hat suena cerrado, levantado suena abierto
- Platillo y toms: circulos arriba de la imagen, se tocan con las manos.
"""
import time
from collections import deque

import cv2
import numpy as np

from comun import crear_sonido, panel_transparente
from piano import barrido, ruido

# Indices de MediaPipe Pose: (lado izquierdo, lado derecho) segun el modelo
HOMBRO, CADERA, RODILLA, TOBILLO = (11, 12), (23, 24), (25, 26), (27, 28)
MUNECA, MENIQUE, INDICE = (15, 16), (17, 18), (19, 20)
HUESOS = [(11, 12), (11, 23), (12, 24), (23, 24), (11, 13), (13, 15), (12, 14), (14, 16),
          (23, 25), (25, 27), (24, 26), (26, 28)]
ESPERA = 0.12  # segundos minimos entre dos golpes del mismo tambor

PADS = [  # nombre, posicion (fraccion), radio (fraccion del alto), color BGR, onda
    ("Platillo", (0.12, 0.3), 0.11, (40, 200, 230), lambda: ruido(1.4, 3, agudo=True)),
    ("Tom 1", (0.38, 0.26), 0.09, (60, 60, 210), lambda: barrido(260, 180, 0.45, 18, 8)),
    ("Tom 2", (0.62, 0.26), 0.09, (60, 130, 230), lambda: barrido(190, 130, 0.5, 18, 7)),
    ("Crash", (0.88, 0.3), 0.11, (80, 220, 250), lambda: ruido(2.0, 2.2, agudo=True)),
]


def distancia_a_segmento(p, a, b):
    ab = b - a
    t = np.clip(np.dot(p - a, ab) / (np.dot(ab, ab) + 1e-9), 0, 1)
    return float(np.linalg.norm(p - (a + ab * t)))


class Pie:
    """Detecta cuando un pie baja (pisa) despues de haberse levantado."""

    def __init__(self):
        self.historial = deque(maxlen=60)  # ~2 segundos de alturas
        self.abajo = True

    def actualizar(self, y, umbral):
        """Devuelve True en el momento en que el pie vuelve a pisar."""
        self.historial.append(y)
        reposo = max(self.historial)  # la posicion mas baja reciente = pie apoyado
        alzado = reposo - y
        if self.abajo and alzado > umbral:
            self.abajo = False
        elif not self.abajo and alzado < umbral * 0.4:
            self.abajo = True
            return True
        return False


class Golpe:
    """Una mano que golpea una zona.

    modo "impacto" (muslos): suena cuando la mano, bajando rapido, se frena sobre la zona;
      se rearma al levantar un poco la mano (para tocar rapido sin alejarla mucho).
    modo "entrada" (circulos en el aire): suena al entrar bajando; se rearma al salir.
    """

    def __init__(self, modo="impacto", espera=ESPERA):
        self.modo, self.espera = modo, espera
        self.armado, self.bajando = True, False
        self.y_previa = self.y_baja = None
        self.ultimo = -10.0

    def actualizar(self, p, distancia, radio, escala, ahora):
        baja = 0.0 if self.y_previa is None else p[1] - self.y_previa
        self.y_previa = p[1]
        rapido = escala * 0.015
        if distancia > radio * 1.4:  # lejos: listo para el siguiente golpe
            self.armado, self.bajando = True, False
            return False
        if distancia > radio:  # acercandose
            self.bajando = baja > rapido
            return False
        if not self.armado:  # ya sono: esperar a que la mano suba un poco
            self.y_baja = p[1] if self.y_baja is None else max(self.y_baja, p[1])
            if self.modo == "impacto" and self.y_baja - p[1] > escala * 0.07:
                self.armado, self.bajando = True, False
            return False
        if baja > rapido:
            self.bajando = True
        if self.modo == "entrada":
            golpe = self.bajando
        else:  # se freno (impacto) o ya esta casi encima del muslo
            golpe = self.bajando and (baja <= rapido * 0.3 or distancia < radio * 0.35)
        if golpe and ahora - self.ultimo > self.espera:
            self.ultimo = ahora
            self.armado, self.bajando, self.y_baja = False, False, p[1]
            return True
        return False


class BateriaCuerpo:
    def __init__(self, tocar_bombo):
        self.tocar_bombo = tocar_bombo  # funcion compartida con el pedal USB
        self.son_hh_cerrado = crear_sonido(ruido(0.09, 45, agudo=True), 0.5)
        self.son_hh_abierto = crear_sonido(ruido(0.7, 4.5, agudo=True), 0.45)
        self.son_hh_pedal = crear_sonido(ruido(0.05, 70, agudo=True), 0.3)
        self.son_caja = crear_sonido(0.7 * ruido(0.25, 18) + barrido(220, 180, 0.25, 30, 22), 0.65)
        self.son_pads = [crear_sonido(p[4](), 0.55) for p in PADS]
        self.pie_izq, self.pie_der = Pie(), Pie()
        # Redoblante: las dos manos pueden golpear el muslo derecho (redobles), con menos espera
        self.golpe_hh = Golpe()
        self.golpe_caja = {"izq": Golpe(espera=0.06), "der": Golpe(espera=0.06)}
        self.golpes_pad = {(m, i): Golpe("entrada") for m in ("izq", "der") for i in range(len(PADS))}
        self.brillo = {}
        self.visto = False

    def _lado(self, pts, vis, par, derecho, cambiar):
        i = par[1] if derecho != cambiar else par[0]
        return pts[i], vis[i]

    def actualizar(self, cuadro, postura, ahora, rotulos):
        alto, ancho = cuadro.shape[:2]
        self._dibujar_pads(cuadro, ahora, rotulos, ancho, alto)
        if postura is None:
            self.visto = False
            self._aviso(cuadro, rotulos, "No te veo: siéntate frente a la cámara", ancho, alto)
            return
        pts, vis = postura
        # En la imagen espejo tu lado derecho queda a la derecha de la pantalla.
        # Si el modelo los nombra al reves, se intercambian (caderas como referencia).
        cambiar = pts[CADERA[1]][0] < pts[CADERA[0]][0]
        L = lambda par, der: self._lado(pts, vis, par, der, cambiar)
        escala = np.linalg.norm(pts[HOMBRO[0]] - pts[HOMBRO[1]]) + 1e-6

        for a, b in HUESOS:
            if vis[a] > 0.4 and vis[b] > 0.4:
                cv2.line(cuadro, tuple(pts[a].astype(int)), tuple(pts[b].astype(int)), (220, 220, 220), 2, cv2.LINE_AA)

        manos = {}
        for nombre, der in (("izq", False), ("der", True)):
            partes = [L(MUNECA, der), L(MENIQUE, der), L(INDICE, der)]
            if min(v for _, v in partes) > 0.3:
                manos[nombre] = np.mean([p for p, _ in partes], axis=0)

        cad_i, vci = L(CADERA, False)
        cad_d, vcd = L(CADERA, True)
        rod_i, vri = L(RODILLA, False)
        rod_d, vrd = L(RODILLA, True)
        piernas_ok = min(vci, vcd, vri, vrd) > 0.4
        self.visto = piernas_ok
        if not piernas_ok:
            self._aviso(cuadro, rotulos, "No veo tus piernas: aleja o inclina la cámara hasta ver tus rodillas",
                        ancho, alto)
        else:
            # Muslos: de la mitad hacia la rodilla (donde caen las manos)
            muslo_i = (cad_i + (rod_i - cad_i) * 0.3, rod_i)
            muslo_d = (cad_d + (rod_d - cad_d) * 0.3, rod_d)
            radio = escala * 0.4

            # Pies: el tobillo si se ve; si no, la rodilla (sube cuando levantas el pie)
            for pie, tob_par, rod, der in ((self.pie_izq, TOBILLO, rod_i, False), (self.pie_der, TOBILLO, rod_d, True)):
                tob, vt = L(tob_par, der)
                punto, umbral = (tob, escala * 0.12) if vt > 0.5 else (rod, escala * 0.06)
                if pie.actualizar(punto[1], umbral):
                    if der:
                        if self.tocar_bombo("camara"):
                            self.brillo["bombo"] = ahora
                    else:
                        self.son_hh_pedal.play()
                        self.brillo["pedal_hh"] = ahora
                self._dibujar_pie(cuadro, punto, pie.abajo, "Bombo" if der else "Pedal hi-hat",
                                  "bombo" if der else "pedal_hh", ahora, rotulos)

            if "der" in manos:  # mano derecha -> muslo izquierdo = hi-hat
                d = distancia_a_segmento(manos["der"], *muslo_i)
                if self.golpe_hh.actualizar(manos["der"], d, radio, escala, ahora):
                    (self.son_hh_cerrado if self.pie_izq.abajo else self.son_hh_abierto).play()
                    self.brillo["hh"] = ahora
            for mano in ("izq", "der"):  # cualquier mano -> muslo derecho = redoblante
                if mano in manos:
                    d = distancia_a_segmento(manos[mano], *muslo_d)
                    if self.golpe_caja[mano].actualizar(manos[mano], d, radio, escala, ahora):
                        self.son_caja.play()
                        self.brillo["caja"] = ahora

            hh_txt = "Hi-hat (cerrado)" if self.pie_izq.abajo else "Hi-hat (abierto)"
            self._dibujar_muslo(cuadro, muslo_i, (200, 200, 200), "hh", hh_txt, ahora, rotulos)
            self._dibujar_muslo(cuadro, muslo_d, (255, 255, 255), "caja", "Redoblante", ahora, rotulos)

        # Platillo y toms con cualquier mano
        for nombre, p in manos.items():
            for i, (_, (fx, fy), fr, _, _) in enumerate(PADS):
                d = np.linalg.norm(p - (fx * ancho, fy * alto))
                if self.golpes_pad[(nombre, i)].actualizar(p, d, fr * alto, escala, ahora):
                    self.son_pads[i].play()
                    self.brillo[("pad", i)] = ahora
            cv2.circle(cuadro, tuple(p.astype(int)), 14, (0, 220, 255), -1, cv2.LINE_AA)
            rotulos.append(("D" if nombre == "der" else "I", tuple(p), 18,
                            {"centrado": True, "negrita": True, "color": (0, 0, 0)}))

    # ---------- dibujo ----------
    def _luz(self, clave, ahora, dura=0.25):
        return max(0.0, 1 - (ahora - self.brillo.get(clave, -9)) / dura)

    def _dibujar_pads(self, cuadro, ahora, rotulos, ancho, alto):
        for i, (nombre, (fx, fy), fr, color, _) in enumerate(PADS):
            c, r = (int(fx * ancho), int(fy * alto)), int(fr * alto)
            luz = self._luz(("pad", i), ahora)
            x0, y0 = max(c[0] - r - 10, 0), max(c[1] - r - 10, 0)
            zona = cuadro[y0:c[1] + r + 10, x0:c[0] + r + 10]
            capa = zona.copy()
            cv2.circle(capa, (c[0] - x0, c[1] - y0), int(r * (1 + 0.12 * luz)), color, -1, cv2.LINE_AA)
            zona[:] = cv2.addWeighted(capa, 0.5 + 0.45 * luz, zona, 0.5 - 0.45 * luz, 0)
            cv2.circle(cuadro, c, r, (255, 255, 255), 3 if luz else 2, cv2.LINE_AA)
            rotulos.append((nombre, c, 20, {"centrado": True, "negrita": True}))

    def _dibujar_muslo(self, cuadro, muslo, color, clave, texto, ahora, rotulos):
        luz = self._luz(clave, ahora)
        a, b = tuple(muslo[0].astype(int)), tuple(muslo[1].astype(int))
        tono = tuple(int(c * (1 - luz) + o * luz) for c, o in zip(color, (60, 180, 255)))
        cv2.line(cuadro, a, b, tono, 18 + int(14 * luz), cv2.LINE_AA)
        medio = (muslo[0] + muslo[1]) / 2
        rotulos.append((texto, (medio[0], medio[1] - 30), 20, {"centrado": True, "negrita": True}))

    def _dibujar_pie(self, cuadro, punto, abajo, texto, clave, ahora, rotulos):
        luz = self._luz(clave, ahora)
        c = tuple(punto.astype(int))
        color = (60, 120, 255) if luz else ((90, 200, 90) if abajo else (120, 120, 120))
        cv2.circle(cuadro, c, 18 + int(10 * luz), color, -1 if abajo or luz else 3, cv2.LINE_AA)
        rotulos.append((texto, (c[0], c[1] + 36), 18, {"centrado": True, "negrita": True}))

    def _aviso(self, cuadro, rotulos, texto, ancho, alto):
        panel_transparente(cuadro, (0, alto / 2 - 35, ancho, alto / 2 + 35), (0, 0, 0), 0.55)
        rotulos.append((texto, (ancho / 2, alto / 2), 30, {"centrado": True, "negrita": True}))
