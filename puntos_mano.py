"""Muestra en la camara los 21 puntos de la mano (MediaPipe Hand Landmarker). Salir: q o Esc."""
import sys
import time
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

CARPETA = Path(__file__).parent
MODELO = CARPETA / "hand_landmarker.task"
URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
       "hand_landmarker/float16/latest/hand_landmarker.task")

UNIONES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8),
           (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16),
           (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]
PUNTAS = {4, 8, 12, 16, 20}
AZUL, BLANCO = (232, 115, 26), (255, 255, 255)  # colores en BGR


def dibujar(imagen, mano, etiqueta):
    alto, ancho = imagen.shape[:2]
    pts = [(int(p.x * ancho), int(p.y * alto)) for p in mano]
    for a, b in UNIONES:
        cv2.line(imagen, pts[a], pts[b], AZUL, 3, cv2.LINE_AA)
    for i, (x, y) in enumerate(pts):
        relleno = AZUL if i in PUNTAS or i == 0 else BLANCO
        cv2.circle(imagen, (x, y), 11, relleno, -1, cv2.LINE_AA)
        cv2.circle(imagen, (x, y), 11, AZUL, 2, cv2.LINE_AA)
        color = BLANCO if relleno == AZUL else AZUL
        tam = cv2.getTextSize(str(i), cv2.FONT_HERSHEY_SIMPLEX, 0.4, 1)[0]
        cv2.putText(imagen, str(i), (x - tam[0] // 2, y + tam[1] // 2),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.4, color, 1, cv2.LINE_AA)
    cv2.putText(imagen, etiqueta, (pts[0][0] - 40, pts[0][1] + 40),
                cv2.FONT_HERSHEY_SIMPLEX, 0.8, AZUL, 2, cv2.LINE_AA)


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

    inicio = time.monotonic()
    ultimo = -1
    with vision.HandLandmarker.create_from_options(opciones) as detector:
        while True:
            ok, cuadro = camara.read()
            if not ok:
                break
            cuadro = cv2.flip(cuadro, 1)  # efecto espejo
            rgb = cv2.cvtColor(cuadro, cv2.COLOR_BGR2RGB)
            ms = max(int((time.monotonic() - inicio) * 1000), ultimo + 1)
            ultimo = ms
            resultado = detector.detect_for_video(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ms)
            for mano, lado in zip(resultado.hand_landmarks, resultado.handedness):
                nombre = "Derecha" if lado[0].category_name == "Right" else "Izquierda"
                dibujar(cuadro, mano, nombre)
            cv2.imshow("Puntos de la mano (q para salir)", cuadro)
            if cv2.waitKey(1) & 0xFF in (ord("q"), 27):
                break
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
