"""Dibuja lineas en el aire con los dedos y tocalas para que suenen.

- Junta pulgar e indice (pellizco) y mueve la mano: dibujas una linea.
- Separa los dedos: la linea queda guardada. Su nota depende de la altura
  (mas arriba = mas aguda). Todas son de la escala pentatonica, asi que
  cualquier combinacion suena armoniosa.
- Pasa la punta del indice por una linea: suena y vibra como una cuerda.
Teclas: c borra todo, z deshace la ultima linea, q o Esc sale.
"""
import colorsys
import math
import sys
import time
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
import pygame
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

CARPETA = Path(__file__).parent
MODELO = CARPETA / "hand_landmarker.task"
URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
       "hand_landmarker/float16/latest/hand_landmarker.task")

UNIONES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8),
           (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16),
           (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]

PELLIZCO_ENTRA = 0.30   # pulgar-indice / tamano de la mano: por debajo empieza a dibujar
PELLIZCO_SALE = 0.45    # por encima deja de dibujar (dos umbrales para que no parpadee)
UMBRAL_TOQUE = 18       # pixeles entre la punta del indice y la linea para que suene
LARGO_MINIMO = 40       # pixeles; trazos mas cortos se descartan

# ---------- Sonido ----------
TASA = 44100
# Pentatonica de Do mayor desde Do3 hasta Do6
SEMITONOS = [o * 12 + s for o in (-1, 0, 1) for s in (0, 2, 4, 7, 9)] + [24]
FRECUENCIAS = [261.63 * 2 ** (s / 12) for s in SEMITONOS]
NOTAS = len(FRECUENCIAS)


def crear_sonido(frecuencia, canales):
    """Tono tipo arpa: armonicos que se apagan, los agudos mas rapido."""
    t = np.arange(int(TASA * 2.5)) / TASA
    onda = sum(a * np.sin(2 * np.pi * frecuencia * k * t) * np.exp(-t * (2.0 + 1.5 * k))
               for k, a in ((1, 1.0), (2, 0.5), (3, 0.25), (4, 0.12)))
    onda *= np.minimum(t / 0.005, 1.0)  # ataque suave, sin "clic"
    datos = (onda / np.abs(onda).max() * 0.45 * 32767).astype(np.int16)
    if canales == 2:
        datos = np.ascontiguousarray(np.column_stack([datos, datos]))
    return pygame.sndarray.make_sound(datos)


def color_nota(nota):
    r, g, b = colorsys.hsv_to_rgb(0.8 * nota / (NOTAS - 1), 0.75, 1.0)
    return int(b * 255), int(g * 255), int(r * 255)  # BGR


def nota_por_altura(y, alto):
    return int(np.clip(round((1 - y / alto) * (NOTAS - 1)), 0, NOTAS - 1))


# ---------- Geometria ----------
def distancia_a_linea(p, pts):
    a, b = pts[:-1], pts[1:]
    ab = b - a
    t = np.clip(((p - a) * ab).sum(1) / ((ab * ab).sum(1) + 1e-9), 0, 1)
    return float(np.min(np.linalg.norm(p - (a + ab * t[:, None]), axis=1)))


def _orient(p, q, r):
    return (q[..., 0] - p[..., 0]) * (r[..., 1] - p[..., 1]) - \
           (q[..., 1] - p[..., 1]) * (r[..., 0] - p[..., 0])


def cruza(p0, p1, pts):
    """True si el movimiento p0->p1 atraviesa la linea (para gestos rapidos)."""
    a, b = pts[:-1], pts[1:]
    return bool(np.any((_orient(a, b, p0) * _orient(a, b, p1) < 0) &
                       (_orient(p0, p1, a) * _orient(p0, p1, b) < 0)))


class Linea:
    def __init__(self, puntos, alto, sonidos):
        self.pts = np.array(puntos, dtype=float)
        self.nota = nota_por_altura(self.pts[:, 1].mean(), alto)
        self.color = color_nota(self.nota)
        self.sonido = sonidos[self.nota]
        self.toque = -10.0
        self.cerca = {}  # mano -> el indice estaba encima en el cuadro anterior

    def tocar(self, x_fraccion):
        self.toque = time.monotonic()
        canal = self.sonido.play()
        if canal:  # paneo: suena mas a la izquierda o derecha segun donde la tocas
            canal.set_volume(min(1.0, 2 * (1 - x_fraccion)), min(1.0, 2 * x_fraccion))

    def dibujar(self, img, ahora):
        t = ahora - self.toque
        pts = self.pts
        grosor = 4
        if t < 1.5 and len(pts) > 2:
            tangente = np.gradient(pts, axis=0)
            normal = np.stack([-tangente[:, 1], tangente[:, 0]], 1)
            normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-9
            s = np.linspace(0, 1, len(pts))
            amp = 14 * math.exp(-t * 3) * np.sin(np.pi * s) * math.sin(2 * np.pi * 11 * t)
            pts = pts + normal * amp[:, None]
            brillo = math.exp(-t * 3)
            if brillo > 0.05:
                claro = tuple(int(c + (255 - c) * 0.6) for c in self.color)
                cv2.polylines(img, [pts.astype(np.int32)], False, claro,
                              grosor + int(10 * brillo), cv2.LINE_AA)
        cv2.polylines(img, [pts.astype(np.int32)], False, self.color, grosor, cv2.LINE_AA)


def texto(img, msg, pos, escala=0.6):
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, escala, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, escala, (255, 255, 255), 1, cv2.LINE_AA)


