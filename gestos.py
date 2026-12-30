"""Reconoce gestos de la mano y cuenta los dedos levantados.

Usa el mismo modelo de manos que ya esta descargado; los gestos se deducen
de la posicion de los dedos (no hace falta otro modelo).
Salir: q o Esc.
"""
from collections import deque, Counter

import cv2
import numpy as np

from comun import (DetectorManos, abrir_camara, dibujar_esqueleto, panel_transparente, textos)

PUNTAS, ARTICULACIONES = [8, 12, 16, 20], [6, 10, 14, 18]
COLOR_DEDO = [(60, 200, 255), (80, 220, 120), (255, 170, 60), (220, 110, 255), (90, 120, 255)]


def dedos_levantados(pts):
    """[pulgar, indice, medio, anular, menique] como True/False."""
    tam = np.linalg.norm(pts[0] - pts[9]) + 1e-6
    muneca = pts[0]
    otros = [np.linalg.norm(pts[t] - muneca) > np.linalg.norm(pts[a] - muneca) * 1.08
             for t, a in zip(PUNTAS, ARTICULACIONES)]
    # Pulgar: estirado si la punta se aleja de la base del indice y del menique
    pulgar = (np.linalg.norm(pts[4] - pts[5]) / tam > 0.55 and
              np.linalg.norm(pts[4] - pts[17]) > np.linalg.norm(pts[3] - pts[17]))
    return [pulgar] + otros


def nombrar_gesto(pts, d):
    tam = np.linalg.norm(pts[0] - pts[9]) + 1e-6
    pulgar, indice, medio, anular, menique = d
    if np.linalg.norm(pts[4] - pts[8]) / tam < 0.28 and medio and anular and menique:
        return "OK"
    if not any(d):
        return "Puño"
    if all(d):
        return "Mano abierta"
    if pulgar and not any(d[1:]):
        # Mirar si la punta del pulgar esta arriba o abajo de su base
        if pts[4][1] < pts[2][1] - 0.3 * tam:
            return "Pulgar arriba"
        if pts[4][1] > pts[2][1] + 0.3 * tam:
            return "Pulgar abajo"
        return "Pulgar"
    if indice and medio and not anular and not menique:
        return "Victoria"
    if indice and not medio and not anular and not menique:
        return "Señalando" if pts[8][1] < pts[5][1] else "Señalando abajo"
    if pulgar and indice and menique and not medio and not anular:
        return "Te quiero"
    if indice and menique and not medio and not anular:
        return "Rock"
    if pulgar and menique and not indice and not medio and not anular:
        return "Llámame"
    if pulgar and indice and not medio and not anular and not menique:
        return "Pistola"
    return f"{sum(d)} dedos"


def main():
    camara = abrir_camara()
    detector = DetectorManos()
    historial = {}  # mano -> ultimos gestos, para que el nombre no parpadee
    ventana = "Gestos (q para salir)"
    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        rotulos = []
        total = 0
        manos = detector.detectar(cuadro)
        claves = set()
        for clave, pts, lado in manos:
            claves.add(clave)
            d = dedos_levantados(pts)
            total += sum(d)
            h = historial.setdefault(clave, deque(maxlen=6))
            h.append(nombrar_gesto(pts, d))
            gesto = Counter(h).most_common(1)[0][0]

            dibujar_esqueleto(cuadro, pts, (220, 220, 220), 2)
            for i, (punta, arriba) in enumerate(zip([4] + PUNTAS, d)):
                c = tuple(pts[punta].astype(int))
                cv2.circle(cuadro, c, 12 if arriba else 6, COLOR_DEDO[i], -1 if arriba else 2, cv2.LINE_AA)

            x0, y0 = pts.min(0)
            x1, _ = pts.max(0)
            cx, y = (x0 + x1) / 2, max(y0 - 50, 70)
            panel_transparente(cuadro, (cx - 150, y - 28, cx + 150, y + 28), (30, 30, 30), 0.6)
            rotulos.append((gesto, (cx, y), 34, {"centrado": True, "negrita": True}))
            nombre_lado = "Derecha" if lado == "Right" else "Izquierda"
            rotulos.append((f"{nombre_lado} · {sum(d)} dedos", (cx, y + 44), 20,
                            {"centrado": True, "color": (200, 230, 255)}))
        for clave in list(historial):
            if clave not in claves:
                del historial[clave]

        panel_transparente(cuadro, (0, alto - 70, ancho, alto), (20, 20, 20), 0.55)
        if manos:
            rotulos.append((f"Dedos levantados en total: {total}", (20, alto - 58), 30, {"negrita": True}))
        else:
            rotulos.append(("Muestra una o dos manos a la cámara", (20, alto - 58), 30, {"negrita": True}))
        rotulos.append(("Prueba: pulgar arriba/abajo, victoria, puño, mano abierta, OK, te quiero, rock   ·   q: salir",
                        (20, alto - 24), 18, {"color": (210, 210, 210)}))
        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)
        if cv2.waitKey(1) & 0xFF in (ord("q"), 27):
            break
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
