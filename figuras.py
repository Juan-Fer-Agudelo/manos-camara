"""Menu de figuras en la camara: tomalas con la mano y ponlas donde quieras.

- Deja el indice sobre el boton "Figuras" (o pellizca sobre el) para abrir el menu.
- Pellizca (pulgar + indice) una figura del menu para tomarla; separa los dedos para soltarla.
- Pellizca una figura ya puesta para moverla.
- Pellizca la misma figura con las dos manos y separa/junta/gira las manos: cambia tamano y giro.
- Arrastrala a la papelera (abajo) para borrarla.
Teclas: m abre/cierra el menu, z quita la ultima, c borra todo, q o Esc sale.
"""
import math
import sys
import time
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

CARPETA = Path(__file__).parent
MODELO = CARPETA / "hand_landmarker.task"
URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
       "hand_landmarker/float16/latest/hand_landmarker.task")

UNIONES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8),
           (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16),
           (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]
PELLIZCO_ENTRA, PELLIZCO_SALE = 0.30, 0.45
ESPERA_BOTON = 0.7  # segundos con el indice encima del boton para abrir el menu

# ---------- Colores (BGR) ----------
ROJO, AZUL, AMARILLO, VERDE = (60, 60, 225), (225, 130, 40), (40, 205, 250), (70, 175, 60)
VERDE_OSC, CAFE, BEIGE, NARANJA = (50, 125, 40), (40, 75, 130), (165, 210, 235), (30, 140, 250)
ROSA, MORADO, BLANCO, CELESTE = (175, 110, 240), (190, 70, 140), (250, 250, 250), (250, 215, 140)
NEGRO, GRIS, BORDE = (35, 35, 35), (150, 150, 150), (30, 30, 30)


# ---------- Figuras: primitivas en coordenadas de -1 a 1 ----------
def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def regular(n, r=1.0, inicio=-90):
    return [(r * math.cos(math.radians(inicio + 360 * i / n)),
             r * math.sin(math.radians(inicio + 360 * i / n))) for i in range(n)]


def estrella():
    return [((1.0 if i % 2 == 0 else 0.45) * math.cos(math.radians(-90 + 36 * i)),
             (1.0 if i % 2 == 0 else 0.45) * math.sin(math.radians(-90 + 36 * i))) for i in range(10)]


def corazon():
    pts = []
    for t in np.linspace(0, 2 * np.pi, 60, endpoint=False):
        x = 16 * math.sin(t) ** 3
        y = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
        pts.append((x / 17, (y + 2) / 17))
    return pts


def rayos_sol():
    prims = []
    for i in range(8):
        a = math.radians(45 * i)
        punta = (math.cos(a), math.sin(a))
        izq = (0.62 * math.cos(a - 0.22), 0.62 * math.sin(a - 0.22))
        der = (0.62 * math.cos(a + 0.22), 0.62 * math.sin(a + 0.22))
        prims.append(("p", [izq, punta, der], NARANJA))
    return prims


FIGURAS = {
    "Circulo": [("c", (0, 0), 1.0, AZUL)],
    "Cuadrado": [("p", rect(-0.85, -0.85, 0.85, 0.85), ROJO)],
    "Triangulo": [("p", [(0, -1), (0.95, 0.75), (-0.95, 0.75)], VERDE)],
    "Estrella": [("p", estrella(), AMARILLO)],
    "Hexagono": [("p", regular(6, 1.0, 0), MORADO)],
    "Corazon": [("p", corazon(), ROJO)],
    "Arbol": [("p", rect(-0.15, 0.25, 0.15, 1.0), CAFE),
              ("c", (-0.35, 0.0), 0.42, VERDE_OSC), ("c", (0.35, 0.0), 0.42, VERDE_OSC),
              ("c", (0, -0.4), 0.5, VERDE)],
    "Casa": [("p", rect(-0.7, -0.1, 0.7, 1.0), BEIGE),
             ("p", [(-0.9, -0.1), (0, -0.95), (0.9, -0.1)], ROJO),
             ("p", rect(-0.18, 0.45, 0.18, 1.0), CAFE),
             ("p", rect(0.3, 0.15, 0.58, 0.42), CELESTE),
             ("p", rect(-0.58, 0.15, -0.3, 0.42), CELESTE)],
    "Carro": [("p", [(-0.55, 0.0), (-0.35, -0.42), (0.38, -0.42), (0.62, 0.0)], ROJO),
              ("p", [(-0.42, -0.04), (-0.28, -0.34), (-0.03, -0.34), (-0.03, -0.04)], CELESTE),
              ("p", [(0.05, -0.04), (0.05, -0.34), (0.32, -0.34), (0.5, -0.04)], CELESTE),
              ("p", rect(-1.0, -0.02, 1.0, 0.45), ROJO),
              ("c", (-0.55, 0.48), 0.24, NEGRO), ("c", (0.55, 0.48), 0.24, NEGRO),
              ("c", (-0.55, 0.48), 0.1, GRIS), ("c", (0.55, 0.48), 0.1, GRIS)],
    "Sol": rayos_sol() + [("c", (0, 0), 0.55, AMARILLO)],
    "Nube": [("c", (-0.5, 0.15), 0.35, BLANCO), ("c", (0.5, 0.15), 0.35, BLANCO),
             ("c", (0, -0.1), 0.5, BLANCO), ("p", rect(-0.5, 0.1, 0.5, 0.5), BLANCO)],
    "Flor": [("p", rect(-0.06, -0.1, 0.06, 1.0), VERDE),
             ("p", [(0.0, 0.55), (0.5, 0.3), (0.45, 0.5)], VERDE)]
            + [("c", (0.33 * math.cos(math.radians(72 * i - 90)),
                      -0.35 + 0.33 * math.sin(math.radians(72 * i - 90))), 0.24, ROSA) for i in range(5)]
            + [("c", (0, -0.35), 0.18, AMARILLO)],
}
NOMBRES = list(FIGURAS)
SILUETA = {"Nube"}