def main():
    if not MODELO.exists():
        print("Descargando el modelo (solo la primera vez)...")
        urllib.request.urlretrieve(URL, str(MODELO) + ".tmp")
        Path(str(MODELO) + ".tmp").replace(MODELO)

    pygame.mixer.pre_init(TASA, -16, 2, 512)
    pygame.mixer.init()
    pygame.mixer.set_num_channels(32)
    canales = pygame.mixer.get_init()[2]
    sonidos = [crear_sonido(f, canales) for f in FRECUENCIAS]

    opciones = vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_buffer=MODELO.read_bytes()),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=2)

    camara = cv2.VideoCapture(int(sys.argv[1]) if len(sys.argv) > 1 else 0)
    if not camara.isOpened():
        raise SystemExit("No se pudo abrir la camara. Cierra Zoom, Meet u otra app que la use.")
    camara.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    camara.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    lineas = []
    manos = {}  # estado por mano: pellizco, trazo, punto suavizado, punta anterior
    inicio = time.monotonic()
    ultimo = -1
    with vision.HandLandmarker.create_from_options(opciones) as detector:
        while True:
            ok, cuadro = camara.read()
            if not ok:
                break
            cuadro = cv2.flip(cuadro, 1)  # efecto espejo
            alto, ancho = cuadro.shape[:2]
            rgb = cv2.cvtColor(cuadro, cv2.COLOR_BGR2RGB)
            ahora = time.monotonic()
            ms = max(int((ahora - inicio) * 1000), ultimo + 1)
            ultimo = ms
            resultado = detector.detect_for_video(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ms)

            vistas = set()
            for i, (mano, lado) in enumerate(zip(resultado.hand_landmarks, resultado.handedness)):
                clave = lado[0].category_name
                if clave in vistas:
                    clave += str(i)
                vistas.add(clave)
                est = manos.setdefault(clave, {"pellizco": False, "trazo": [],
                                               "suave": None, "prev": None})
                pts = np.array([(p.x * ancho, p.y * alto) for p in mano])

                for a, b in UNIONES:  # esqueleto discreto
                    cv2.line(cuadro, tuple(pts[a].astype(int)), tuple(pts[b].astype(int)),
                             (200, 200, 200), 1, cv2.LINE_AA)

                tam_mano = np.linalg.norm(pts[0] - pts[9]) + 1e-6
                razon = np.linalg.norm(pts[4] - pts[8]) / tam_mano
                antes = est["pellizco"]
                est["pellizco"] = razon < (PELLIZCO_SALE if antes else PELLIZCO_ENTRA)

                if est["pellizco"]:
                    medio = (pts[4] + pts[8]) / 2
                    est["suave"] = medio if est["suave"] is None else 0.5 * est["suave"] + 0.5 * medio
                    if not est["trazo"] or np.linalg.norm(est["suave"] - est["trazo"][-1]) > 4:
                        est["trazo"].append(est["suave"].copy())
                    color = color_nota(nota_por_altura(np.mean([p[1] for p in est["trazo"]]), alto))
                    if len(est["trazo"]) > 1:
                        cv2.polylines(cuadro, [np.array(est["trazo"], np.int32)], False,
                                      color, 4, cv2.LINE_AA)
                    cv2.circle(cuadro, tuple(est["suave"].astype(int)), 10, color, -1, cv2.LINE_AA)
                    est["prev"] = None
                else:
                    if antes:  # acaba de soltar: guardar la linea
                        trazo = est["trazo"]
                        largo = sum(np.linalg.norm(trazo[k + 1] - trazo[k]) for k in range(len(trazo) - 1))
                        if largo >= LARGO_MINIMO:
                            nueva = Linea(trazo, alto, sonidos)
                            nueva.cerca[clave] = True  # no sonar al soltarla
                            lineas.append(nueva)
                        est["trazo"], est["suave"] = [], None

                    punta = pts[8]
                    for linea in lineas:
                        dentro = distancia_a_linea(punta, linea.pts) < UMBRAL_TOQUE
                        estaba = linea.cerca.get(clave, False)
                        atraviesa = est["prev"] is not None and cruza(est["prev"], punta, linea.pts)
                        if not estaba and (dentro or atraviesa):
                            linea.tocar(punta[0] / ancho)
                        linea.cerca[clave] = dentro
                    est["prev"] = punta
                    cv2.circle(cuadro, tuple(punta.astype(int)), 8, (255, 255, 255), 2, cv2.LINE_AA)

            for clave in list(manos):  # manos que salieron de la imagen
                if clave not in vistas:
                    est = manos.pop(clave)
                    if est["pellizco"] and len(est["trazo"]) > 1:
                        lineas.append(Linea(est["trazo"], alto, sonidos))
                    for linea in lineas:
                        linea.cerca.pop(clave, None)

            for linea in lineas:
                linea.dibujar(cuadro, ahora)

            texto(cuadro, "Pellizca (pulgar + indice) para dibujar  |  Toca una linea con el indice", (15, 30))
            texto(cuadro, "c: borrar todo   z: deshacer   q: salir", (15, 58))
            cv2.imshow("Lineas musicales (q para salir)", cuadro)
            tecla = cv2.waitKey(1) & 0xFF
            if tecla in (ord("q"), 27):
                break
            if tecla == ord("c"):
                lineas.clear()
            if tecla == ord("z") and lineas:
                lineas.pop()
    camara.release()
    cv2.destroyAllWindows()
    pygame.mixer.quit()


if __name__ == "__main__":
    main()
