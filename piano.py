"""Piano y bateria en el aire: toca con las puntas de los dedos.

- Piano: 2 octavas abajo de la imagen. Baja un dedo sobre una tecla para tocarla.
- Bateria: 6 tambores. Golpea con los dedos (mejor con un movimiento hacia abajo).
Cambia de instrumento con los botones de arriba (clic) o la tecla i.
Salir: q o Esc.
"""
import time

import cv2
import numpy as np

from comun import (BarraBotones, DetectorManos, abrir_camara, crear_sonido, dibujar_esqueleto,
                   iniciar_sonido, panel_transparente, tiempo, tono, textos)

PUNTAS = (4, 8, 12, 16, 20)
NOMBRES_NOTA = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si"]
SEMITONO_BLANCA = [0, 2, 4, 5, 7, 9, 11]
NEGRAS_TRAS = {0: 1, 1: 3, 3: 6, 4: 8, 5: 10}  # blanca -> semitono de la negra que le sigue
ESPERA_REPETIR = 0.12
rng = np.random.default_rng(3)


# ---------- Sonidos ----------
def sonido_piano(semitono):
    f = 261.63 * 2 ** (semitono / 12)
    onda = tono(f, 2.2, ((1, 1.0), (2, 0.6), (3, 0.3), (4, 0.15), (5, 0.08)), caida=1.2)
    return crear_sonido(onda, 0.45)


def barrido(f_ini, f_fin, segundos, rapidez, caida):
    t = tiempo(segundos)
    f = f_fin + (f_ini - f_fin) * np.exp(-t * rapidez)
    return np.sin(2 * np.pi * np.cumsum(f) / 44100) * np.exp(-t * caida)


def ruido(segundos, caida, agudo=False):
    t = tiempo(segundos)
    r = rng.normal(0, 1, len(t))
    if agudo:
        r = np.diff(r, prepend=0)  # quita graves: suena metalico
    return r * np.exp(-t * caida)


TAMBORES = [  # nombre, posicion (fraccion de ancho, alto), radio (fraccion de alto), color BGR, onda
    ("Platillo", (0.14, 0.42), 0.12, (40, 200, 230), lambda: ruido(1.4, 3, agudo=True)),
    ("Hi-hat", (0.3, 0.62), 0.1, (200, 200, 200), lambda: ruido(0.12, 40, agudo=True)),
    ("Tom 1", (0.42, 0.4), 0.1, (60, 60, 210), lambda: barrido(260, 180, 0.45, 18, 8)),
    ("Tom 2", (0.58, 0.4), 0.1, (60, 130, 230), lambda: barrido(190, 130, 0.5, 18, 7)),
    ("Caja", (0.7, 0.62), 0.11, (230, 230, 230),
     lambda: 0.7 * ruido(0.25, 18) + barrido(220, 180, 0.25, 30, 22)),
    ("Bombo", (0.5, 0.78), 0.15, (40, 40, 40), lambda: barrido(140, 50, 0.5, 25, 7)),
]


class Teclado:
    """blancas: cuantas teclas blancas; base: semitono de la primera (0 = Do central)."""

    def __init__(self, ancho, alto, blancas=14, base=0):
        self.blancas, self.negras = [], []  # (caja, semitono, nombre)
        y0 = int(alto * 0.6)
        n = blancas
        w = ancho / n
        for i in range(n):
            octava, grado = divmod(i, 7)
            caja = (i * w, y0, (i + 1) * w, alto)
            self.blancas.append((caja, base + octava * 12 + SEMITONO_BLANCA[grado], NOMBRES_NOTA[grado]))
            if grado in NEGRAS_TRAS and i < n - 1:
                cx = (i + 1) * w
                self.negras.append(((cx - w * 0.3, y0, cx + w * 0.3, y0 + (alto - y0) * 0.6),
                                    base + octava * 12 + NEGRAS_TRAS[grado], ""))

    def tecla_en(self, p):
        for lista in (self.negras, self.blancas):  # las negras estan encima
            for caja, semitono, _ in lista:
                if caja[0] <= p[0] <= caja[2] and caja[1] <= p[1] <= caja[3]:
                    return semitono
        return None


