"""Piedra, papel o tijera contra la computadora.

Muestra una mano a la camara: empieza la cuenta "Piedra... papel... tijera... ¡ya!".
Al decir "¡ya!" haz tu jugada: puño = piedra, mano abierta = papel,
indice y medio = tijera. Teclas: r reinicia el marcador, q o Esc sale.
"""
import random
import time
from collections import Counter

import cv2
import numpy as np

from comun import (DetectorManos, abrir_camara, crear_sonido, dedos_levantados, dibujar_esqueleto,
                   iniciar_sonido, panel_transparente, tono, textos)

JUGADAS = ["Piedra", "Papel", "Tijera"]
GANA_A = {"Piedra": "Tijera", "Papel": "Piedra", "Tijera": "Papel"}
PASO = 0.65  # segundos por palabra de la cuenta
CUENTA = ["Piedra...", "papel...", "tijera...", "¡Ya!"]


def leer_jugada(pts):
    d = dedos_levantados(pts)[1:]  # sin el pulgar
    if sum(d) == 0:
        return "Piedra"
    if sum(d) >= 4:
        return "Papel"
    if d[0] and d[1] and not d[2] and not d[3]:
        return "Tijera"
    return None


def icono(img, jugada, centro, tam):
    cx, cy = centro
    if jugada == "Piedra":
        pts = []
        for i in range(14):
            a = 2 * np.pi * i / 14
            r = tam * (0.85 + 0.15 * np.sin(i * 2.7))
            pts.append((cx + r * np.cos(a), cy + r * 0.8 * np.sin(a)))
        poli = np.array(pts, np.int32)
        cv2.fillPoly(img, [poli], (120, 125, 130), cv2.LINE_AA)
        cv2.polylines(img, [poli], True, (60, 60, 60), 4, cv2.LINE_AA)
        cv2.ellipse(img, (int(cx - tam * 0.3), int(cy - tam * 0.3)), (int(tam * 0.25), int(tam * 0.12)),
                    -20, 0, 360, (170, 175, 180), -1, cv2.LINE_AA)
    elif jugada == "Papel":
        w, h = tam * 0.8, tam
        caja = np.array([(cx - w, cy - h), (cx + w * 0.6, cy - h), (cx + w, cy - h * 0.6),
                         (cx + w, cy + h), (cx - w, cy + h)], np.int32)
        cv2.fillPoly(img, [caja], (250, 250, 250), cv2.LINE_AA)
        cv2.polylines(img, [caja], True, (90, 90, 90), 3, cv2.LINE_AA)
        for k in range(5):
            y = int(cy - h * 0.45 + k * h * 0.28)
            cv2.line(img, (int(cx - w * 0.7), y), (int(cx + w * 0.7), y), (200, 170, 140), 3, cv2.LINE_AA)
    else:  # Tijera
        for lado in (-1, 1):
            cv2.line(img, (int(cx), int(cy)), (int(cx + lado * tam * 0.55), int(cy - tam)),
                     (200, 200, 210), int(tam * 0.13), cv2.LINE_AA)
            cv2.circle(img, (int(cx - lado * tam * 0.35), int(cy + tam * 0.6)), int(tam * 0.28),
                       (40, 40, 220), int(tam * 0.1), cv2.LINE_AA)
            cv2.line(img, (int(cx), int(cy)), (int(cx - lado * tam * 0.25), int(cy + tam * 0.35)),
                     (40, 40, 220), int(tam * 0.12), cv2.LINE_AA)
        cv2.circle(img, (int(cx), int(cy)), int(tam * 0.07), (60, 60, 60), -1, cv2.LINE_AA)


