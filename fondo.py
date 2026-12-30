"""Cambia el fondo de la camara o te vuelve invisible, sin modelos de IA.

Como funciona: primero guarda una foto del lugar vacio (sin ti). Luego compara
cada imagen con esa foto: lo que cambio eres tu, el resto es fondo.
- Pulsa "Capturar fondo" (o la tecla f), sal de la imagen 3 segundos y vuelve.
- La camara debe quedarse quieta. Si mueves la camara o cambia la luz, captura otra vez.
Teclas: f captura fondo, + / - ajusta la sensibilidad, flechas cambian efecto, q sale.
"""
import time

import cv2
import numpy as np

from comun import BarraBotones, abrir_camara, panel_transparente, textos

EFECTOS = ["Desenfoque", "Playa", "Espacio", "Color", "Invisible", "Silueta", "Capturar fondo"]
CAPTURAR = len(EFECTOS) - 1


def fondo_playa(alto, ancho):
    img = np.zeros((alto, ancho, 3), np.uint8)
    cielo = int(alto * 0.62)
    for y in range(cielo):  # degradado del cielo
        t = y / cielo
        img[y] = (255 - 40 * t, 190 + 30 * t, 110 + 90 * t)
    cv2.circle(img, (int(ancho * 0.8), int(alto * 0.2)), int(alto * 0.09), (60, 220, 255), -1, cv2.LINE_AA)
    img[cielo:int(alto * 0.75)] = (190, 140, 30)  # mar
    for x in range(0, ancho, 40):
        cv2.ellipse(img, (x + 20, cielo + 15), (18, 4), 0, 0, 180, (230, 200, 120), 2, cv2.LINE_AA)
    img[int(alto * 0.75):] = (140, 205, 235)  # arena
    for cx, cy in ((0.12, 0.3), (0.35, 0.18), (0.55, 0.32)):  # nubes
        for dx, r in ((-40, 30), (0, 42), (40, 30)):
            cv2.circle(img, (int(ancho * cx) + dx, int(alto * cy)), r, (255, 255, 255), -1, cv2.LINE_AA)
    return img


def fondo_espacio(alto, ancho):
    rng = np.random.default_rng(7)
    img = np.zeros((alto, ancho, 3), np.uint8)
    for y in range(alto):
        img[y] = (40 + 30 * y / alto, 10, 20 + 20 * y / alto)
    for _ in range(500):
        x, y = rng.integers(0, ancho), rng.integers(0, alto)
        b = int(rng.integers(120, 256))
        cv2.circle(img, (int(x), int(y)), int(rng.integers(1, 3)), (b, b, b), -1, cv2.LINE_AA)
    cv2.circle(img, (int(ancho * 0.18), int(alto * 0.75)), int(alto * 0.16), (90, 140, 230), -1, cv2.LINE_AA)
    cv2.ellipse(img, (int(ancho * 0.18), int(alto * 0.75)), (int(alto * 0.28), int(alto * 0.05)),
                -15, 0, 360, (180, 210, 240), 3, cv2.LINE_AA)
    cv2.circle(img, (int(ancho * 0.85), int(alto * 0.22)), int(alto * 0.07), (200, 200, 210), -1, cv2.LINE_AA)
    return img