def main():
    iniciar_sonido()
    notas = {s: sonido_piano(s) for s in range(0, 24)}
    golpes = [crear_sonido(t[4](), 0.6) for t in TAMBORES]

    camara = abrir_camara()
    detector = DetectorManos()
    ventana = "Piano y bateria (q para salir)"
    barra = BarraBotones(ventana, ["Piano", "Batería"])
    teclado = None
    dedo_en = {}      # (mano, punta) -> tecla o tambor donde estaba
    ultimo = {}       # tecla o tambor -> momento del ultimo sonido
    encendido = {}    # tecla o tambor -> momento para el brillo
    alto_previo = {}  # (mano, punta) -> y anterior, para medir si baja

    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()
        if teclado is None:
            teclado = Teclado(ancho, alto)
        piano = barra.activo == 0

        manos = detector.detectar(cuadro)
        tocando = set()
        puntas_vistas = []
        for clave, pts, _ in manos:
            for punta in PUNTAS:
                p = pts[punta]
                id_dedo = (clave, punta)
                puntas_vistas.append((p, id_dedo))
                if piano:
                    objetivo = teclado.tecla_en(p)
                else:
                    objetivo = None
                    for i, (_, (fx, fy), fr, _, _) in enumerate(TAMBORES):
                        if np.linalg.norm(p - (fx * ancho, fy * alto)) < fr * alto:
                            objetivo = ("t", i)
                            break
                antes = dedo_en.get(id_dedo)
                baja = p[1] - alto_previo.get(id_dedo, p[1])
                alto_previo[id_dedo] = p[1]
                if objetivo is not None:
                    tocando.add(objetivo)
                    entra = objetivo != antes
                    # bateria: solo suena si el dedo entra bajando (golpe)
                    if entra and (piano or baja > 2) and ahora - ultimo.get(objetivo, 0) > ESPERA_REPETIR:
                        ultimo[objetivo] = encendido[objetivo] = ahora
                        canal = (notas[objetivo] if piano else golpes[objetivo[1]]).play()
                        if canal:
                            x = p[0] / ancho
                            canal.set_volume(min(1.0, 2 * (1 - x)), min(1.0, 2 * x))
                dedo_en[id_dedo] = objetivo
        vistos = {i for _, i in puntas_vistas}
        for id_dedo in list(dedo_en):
            if id_dedo not in vistos:
                dedo_en.pop(id_dedo)
                alto_previo.pop(id_dedo, None)

        rotulos = []
        if piano:
            for caja, s, nombre in teclado.blancas:
                x0, y0, x1, y1 = (int(v) for v in caja)
                brillo = max(0.0, 1 - (ahora - encendido.get(s, -9)) / 0.4)
                color = (255, 255, 255) if s not in tocando else (180, 230, 255)
                if brillo > 0:
                    color = tuple(int(c * (1 - brillo) + o * brillo) for c, o in zip(color, (80, 200, 255)))
                panel_transparente(cuadro, (x0, y0, x1, y1), color, 0.75)
                cv2.rectangle(cuadro, (x0, y0), (x1, y1), (60, 60, 60), 2)
                rotulos.append((nombre, ((x0 + x1) / 2, y1 - 22), 18, {"centrado": True, "color": (40, 40, 40)}))
            for caja, s, _ in teclado.negras:
                x0, y0, x1, y1 = (int(v) for v in caja)
                activo = s in tocando or ahora - encendido.get(s, -9) < 0.3
                cv2.rectangle(cuadro, (x0, y0), (x1, y1), (90, 160, 230) if activo else (25, 25, 25), -1)
            ayuda = "Baja la punta de un dedo sobre una tecla para tocarla"
        else:
            for i, (nombre, (fx, fy), fr, color, _) in enumerate(TAMBORES):
                c = (int(fx * ancho), int(fy * alto))
                r = int(fr * alto)
                brillo = max(0.0, 1 - (ahora - encendido.get(("t", i), -9)) / 0.3)
                capa = cuadro.copy()
                cv2.circle(capa, c, int(r * (1 + 0.12 * brillo)), color, -1, cv2.LINE_AA)
                cv2.addWeighted(capa, 0.55 + 0.4 * brillo, cuadro, 0.45 - 0.4 * brillo, 0, cuadro)
                cv2.circle(cuadro, c, r, (255, 255, 255), 3 if brillo > 0 else 2, cv2.LINE_AA)
                rotulos.append((nombre, c, 22, {"centrado": True, "negrita": True}))
            ayuda = "Golpea los tambores con los dedos, con un movimiento hacia abajo"

        for clave, pts, _ in manos:
            dibujar_esqueleto(cuadro, pts, (220, 220, 220), 2)
        for p, _ in puntas_vistas:
            cv2.circle(cuadro, tuple(p.astype(int)), 9, (0, 220, 255), -1, cv2.LINE_AA)

        rotulos += barra.dibujar(cuadro, (150, 60, 160))
        rotulos.append((f"{ayuda}   ·   i: cambiar instrumento   ·   q: salir", (20, 70), 18,
                        {"color": (230, 230, 230)}))
        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)

        tecla = cv2.waitKey(1) & 0xFF
        if tecla in (ord("q"), 27):
            break
        if tecla == ord("i"):
            barra.activo = 1 - barra.activo
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
