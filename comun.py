"""Piezas compartidas por los modos: camara, detector de manos, texto con tildes y sonido."""
import os
import sys
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

CARPETA = Path(__file__).parent
MODELO_MANOS = CARPETA / "hand_landmarker.task"
URL_MANOS = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
             "hand_landmarker/float16/latest/hand_landmarker.task")

UNIONES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8),
           (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16),
           (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]


def abrir_camara(ancho=1280, alto=720):
    camara = cv2.VideoCapture(int(sys.argv[1]) if len(sys.argv) > 1 else 0)
    if not camara.isOpened():
        raise SystemExit("No se pudo abrir la camara. Cierra Zoom, Meet u otra app que la use.")
    camara.set(cv2.CAP_PROP_FRAME_WIDTH, ancho)
    camara.set(cv2.CAP_PROP_FRAME_HEIGHT, alto)
    return camara


class DetectorManos:
    """Usa el mismo modelo de manos que ya esta en la carpeta."""

    def __init__(self, num_manos=2):
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        if not MODELO_MANOS.exists():
            print("Descargando el modelo de manos (solo la primera vez)...")
            urllib.request.urlretrieve(URL_MANOS, str(MODELO_MANOS) + ".tmp")
            Path(str(MODELO_MANOS) + ".tmp").replace(MODELO_MANOS)
        self._mp = mp
        opciones = vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_buffer=MODELO_MANOS.read_bytes()),
            running_mode=vision.RunningMode.VIDEO, num_hands=num_manos)
        self._detector = vision.HandLandmarker.create_from_options(opciones)
        self._inicio = time.monotonic()
        self._ultimo = -1

    def detectar(self, cuadro_bgr):
        """Devuelve [(clave, puntos 21x2 en pixeles, 'Right'/'Left'), ...]."""
        alto, ancho = cuadro_bgr.shape[:2]
        ms = max(int((time.monotonic() - self._inicio) * 1000), self._ultimo + 1)
        self._ultimo = ms
        imagen = self._mp.Image(image_format=self._mp.ImageFormat.SRGB,
                                data=cv2.cvtColor(cuadro_bgr, cv2.COLOR_BGR2RGB))
        resultado = self._detector.detect_for_video(imagen, ms)
        manos, vistas = [], set()
        for i, (mano, lado) in enumerate(zip(resultado.hand_landmarks, resultado.handedness)):
            clave = lado[0].category_name
            if clave in vistas:
                clave += str(i)
            vistas.add(clave)
            manos.append((clave, np.array([(p.x * ancho, p.y * alto) for p in mano]),
                          lado[0].category_name))
        return manos

    def cerrar(self):
        self._detector.close()


MODELO_POSTURA = CARPETA / "pose_landmarker_lite.task"
URL_POSTURA = ("https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
               "pose_landmarker_lite/float16/latest/pose_landmarker_lite.task")


class DetectorPostura:
    """33 puntos del cuerpo (hombros, caderas, rodillas, tobillos, munecas...)."""

    def __init__(self):
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        if not MODELO_POSTURA.exists():
            print("Descargando el modelo de postura (solo la primera vez)...")
            urllib.request.urlretrieve(URL_POSTURA, str(MODELO_POSTURA) + ".tmp")
            Path(str(MODELO_POSTURA) + ".tmp").replace(MODELO_POSTURA)
        self._mp = mp
        opciones = vision.PoseLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_buffer=MODELO_POSTURA.read_bytes()),
            running_mode=vision.RunningMode.VIDEO, num_poses=1)
        self._detector = vision.PoseLandmarker.create_from_options(opciones)
        self._inicio = time.monotonic()
        self._ultimo = -1

    def detectar(self, cuadro_bgr):
        """Devuelve (puntos 33x2 en pixeles, visibilidad 33) o None si no ve a nadie."""
        alto, ancho = cuadro_bgr.shape[:2]
        ms = max(int((time.monotonic() - self._inicio) * 1000), self._ultimo + 1)
        self._ultimo = ms
        imagen = self._mp.Image(image_format=self._mp.ImageFormat.SRGB,
                                data=cv2.cvtColor(cuadro_bgr, cv2.COLOR_BGR2RGB))
        resultado = self._detector.detect_for_video(imagen, ms)
        if not resultado.pose_landmarks:
            return None
        marcas = resultado.pose_landmarks[0]
        pts = np.array([(m.x * ancho, m.y * alto) for m in marcas])
        vis = np.array([m.visibility if m.visibility is not None else 1.0 for m in marcas])
        return pts, vis

    def cerrar(self):
        self._detector.close()