def calcular_mascara(cuadro, fondo, umbral):
    """1 donde hay persona, 0 donde es fondo, con bordes suaves."""
    alto, ancho = cuadro.shape[:2]
    cuadro = cv2.resize(cuadro, (ancho // 2, alto // 2))  # media resolucion: mas rapido
    fondo = cv2.resize(fondo, (ancho // 2, alto // 2))
    a = cv2.GaussianBlur(cuadro, (5, 5), 0).astype(np.int16)
    b = cv2.GaussianBlur(fondo, (5, 5), 0).astype(np.int16)
    diferencia = np.abs(a - b).max(axis=2).astype(np.uint8)
    _, mascara = cv2.threshold(diferencia, umbral, 255, cv2.THRESH_BINARY)
    nucleo = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    mascara = cv2.morphologyEx(mascara, cv2.MORPH_OPEN, nucleo)
    mascara = cv2.morphologyEx(mascara, cv2.MORPH_CLOSE, nucleo, iterations=3)
    # quedarse solo con manchas grandes (quita ruido)
    n, etiquetas, stats, _ = cv2.connectedComponentsWithStats(mascara)
    minimo = cuadro.shape[0] * cuadro.shape[1] * 0.01
    grandes = np.zeros_like(mascara)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] > minimo:
            grandes[etiquetas == i] = 255
    # rellenar huecos dentro de la persona
    contornos, _ = cv2.findContours(grandes, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(grandes, contornos, -1, 255, -1)
    suave = cv2.GaussianBlur(grandes, (11, 11), 0)
    suave = cv2.resize(suave, (ancho, alto), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255
    return suave[..., None]


def main():
    camara = abrir_camara()
    ventana = "Fondo magico (q para salir)"
    barra = BarraBotones(ventana, EFECTOS)
    efecto_previo = 0
    fondo = None
    captura_en = None  # momento en que se tomara la foto del fondo
    umbral = 28
    paisajes = {}
    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()

        if barra.activo == CAPTURAR:  # el boton "Capturar fondo" no es un efecto
            captura_en = ahora + 3
            barra.activo = efecto_previo
        efecto_previo = barra.activo

        salida = cuadro.copy()
        rotulos = []
        if captura_en is not None:
            faltan = captura_en - ahora
            if faltan <= 0:
                fondo = cuadro.copy()
                captura_en = None
            else:
                panel_transparente(salida, (0, 0, ancho, alto), (0, 0, 0), 0.35)
                rotulos.append((f"Sal de la imagen... {int(faltan) + 1}", (ancho / 2, alto / 2), 60,
                                {"centrado": True, "negrita": True}))
        elif fondo is not None:
            m = calcular_mascara(cuadro, fondo, umbral)
            efecto = EFECTOS[barra.activo]
            if efecto == "Desenfoque":
                detras = cv2.GaussianBlur(cuadro, (55, 55), 0)
            elif efecto == "Playa":
                detras = paisajes.setdefault(("p", alto, ancho), fondo_playa(alto, ancho))
            elif efecto == "Espacio":
                detras = paisajes.setdefault(("e", alto, ancho), fondo_espacio(alto, ancho))
            elif efecto == "Color":
                detras = np.full_like(cuadro, (60, 200, 60))
            elif efecto == "Invisible":
                detras = fondo  # donde estas tu se ve el lugar vacio
            else:  # Silueta
                detras = np.full_like(cuadro, (30, 30, 30))
                cuadro = np.full_like(cuadro, (0, 200, 255))
            salida = (cuadro * m + detras * (1 - m)).astype(np.uint8)
        else:
            panel_transparente(salida, (0, alto / 2 - 70, ancho, alto / 2 + 70), (0, 0, 0), 0.55)
            rotulos.append(("Primero pulsa \"Capturar fondo\" (o la tecla f)", (ancho / 2, alto / 2 - 25), 36,
                            {"centrado": True, "negrita": True}))
            rotulos.append(("Tendrás 3 segundos para salir de la imagen. La cámara debe quedarse quieta.",
                            (ancho / 2, alto / 2 + 28), 22, {"centrado": True}))

        rotulos += barra.dibujar(salida, (0, 140, 60))
        panel_transparente(salida, (0, alto - 44, ancho, alto), (20, 20, 20), 0.55)
        rotulos.append((f"Sensibilidad: {umbral} (+ / -)   ·   Si cambia la luz o mueves la cámara, captura el fondo otra vez   ·   q: salir",
                        (20, alto - 36), 19, {"color": (220, 220, 220)}))
        textos(salida, rotulos)
        cv2.imshow(ventana, salida)

        tecla = cv2.waitKeyEx(1)
        if tecla in (ord("q"), 27):
            break
        if tecla == ord("f"):
            captura_en = ahora + 3
        if tecla in (ord("+"), ord("=")):
            umbral = min(umbral + 3, 120)
        if tecla in (ord("-"), ord("_")):
            umbral = max(umbral - 3, 5)
        if tecla == 2555904:
            barra.activo = (barra.activo + 1) % CAPTURAR
        if tecla == 2424832:
            barra.activo = (barra.activo - 1) % CAPTURAR
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