def dibujar_figura(img, nombre, centro, tam, angulo=0.0):
    cos, sin = math.cos(angulo), math.sin(angulo)
    grosor = max(1, int(tam / 28))

    def transformar(x, y):
        return centro[0] + tam * (x * cos - y * sin), centro[1] + tam * (x * sin + y * cos)

    # Las figuras "silueta" dibujan primero todos los bordes y luego todos los rellenos,
    # asi no se ven lineas por dentro (la nube parece una sola forma)
    pasadas = ("borde", "relleno") if nombre in SILUETA else ("ambos",)
    for pasada in pasadas:
        for prim in FIGURAS[nombre]:
            color = prim[2] if prim[0] == "p" else prim[3]
            g = grosor * 2 if pasada == "borde" else grosor
            if prim[0] == "p":
                pts = np.array([transformar(x, y) for x, y in prim[1]], np.int32)
                if pasada != "borde":
                    cv2.fillPoly(img, [pts], color, cv2.LINE_AA)
                if pasada != "relleno":
                    cv2.polylines(img, [pts], True, BORDE, g, cv2.LINE_AA)
            else:
                c = tuple(int(v) for v in transformar(*prim[1]))
                r = max(1, int(prim[2] * tam))
                if pasada != "borde":
                    cv2.circle(img, c, r, color, -1, cv2.LINE_AA)
                if pasada != "relleno":
                    cv2.circle(img, c, r, BORDE, g, cv2.LINE_AA)


class Figura:
    def __init__(self, nombre, centro, tam=70.0):
        self.nombre = nombre
        self.centro = np.array(centro, float)
        self.tam = tam
        self.angulo = 0.0
        self.agarres = {}  # mano -> distancia entre el cursor y el centro
        self.base = None   # estado al empezar a escalar/girar con dos manos

    def contiene(self, p):
        return np.linalg.norm(p - self.centro) < self.tam * 1.05


def adentro(caja, p):
    x0, y0, x1, y1 = caja
    return x0 <= p[0] <= x1 and y0 <= p[1] <= y1


def panel_transparente(img, caja, color, alfa):
    x0, y0, x1, y1 = (int(v) for v in caja)
    capa = img.copy()
    cv2.rectangle(capa, (x0, y0), (x1, y1), color, -1)
    cv2.addWeighted(capa, alfa, img, 1 - alfa, 0, img)


def texto(img, msg, pos, escala=0.6, centrado=False, grosor=1):
    if centrado:
        ancho = cv2.getTextSize(msg, cv2.FONT_HERSHEY_SIMPLEX, escala, grosor)[0][0]
        pos = (int(pos[0] - ancho / 2), int(pos[1]))
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, escala, (0, 0, 0), grosor + 3, cv2.LINE_AA)
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, escala, (255, 255, 255), grosor, cv2.LINE_AA)


def celdas_menu(ancho, alto, columnas=4, filas=3, celda=135, espacio=14):
    total_x = columnas * celda + (columnas - 1) * espacio
    total_y = filas * celda + (filas - 1) * espacio
    x0, y0 = (ancho - total_x) / 2, (alto - total_y) / 2 + 20
    cajas = []
    for i in range(len(NOMBRES)):
        f, c = divmod(i, columnas)
        cx, cy = x0 + c * (celda + espacio), y0 + f * (celda + espacio)
        cajas.append((cx, cy, cx + celda, cy + celda))
    panel = (x0 - 24, y0 - 60, x0 + total_x + 24, y0 + total_y + 24)
    return cajas, panel