def dibujar_esqueleto(img, pts, color=(200, 200, 200), grosor=1):
    for a, b in UNIONES:
        cv2.line(img, tuple(pts[a].astype(int)), tuple(pts[b].astype(int)), color, grosor, cv2.LINE_AA)


class Pellizco:
    """Detecta pulgar+indice juntos con dos umbrales para que no parpadee."""
    ENTRA, SALE = 0.30, 0.45

    def __init__(self):
        self.estado = {}

    def actualizar(self, clave, pts):
        """Devuelve (pellizcando, evento) con evento 'toma', 'suelta' o None."""
        razon = np.linalg.norm(pts[4] - pts[8]) / (np.linalg.norm(pts[0] - pts[9]) + 1e-6)
        antes = self.estado.get(clave, False)
        ahora = razon < (self.SALE if antes else self.ENTRA)
        self.estado[clave] = ahora
        return ahora, ("toma" if ahora and not antes else "suelta" if antes and not ahora else None)


# ---------- Texto con tildes y n (cv2.putText no las dibuja) ----------
_FUENTES = {}


def _fuente(tam, negrita):
    clave = (tam, negrita)
    if clave not in _FUENTES:
        nombre = "C:/Windows/Fonts/segoeuib.ttf" if negrita else "C:/Windows/Fonts/segoeui.ttf"
        try:
            _FUENTES[clave] = ImageFont.truetype(nombre, tam)
        except OSError:
            _FUENTES[clave] = ImageFont.load_default()
    return _FUENTES[clave]


def textos(img, lista):
    """Dibuja varios textos de una vez. Cada uno: (texto, (x, y), tam, opciones).

    opciones (dict, opcional): color=(B,G,R), negrita=True, centrado=True.
    (x, y) es la esquina superior izquierda, o el centro si centrado=True.
    """
    if not lista:
        return
    lienzo = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    dibujo = ImageDraw.Draw(lienzo)
    for item in lista:
        msg, (x, y), tam = item[:3]
        op = item[3] if len(item) > 3 else {}
        fuente = _fuente(int(tam), op.get("negrita", False))
        b, g, r = op.get("color", (255, 255, 255))
        ancla = "mm" if op.get("centrado") else "la"
        dibujo.text((x, y), msg, font=fuente, fill=(r, g, b), anchor=ancla,
                    stroke_width=max(2, int(tam / 12)), stroke_fill=(0, 0, 0))
    img[:] = cv2.cvtColor(np.asarray(lienzo), cv2.COLOR_RGB2BGR)


def panel_transparente(img, caja, color, alfa):
    x0, y0, x1, y1 = (int(v) for v in caja)
    x0, y0 = max(x0, 0), max(y0, 0)
    x1, y1 = min(x1, img.shape[1]), min(y1, img.shape[0])
    if x1 <= x0 or y1 <= y0:
        return
    zona = img[y0:y1, x0:x1]
    zona[:] = cv2.addWeighted(zona, 1 - alfa, np.full_like(zona, color), alfa, 0)


def adentro(caja, p):
    x0, y0, x1, y1 = caja
    return x0 <= p[0] <= x1 and y0 <= p[1] <= y1


