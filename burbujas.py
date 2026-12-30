"""Juego: revienta burbujas con las puntas de los dedos.

- Toca la burbuja "JUGAR" para empezar. Tienes 45 segundos.
- Burbuja normal: +1. Dorada: +5. Bomba (negra): -5.
- Mientras mas rapido revientes seguidas, mas combo.
El record se guarda en record_burbujas.txt. Salir: q o Esc.
"""
import math
import random
import time

import cv2
import numpy as np

from comun import (CARPETA, DetectorManos, abrir_camara, crear_sonido, dibujar_esqueleto,
                   iniciar_sonido, panel_transparente, tiempo, tono, textos)

DURACION = 45
PUNTAS = (4, 8, 12, 16, 20)
ARCHIVO_RECORD = CARPETA / "record_burbujas.txt"
COLORES = [(255, 180, 80), (120, 220, 120), (220, 140, 255), (90, 200, 255), (255, 120, 180), (120, 255, 255)]


class Burbuja:
    def __init__(self, ancho, alto, nivel):
        r = random.random()
        self.tipo = "bomba" if r < 0.08 + 0.04 * nivel else "dorada" if r < 0.16 + 0.04 * nivel else "normal"
        self.r = random.uniform(28, 60) if self.tipo == "normal" else 38
        self.x = random.uniform(self.r + 10, ancho - self.r - 10)
        self.y = alto + self.r
        self.vy = random.uniform(110, 190) * (1 + 0.5 * nivel)
        self.fase = random.uniform(0, 6.28)
        self.color = random.choice(COLORES)

    def mover(self, dt, t):
        self.y -= self.vy * dt
        self.x += math.sin(t * 2 + self.fase) * 40 * dt


class Particula:
    def __init__(self, x, y, color):
        ang = random.uniform(0, 6.28)
        vel = random.uniform(150, 380)
        self.x, self.y = x, y
        self.vx, self.vy = math.cos(ang) * vel, math.sin(ang) * vel
        self.color, self.vida = color, 0.5