def main():
    if not MODELO.exists():
        print("Descargando el modelo (solo la primera vez)...")
        urllib.request.urlretrieve(URL, str(MODELO) + ".tmp")
        Path(str(MODELO) + ".tmp").replace(MODELO)

    opciones = vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_buffer=MODELO.read_bytes()),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=2)

    camara = cv2.VideoCapture(int(sys.argv[1]) if len(sys.argv) > 1 else 0)
    if not camara.isOpened():
        raise SystemExit("No se pudo abrir la camara. Cierra Zoom, Meet u otra app que la use.")
    camara.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    camara.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    figuras = []
    manos = {}  # mano -> {"pellizco": bool, "cursor": punto suavizado}
    menu_abierto = False
    espera_desde, bloqueo_boton = None, False
    inicio = time.monotonic()
    ultimo = -1

    def soltar(clave):
        for f in list(figuras):
            if clave not in f.agarres:
                continue
            del f.agarres[clave]
            f.base = None
            if not f.agarres and adentro(papelera, f.centro):
                figuras.remove(f)
            for otra in f.agarres:  # queda una mano: recalcular su distancia al centro
                if otra in manos:
                    f.agarres[otra] = f.centro - manos[otra]["cursor"]

    with vision.HandLandmarker.create_from_options(opciones) as detector:
        while True:
            ok, cuadro = camara.read()
            if not ok:
                break
            cuadro = cv2.flip(cuadro, 1)
            alto, ancho = cuadro.shape[:2]
            ahora = time.monotonic()
            ms = max(int((ahora - inicio) * 1000), ultimo + 1)
            ultimo = ms
            resultado = detector.detect_for_video(
                mp.Image(image_format=mp.ImageFormat.SRGB,
                         data=cv2.cvtColor(cuadro, cv2.COLOR_BGR2RGB)), ms)

            boton = (ancho / 2 - 100, 12, ancho / 2 + 100, 62)
            papelera = (ancho / 2 - 90, alto - 80, ancho / 2 + 90, alto - 10)
            cajas, panel = celdas_menu(ancho, alto)

            # --- Leer manos y detectar cuando empieza/termina el pellizco ---
            eventos, vistas = [], set()
            for i, (mano, lado) in enumerate(zip(resultado.hand_landmarks, resultado.handedness)):
                clave = lado[0].category_name
                if clave in vistas:
                    clave += str(i)
                vistas.add(clave)
                pts = np.array([(p.x * ancho, p.y * alto) for p in mano])
                est = manos.setdefault(clave, {"pellizco": False, "cursor": pts[8].copy()})
                est["cursor"] = 0.5 * est["cursor"] + 0.5 * pts[8]
                razon = np.linalg.norm(pts[4] - pts[8]) / (np.linalg.norm(pts[0] - pts[9]) + 1e-6)
                antes = est["pellizco"]
                est["pellizco"] = razon < (PELLIZCO_SALE if antes else PELLIZCO_ENTRA)
                if est["pellizco"] and not antes:
                    eventos.append(("toma", clave))
                elif antes and not est["pellizco"]:
                    eventos.append(("suelta", clave))
                for a, b in UNIONES:
                    cv2.line(cuadro, tuple(pts[a].astype(int)), tuple(pts[b].astype(int)),
                             (200, 200, 200), 1, cv2.LINE_AA)
            for clave in list(manos):
                if clave not in vistas:
                    soltar(clave)
                    del manos[clave]

            for tipo, clave in eventos:
                c = manos[clave]["cursor"]
                if tipo == "suelta":
                    soltar(clave)
                elif adentro(boton, c):
                    menu_abierto, bloqueo_boton = not menu_abierto, True
                elif menu_abierto:
                    elegida = next((k for k, caja in enumerate(cajas) if adentro(caja, c)), None)
                    if elegida is not None:
                        nueva = Figura(NOMBRES[elegida], c)
                        nueva.agarres[clave] = np.zeros(2)
                        figuras.append(nueva)
                        menu_abierto = False
                    elif not adentro(panel, c):
                        menu_abierto = False
                else:
                    for f in reversed(figuras):
                        if f.contiene(c):
                            f.agarres[clave] = f.centro - c
                            f.base = None
                            figuras.remove(f)
                            figuras.append(f)  # la tomada queda encima
                            break

            # --- Boton del menu: mantener el indice encima ---
            libres = [e["cursor"] for e in manos.values() if not e["pellizco"]]
            progreso = 0.0
            if any(adentro(boton, c) for c in libres):
                if not bloqueo_boton:
                    espera_desde = espera_desde or ahora
                    progreso = (ahora - espera_desde) / ESPERA_BOTON
                    if progreso >= 1:
                        menu_abierto, bloqueo_boton, espera_desde = not menu_abierto, True, None
            else:
                espera_desde = None
                if not any(adentro(boton, e["cursor"]) for e in manos.values()):
                    bloqueo_boton = False

            # --- Mover, escalar y girar las figuras tomadas ---
            for f in figuras:
                ks = [k for k in f.agarres if k in manos]
                if len(ks) == 1:
                    f.centro = manos[ks[0]]["cursor"] + f.agarres[ks[0]]
                elif len(ks) >= 2:
                    a, b = manos[ks[0]]["cursor"], manos[ks[1]]["cursor"]
                    d = max(np.linalg.norm(b - a), 1.0)
                    ang = math.atan2(b[1] - a[1], b[0] - a[0])
                    medio = (a + b) / 2
                    if f.base is None:
                        f.base = (d, ang, f.tam, f.angulo, medio, f.centro.copy())
                    d0, ang0, t0, a0, m0, c0 = f.base
                    f.tam = float(np.clip(t0 * d / d0, 20, 350))
                    f.angulo = a0 + (ang - ang0)
                    f.centro = c0 + (medio - m0)

            # --- Dibujar ---
            hay_tomada = any(f.agarres for f in figuras)
            sobre_papelera = any(f.agarres and adentro(papelera, f.centro) for f in figuras)
            if hay_tomada:
                panel_transparente(cuadro, papelera, (40, 40, 200) if sobre_papelera else (60, 60, 60), 0.7)
                texto(cuadro, "Papelera", ((papelera[0] + papelera[2]) / 2, papelera[1] + 44),
                      0.8, centrado=True, grosor=2)

            for f in figuras:
                dibujar_figura(cuadro, f.nombre, f.centro, f.tam, f.angulo)
                if f.agarres:
                    cv2.circle(cuadro, tuple(f.centro.astype(int)), int(f.tam * 1.15),
                               (255, 255, 255), 2, cv2.LINE_AA)

            if menu_abierto:
                panel_transparente(cuadro, panel, (25, 25, 30), 0.78)
                texto(cuadro, "Pellizca una figura para tomarla",
                      ((panel[0] + panel[2]) / 2, panel[1] + 38), 0.75, centrado=True, grosor=2)
                for nombre, caja in zip(NOMBRES, cajas):
                    encima = any(adentro(caja, e["cursor"]) for e in manos.values())
                    x0, y0, x1, y1 = (int(v) for v in caja)
                    cv2.rectangle(cuadro, (x0, y0), (x1, y1),
                                  (90, 90, 105) if encima else (55, 55, 65), -1)
                    if encima:
                        cv2.rectangle(cuadro, (x0, y0), (x1, y1), (255, 255, 255), 2)
                    dibujar_figura(cuadro, nombre, ((x0 + x1) / 2, y0 + 58), 40)
                    texto(cuadro, nombre, ((x0 + x1) / 2, y1 - 12), 0.5, centrado=True)

            panel_transparente(cuadro, boton, (60, 140, 0) if not menu_abierto else (40, 40, 160), 0.85)
            if progreso > 0:
                x0, y0, x1, y1 = boton
                cv2.rectangle(cuadro, (int(x0), int(y1) - 6),
                              (int(x0 + (x1 - x0) * min(progreso, 1)), int(y1)), (255, 255, 255), -1)
            texto(cuadro, "Cerrar" if menu_abierto else "Figuras",
                  ((boton[0] + boton[2]) / 2, boton[1] + 34), 0.8, centrado=True, grosor=2)

            for e in manos.values():
                c = tuple(e["cursor"].astype(int))
                if e["pellizco"]:
                    cv2.circle(cuadro, c, 10, (255, 255, 255), -1, cv2.LINE_AA)
                cv2.circle(cuadro, c, 10, (255, 255, 255), 2, cv2.LINE_AA)

            texto(cuadro, "Pellizca para tomar y mover  |  dos manos: tamano y giro", (15, alto - 42), 0.55)
            texto(cuadro, "m: menu   z: quitar ultima   c: borrar todo   q: salir", (15, alto - 16), 0.55)

            cv2.imshow("Figuras (q para salir)", cuadro)
            tecla = cv2.waitKey(1) & 0xFF
            if tecla in (ord("q"), 27):
                break
            if tecla == ord("m"):
                menu_abierto = not menu_abierto
            if tecla == ord("c"):
                figuras.clear()
            if tecla == ord("z") and figuras:
                figuras.pop()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