def main():
    iniciar_sonido()
    tic = crear_sonido(tono(880, 0.12, caida=20), 0.4)
    ya = crear_sonido(tono(1320, 0.25, caida=10), 0.5)
    gana = crear_sonido(np.concatenate([tono(f, 0.14, caida=8) for f in (523, 659, 784)] + [tono(1046, 0.6, caida=4)]), 0.5)
    pierde = crear_sonido(np.concatenate([tono(f, 0.2, caida=6) for f in (392, 349)] + [tono(262, 0.6, caida=4)]), 0.5)
    empate = crear_sonido(np.concatenate([tono(660, 0.15, caida=8), tono(660, 0.4, caida=6)]), 0.4)

    camara = abrir_camara()
    detector = DetectorManos(num_manos=1)
    ventana = "Piedra, papel o tijera (q para salir)"
    estado, desde = "espera", time.monotonic()
    paso_sonado = -1
    lecturas = []
    tuya = compu = resultado = None
    marcador = [0, 0, 0]  # tu, compu, empates

    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()
        manos = detector.detectar(cuadro)
        jugada_vista = None
        if manos:
            pts = manos[0][1]
            dibujar_esqueleto(cuadro, pts, (220, 220, 220), 2)
            jugada_vista = leer_jugada(pts)

        rotulos = []
        if estado == "espera":
            rotulos.append(("Muestra tu mano para jugar", (ancho / 2, alto / 2), 50,
                            {"centrado": True, "negrita": True}))
            if not manos:
                desde = ahora  # empieza cuando la mano lleva un momento a la vista
            elif ahora - desde > 0.8:
                estado, desde, paso_sonado, lecturas = "cuenta", ahora, -1, []
        elif estado == "cuenta":
            paso = int((ahora - desde) / PASO)
            if paso != paso_sonado and paso < len(CUENTA):
                (ya if paso == len(CUENTA) - 1 else tic).play()
                paso_sonado = paso
            if paso < len(CUENTA):
                rotulos.append((CUENTA[paso], (ancho / 2, alto / 2), 90, {"centrado": True, "negrita": True,
                                "color": (120, 230, 255) if paso == len(CUENTA) - 1 else (255, 255, 255)}))
            if paso == len(CUENTA) - 1 and jugada_vista:
                lecturas.append(jugada_vista)
            if ahora - desde > PASO * len(CUENTA) + 0.15:
                tuya = Counter(lecturas).most_common(1)[0][0] if lecturas else None
                compu = random.choice(JUGADAS)
                if tuya is None:
                    resultado = "No entendí tu jugada"
                elif tuya == compu:
                    resultado, marcador[2] = "¡Empate!", marcador[2] + 1
                    empate.play()
                elif GANA_A[tuya] == compu:
                    resultado, marcador[0] = "¡Ganaste!", marcador[0] + 1
                    gana.play()
                else:
                    resultado, marcador[1] = "Perdiste", marcador[1] + 1
                    pierde.play()
                estado, desde = "resultado", ahora
        else:  # resultado
            panel_transparente(cuadro, (0, 70, ancho, alto - 50), (0, 0, 0), 0.5)
            for x, nombre, jugada in ((ancho * 0.25, "Tú", tuya), (ancho * 0.75, "Computadora", compu)):
                rotulos.append((nombre, (x, 130), 36, {"centrado": True, "negrita": True}))
                if jugada:
                    icono(cuadro, jugada, (x, alto * 0.47), 110)
                    rotulos.append((jugada, (x, alto * 0.47 + 150), 34, {"centrado": True}))
                else:
                    rotulos.append(("?", (x, alto * 0.47), 120, {"centrado": True, "negrita": True}))
            color = {"¡Ganaste!": (120, 255, 120), "Perdiste": (90, 90, 255)}.get(resultado, (120, 230, 255))
            rotulos.append(("vs", (ancho / 2, alto * 0.47), 50, {"centrado": True, "negrita": True}))
            rotulos.append((resultado, (ancho / 2, alto - 110), 60, {"centrado": True, "negrita": True, "color": color}))
            if ahora - desde > 3.0:
                estado, desde = ("cuenta" if manos else "espera"), ahora
                paso_sonado, lecturas = -1, []

        if estado != "resultado" and manos:
            rotulos.append((f"Veo: {jugada_vista or '...'}", (20, alto - 100), 28, {"negrita": True}))
        panel_transparente(cuadro, (0, 0, ancho, 62), (20, 20, 20), 0.6)
        rotulos.append((f"Tú {marcador[0]}  —  {marcador[1]} Computadora      (empates: {marcador[2]})",
                        (ancho / 2, 31), 30, {"centrado": True, "negrita": True}))
        panel_transparente(cuadro, (0, alto - 44, ancho, alto), (20, 20, 20), 0.55)
        rotulos.append(("Puño = piedra   ·   mano abierta = papel   ·   índice y medio = tijera   ·   r: reiniciar   ·   q: salir",
                        (20, alto - 36), 19, {"color": (230, 230, 230)}))
        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)

        tecla = cv2.waitKey(1) & 0xFF
        if tecla in (ord("q"), 27):
            break
        if tecla == ord("r"):
            marcador = [0, 0, 0]
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