def dedos_levantados(pts):
    """[pulgar, indice, medio, anular, menique] como True/False."""
    tam = np.linalg.norm(pts[0] - pts[9]) + 1e-6
    muneca = pts[0]
    otros = [np.linalg.norm(pts[t] - muneca) > np.linalg.norm(pts[a] - muneca) * 1.08
             for t, a in zip((8, 12, 16, 20), (6, 10, 14, 18))]
    # Pulgar: estirado si la punta se aleja de la base del indice y del menique
    pulgar = (np.linalg.norm(pts[4] - pts[5]) / tam > 0.55 and
              np.linalg.norm(pts[4] - pts[17]) > np.linalg.norm(pts[3] - pts[17]))
    return [pulgar] + otros


# ---------- Sonido (sintetizado, sin archivos) ----------
TASA = 44100


def iniciar_sonido(bufer=512):
    """bufer mas chico = menos retraso (256 para tocar ritmo), pero puede cortarse en PCs lentas."""
    os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "1")
    import pygame
    pygame.mixer.pre_init(TASA, -16, 2, bufer)
    pygame.mixer.init()
    pygame.mixer.set_num_channels(32)


def tiempo(segundos):
    return np.arange(int(TASA * segundos)) / TASA


def tono(frecuencia, segundos=1.5, armonicos=((1, 1.0), (2, 0.5), (3, 0.25), (4, 0.12)), caida=2.0):
    t = tiempo(segundos)
    onda = sum(a * np.sin(2 * np.pi * frecuencia * k * t) * np.exp(-t * (caida + 1.5 * k))
               for k, a in armonicos)
    return onda * np.minimum(t / 0.005, 1.0)


def crear_sonido(onda, volumen=0.5):
    """Convierte una onda (numpy, cualquier escala) en un sonido de pygame."""
    import pygame
    onda = np.asarray(onda, np.float64)
    pico = np.abs(onda).max() or 1.0
    datos = (onda / pico * volumen * 32767).astype(np.int16)
    if pygame.mixer.get_init()[2] == 2:
        datos = np.ascontiguousarray(np.column_stack([datos, datos]))
    return pygame.sndarray.make_sound(datos)


def guardar_imagen(img, subcarpeta):
    """Guarda en manos-camara/<subcarpeta>/ y devuelve la ruta."""
    carpeta = CARPETA / subcarpeta
    carpeta.mkdir(exist_ok=True)
    ruta = carpeta / (time.strftime("%Y-%m-%d_%H-%M-%S") + ".png")
    cv2.imencode(".png", img)[1].tofile(str(ruta))  # tofile acepta rutas con tildes
    return ruta


class BarraBotones:
    """Fila de botones arriba de la imagen que se pulsan con el raton."""

    def __init__(self, ventana, nombres, alto=46, tam_texto=18):
        self.nombres, self.alto, self.activo = nombres, alto, 0
        self.tam_texto = tam_texto
        self.cajas = []
        cv2.namedWindow(ventana)
        cv2.setMouseCallback(ventana, self._clic)

    def _clic(self, evento, x, y, *_):
        if evento == cv2.EVENT_LBUTTONDOWN:
            for i, caja in enumerate(self.cajas):
                if adentro(caja, (x, y)):
                    self.activo = i

    def dibujar(self, img, color_activo=(200, 120, 0)):
        ancho_total = img.shape[1]
        n = len(self.nombres)
        ancho = min(170, (ancho_total - 20) // n - 6)
        x = (ancho_total - n * (ancho + 6)) // 2
        self.cajas, lista = [], []
        for i, nombre in enumerate(self.nombres):
            caja = (x, 10, x + ancho, 10 + self.alto)
            self.cajas.append(caja)
            panel_transparente(img, caja, color_activo if i == self.activo else (40, 40, 40), 0.8)
            lista.append((nombre, (x + ancho / 2, 10 + self.alto / 2), self.tam_texto,
                          {"centrado": True, "negrita": i == self.activo}))
            x += ancho + 6
        return lista