def dibujar_burbuja(img, b):
    x, y, r = int(b.x), int(b.y), int(b.r)
    if b.tipo == "bomba":
        cv2.circle(img, (x, y), r, (30, 30, 30), -1, cv2.LINE_AA)
        cv2.circle(img, (x, y), r, (0, 0, 220), 3, cv2.LINE_AA)
        cv2.line(img, (x + r // 2, y - r + 4), (x + r, y - r - 12), (60, 120, 160), 4, cv2.LINE_AA)
        cv2.circle(img, (x + r, y - r - 14), 6, (0, 180, 255), -1, cv2.LINE_AA)
        return
    color = (40, 200, 250) if b.tipo == "dorada" else b.color
    x0, y0 = max(x - r, 0), max(y - r, 0)
    x1, y1 = min(x + r + 1, img.shape[1]), min(y + r + 1, img.shape[0])
    if x1 > x0 and y1 > y0:  # relleno transparente solo en la zona de la burbuja
        zona = img[y0:y1, x0:x1]
        capa = zona.copy()
        cv2.circle(capa, (x - x0, y - y0), r, color, -1, cv2.LINE_AA)
        zona[:] = cv2.addWeighted(capa, 0.35 if b.tipo == "normal" else 0.7, zona,
                                  0.65 if b.tipo == "normal" else 0.3, 0)
    cv2.circle(img, (x, y), r, color, 3, cv2.LINE_AA)
    cv2.ellipse(img, (x - r // 3, y - r // 3), (r // 4, r // 7), -40, 0, 360, (255, 255, 255), -1, cv2.LINE_AA)


def leer_record():
    try:
        return int(ARCHIVO_RECORD.read_text().strip())
    except (OSError, ValueError):
        return 0


def main():
    iniciar_sonido()
    pops = [crear_sonido(np.sin(2 * np.pi * np.cumsum(f * (1 + 2 * np.exp(-tiempo(0.12) * 60))) / 44100)
                         * np.exp(-tiempo(0.12) * 30), 0.5) for f in (500, 650, 800, 1000)]
    son_dorada = crear_sonido(np.concatenate([tono(1046, 0.12, caida=8), tono(1568, 0.5, caida=6)]), 0.5)
    t = tiempo(0.6)
    son_bomba = crear_sonido(np.random.default_rng(1).normal(0, 1, len(t)) * np.exp(-t * 7)
                             + np.sin(2 * np.pi * np.cumsum(60 + 80 * np.exp(-t * 15)) / 44100) * np.exp(-t * 5), 0.7)
    son_fin = crear_sonido(np.concatenate([tono(f, 0.18, caida=6) for f in (784, 659, 523)]), 0.5)

    camara = abrir_camara()
    detector = DetectorManos()
    ventana = "Burbujas (q para salir)"
    estado = "inicio"
    burbujas, particulas, textos_flotantes = [], [], []
    puntos = combo = 0
    ultimo_pop = fin_en = inicio_juego = 0.0
    proxima = 0.0
    record = leer_record()
    nuevo_record = False
    antes = time.monotonic()

    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()
        dt = min(ahora - antes, 0.1)
        antes = ahora

        manos = detector.detectar(cuadro)
        puntas = [pts[i] for _, pts, _ in manos for i in PUNTAS]
        for _, pts, _ in manos:
            dibujar_esqueleto(cuadro, pts, (220, 220, 220), 2)

        rotulos = []
        boton = (ancho / 2, alto / 2 + 40, 90)  # burbuja grande para empezar
        if estado in ("inicio", "fin"):
            listo = estado == "inicio" or ahora - fin_en > 1.5
            panel_transparente(cuadro, (0, 0, ancho, alto), (0, 0, 0), 0.35)
            if estado == "inicio":
                rotulos.append(("Burbujas", (ancho / 2, alto / 2 - 150), 70, {"centrado": True, "negrita": True}))
                rotulos.append(("Revienta burbujas con los dedos. Doradas +5, bombas −5.",
                                (ancho / 2, alto / 2 - 85), 26, {"centrado": True}))
            else:
                rotulos.append((f"¡{puntos} puntos!", (ancho / 2, alto / 2 - 150), 70,
                                {"centrado": True, "negrita": True, "color": (120, 230, 255)}))
                rotulos.append(("¡Nuevo récord!" if nuevo_record else f"Récord: {record}",
                                (ancho / 2, alto / 2 - 85), 30, {"centrado": True}))
            if listo:
                b = Burbuja(ancho, alto, 0)
                b.x, b.y, b.r, b.tipo, b.color = boton[0], boton[1] + 6 * math.sin(ahora * 3), boton[2], "normal", (120, 220, 255)
                dibujar_burbuja(cuadro, b)
                rotulos.append(("JUGAR" if estado == "inicio" else "OTRA VEZ", (b.x, b.y), 32,
                                {"centrado": True, "negrita": True}))
                if any(np.linalg.norm(p - (b.x, b.y)) < b.r for p in puntas):
                    pops[0].play()
                    estado, puntos, combo = "jugando", 0, 0
                    burbujas.clear()
                    inicio_juego, proxima, nuevo_record = ahora, ahora, False
        else:
            transcurrido = ahora - inicio_juego
            nivel = transcurrido / DURACION
            if ahora >= proxima:
                burbujas.append(Burbuja(ancho, alto, nivel))
                proxima = ahora + max(0.25, 0.8 - 0.5 * nivel) * random.uniform(0.6, 1.3)
            for b in list(burbujas):
                b.mover(dt, ahora)
                if b.y < -b.r:
                    burbujas.remove(b)
                    continue
                if any(np.linalg.norm(p - (b.x, b.y)) < b.r + 8 for p in puntas):
                    burbujas.remove(b)
                    if b.tipo == "bomba":
                        puntos, combo = max(0, puntos - 5), 0
                        son_bomba.play()
                        textos_flotantes.append(["−5", b.x, b.y, 1.0, (80, 80, 255)])
                        colores = [(0, 0, 255), (0, 160, 255), (40, 40, 40)]
                    else:
                        combo = combo + 1 if ahora - ultimo_pop < 1.0 else 1
                        ultimo_pop = ahora
                        extra = combo // 5
                        valor = (5 if b.tipo == "dorada" else 1) + extra
                        puntos += valor
                        (son_dorada if b.tipo == "dorada" else pops[min(int((60 - b.r) / 9), 3)]).play()
                        textos_flotantes.append([f"+{valor}", b.x, b.y, 1.0, (120, 255, 255)])
                        colores = [(40, 200, 250)] if b.tipo == "dorada" else [b.color, (255, 255, 255)]
                    particulas += [Particula(b.x, b.y, random.choice(colores)) for _ in range(14)]
            for b in burbujas:
                dibujar_burbuja(cuadro, b)
            queda = DURACION - transcurrido
            if queda <= 0:
                estado, fin_en = "fin", ahora
                burbujas.clear()
                son_fin.play()
                if puntos > record:
                    record, nuevo_record = puntos, True
                    ARCHIVO_RECORD.write_text(str(record))
            panel_transparente(cuadro, (0, 0, ancho, 60), (20, 20, 20), 0.55)
            rotulos.append((f"Puntos: {puntos}", (20, 10), 32, {"negrita": True}))
            rotulos.append((f"Tiempo: {max(queda, 0):.0f}", (ancho / 2, 30), 32,
                            {"centrado": True, "negrita": True, "color": (80, 80, 255) if queda < 10 else (255, 255, 255)}))
            if combo >= 3:
                rotulos.append((f"Combo x{combo}", (ancho - 200, 10), 32, {"negrita": True, "color": (120, 230, 255)}))

        for p in list(particulas):
            p.vida -= dt
            if p.vida <= 0:
                particulas.remove(p)
                continue
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.vy += 500 * dt
            cv2.circle(cuadro, (int(p.x), int(p.y)), max(1, int(7 * p.vida / 0.5)), p.color, -1, cv2.LINE_AA)
        for tf in list(textos_flotantes):
            tf[3] -= dt
            tf[2] -= 60 * dt
            if tf[3] <= 0:
                textos_flotantes.remove(tf)
            else:
                rotulos.append((tf[0], (tf[1], tf[2]), 34, {"centrado": True, "negrita": True, "color": tf[4]}))
        for p in puntas:
            cv2.circle(cuadro, tuple(p.astype(int)), 8, (255, 255, 255), -1, cv2.LINE_AA)

        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)
        tecla = cv2.waitKey(1) & 0xFF
        if tecla in (ord("q"), 27):
            break
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
