"""Recorta objetos reales de la camara y muevelos como calcomanias.

- Pellizca (pulgar + indice) en un espacio vacio y arrastra: dibujas un recuadro
  alrededor del objeto. Suelta los dedos y retira la mano: en 2 segundos se recorta.
  (Tambien puedes arrastrar el recuadro con el raton.)
- Pellizca una calcomania para moverla; con las dos manos cambias su tamano.
- Arrastrala a la papelera (abajo) para borrarla.
Usa GrabCut, una tecnica clasica de OpenCV: no descarga ningun modelo nuevo.
Teclas: z quita la ultima, c borra todas, q o Esc sale.
"""
import time

import cv2
import numpy as np

from comun import (DetectorManos, Pellizco, abrir_camara, adentro, dibujar_esqueleto,
                   panel_transparente, textos)

ESPERA_RECORTE = 2.0
LADO_MINIMO = 60


def recortar(cuadro, caja):
    """Devuelve (imagen, alfa) del objeto dentro de la caja, o None si no encontro nada."""
    alto, ancho = cuadro.shape[:2]
    x0, y0, x1, y1 = (int(v) for v in caja)
    mx, my = int((x1 - x0) * 0.1), int((y1 - y0) * 0.1)
    rx0, ry0, rx1, ry1 = max(x0 - mx, 0), max(y0 - my, 0), min(x1 + mx, ancho), min(y1 + my, alto)
    zona = cuadro[ry0:ry1, rx0:rx1]
    escala = min(1.0, 360 / max(zona.shape[:2]))
    chica = cv2.resize(zona, None, fx=escala, fy=escala)
    rect = (int((x0 - rx0) * escala), int((y0 - ry0) * escala),
            max(int((x1 - x0) * escala), 2), max(int((y1 - y0) * escala), 2))
    mascara = np.zeros(chica.shape[:2], np.uint8)
    cv2.grabCut(chica, mascara, rect, np.zeros((1, 65)), np.zeros((1, 65)), 5, cv2.GC_INIT_WITH_RECT)
    frente = np.where((mascara == cv2.GC_FGD) | (mascara == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    n, etiquetas, stats, _ = cv2.connectedComponentsWithStats(frente)
    if n <= 1:
        return None
    mayor = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    if stats[mayor, cv2.CC_STAT_AREA] < 150:
        return None
    frente = np.where(etiquetas == mayor, 255, 0).astype(np.uint8)
    frente = cv2.resize(frente, (zona.shape[1], zona.shape[0]), interpolation=cv2.INTER_LINEAR)
    ys, xs = np.where(frente > 127)
    fy0, fy1, fx0, fx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    imagen = zona[fy0:fy1, fx0:fx1].copy()
    alfa = cv2.GaussianBlur(frente[fy0:fy1, fx0:fx1], (5, 5), 0)
    # Borde blanco alrededor, estilo calcomania
    borde = 8
    imagen = cv2.copyMakeBorder(imagen, borde, borde, borde, borde, cv2.BORDER_CONSTANT, value=(255, 255, 255))
    alfa = cv2.copyMakeBorder(alfa, borde, borde, borde, borde, cv2.BORDER_CONSTANT, value=0)
    contorno = cv2.dilate(alfa, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * borde, 2 * borde)))
    blanco = np.full_like(imagen, 255)
    a = alfa.astype(np.float32)[..., None] / 255
    imagen = (imagen * a + blanco * (1 - a)).astype(np.uint8)
    centro = ((rx0 + fx0 + rx0 + fx1) / 2, (ry0 + fy0 + ry0 + fy1) / 2)
    return imagen, contorno, centro


class Calcomania:
    def __init__(self, imagen, alfa, centro):
        self.imagen, self.alfa = imagen, alfa
        self.centro = np.array(centro, float)
        self.escala = 1.0
        self.agarres = {}
        self.base = None

    def tam(self):
        return np.array(self.imagen.shape[1::-1], float) * self.escala

    def contiene(self, p):
        medio = self.tam() / 2
        return np.all(np.abs(p - self.centro) <= medio)

    def dibujar(self, img):
        w, h = (int(v) for v in self.tam())
        if w < 4 or h < 4:
            return
        imagen = cv2.resize(self.imagen, (w, h))
        alfa = cv2.resize(self.alfa, (w, h)).astype(np.float32)[..., None] / 255
        x0, y0 = int(self.centro[0] - w / 2), int(self.centro[1] - h / 2)
        ix0, iy0 = max(x0, 0), max(y0, 0)
        ix1, iy1 = min(x0 + w, img.shape[1]), min(y0 + h, img.shape[0])
        if ix1 <= ix0 or iy1 <= iy0:
            return
        sx, sy = ix0 - x0, iy0 - y0
        zona = img[iy0:iy1, ix0:ix1]
        a = alfa[sy:sy + iy1 - iy0, sx:sx + ix1 - ix0]
        pedazo = imagen[sy:sy + iy1 - iy0, sx:sx + ix1 - ix0]
        zona[:] = (pedazo * a + zona * (1 - a)).astype(np.uint8)


def main():
    camara = abrir_camara()
    detector = DetectorManos()
    pellizco = Pellizco()
    ventana = "Recortar objetos (q para salir)"
    cv2.namedWindow(ventana)

    calcos = []
    cursores = {}
    trazando = {}       # mano -> esquina inicial del recuadro
    pendiente = None    # (caja, momento del recorte)
    aviso = ("", 0.0)
    raton = {"ini": None, "fin": None}

    def evento_raton(ev, x, y, *_):
        if ev == cv2.EVENT_LBUTTONDOWN:
            raton["ini"], raton["fin"] = (x, y), (x, y)
        elif ev == cv2.EVENT_MOUSEMOVE and raton["ini"]:
            raton["fin"] = (x, y)
        elif ev == cv2.EVENT_LBUTTONUP and raton["ini"]:
            raton["fin"] = (x, y)
            raton["listo"] = True
    cv2.setMouseCallback(ventana, evento_raton)

    def caja_de(a, b):
        return (min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1]))

    def soltar(clave, papelera):
        for c in list(calcos):
            if clave in c.agarres:
                del c.agarres[clave]
                c.base = None
                if not c.agarres and adentro(papelera, c.centro):
                    calcos.remove(c)
                for otra in c.agarres:
                    if otra in cursores:
                        c.agarres[otra] = c.centro - cursores[otra]

    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        limpio = cuadro.copy()
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()
        papelera = (ancho / 2 - 90, alto - 125, ancho / 2 + 90, alto - 55)
        rotulos = []

        manos = detector.detectar(cuadro)
        vistas = set()
        for clave, pts, _ in manos:
            vistas.add(clave)
            cursores[clave] = pts[8] if clave not in cursores else 0.5 * cursores[clave] + 0.5 * pts[8]
            c = cursores[clave]
            pellizcando, ev = pellizco.actualizar(clave, pts)
            dibujar_esqueleto(cuadro, pts)
            if ev == "toma":
                tomada = next((k for k in reversed(calcos) if k.contiene(c)), None)
                if tomada:
                    tomada.agarres[clave] = tomada.centro - c
                    tomada.base = None
                    calcos.remove(tomada)
                    calcos.append(tomada)
                elif pendiente is None:
                    trazando[clave] = c.copy()
            elif ev == "suelta":
                if clave in trazando:
                    caja = caja_de(trazando.pop(clave), c)
                    if caja[2] - caja[0] >= LADO_MINIMO and caja[3] - caja[1] >= LADO_MINIMO:
                        pendiente = (caja, ahora + ESPERA_RECORTE)
                soltar(clave, papelera)
            cv2.circle(cuadro, tuple(c.astype(int)), 10, (255, 255, 255), -1 if pellizcando else 2, cv2.LINE_AA)
        for clave in list(cursores):
            if clave not in vistas:
                soltar(clave, papelera)
                trazando.pop(clave, None)
                del cursores[clave]
                pellizco.estado.pop(clave, None)

        if raton.pop("listo", False):
            caja = caja_de(raton["ini"], raton["fin"])
            raton["ini"] = None
            if caja[2] - caja[0] >= LADO_MINIMO and caja[3] - caja[1] >= LADO_MINIMO:
                pendiente = (caja, ahora + 0.2)

        # Mover y escalar calcomanias
        for k in calcos:
            ks = [m for m in k.agarres if m in cursores]
            if len(ks) == 1:
                k.centro = cursores[ks[0]] + k.agarres[ks[0]]
            elif len(ks) >= 2:
                a, b = cursores[ks[0]], cursores[ks[1]]
                d = max(np.linalg.norm(b - a), 1.0)
                if k.base is None:
                    k.base = (d, k.escala, (a + b) / 2, k.centro.copy())
                d0, e0, m0, c0 = k.base
                k.escala = float(np.clip(e0 * d / d0, 0.2, 4.0))
                k.centro = c0 + ((a + b) / 2 - m0)

        # Recorte pendiente
        if pendiente:
            caja, cuando = pendiente
            x0, y0, x1, y1 = (int(v) for v in caja)
            cv2.rectangle(cuadro, (x0, y0), (x1, y1), (0, 220, 255), 3, cv2.LINE_AA)
            if ahora >= cuando:
                panel_transparente(cuadro, (0, alto / 2 - 40, ancho, alto / 2 + 40), (0, 0, 0), 0.6)
                textos(cuadro, [("Recortando...", (ancho / 2, alto / 2), 40, {"centrado": True, "negrita": True})])
                cv2.imshow(ventana, cuadro)
                cv2.waitKey(1)
                resultado = recortar(limpio, caja)
                if resultado:
                    calcos.append(Calcomania(*resultado))
                    aviso = ("¡Listo! Pellizca la calcomanía para moverla", ahora + 2.5)
                else:
                    aviso = ("No pude recortar nada ahí. Prueba con un recuadro más ajustado.", ahora + 3)
                pendiente = None
                continue
            rotulos.append((f"Retira la mano... {cuando - ahora:.0f}", ((x0 + x1) / 2, max(y0 - 30, 80)), 30,
                            {"centrado": True, "negrita": True, "color": (120, 230, 255)}))

        for clave, ini in trazando.items():
            if clave in cursores:
                x0, y0, x1, y1 = (int(v) for v in caja_de(ini, cursores[clave]))
                cv2.rectangle(cuadro, (x0, y0), (x1, y1), (255, 255, 255), 2, cv2.LINE_AA)
        if raton["ini"]:
            x0, y0, x1, y1 = caja_de(raton["ini"], raton["fin"])
            cv2.rectangle(cuadro, (x0, y0), (x1, y1), (255, 255, 255), 2, cv2.LINE_AA)

        hay_tomada = any(k.agarres for k in calcos)
        if hay_tomada:
            sobre = any(k.agarres and adentro(papelera, k.centro) for k in calcos)
            panel_transparente(cuadro, papelera, (40, 40, 200) if sobre else (60, 60, 60), 0.7)
            rotulos.append(("Papelera", ((papelera[0] + papelera[2]) / 2, papelera[1] + 35), 26,
                            {"centrado": True, "negrita": True}))
        for k in calcos:
            k.dibujar(cuadro)

        if aviso[1] > ahora:
            rotulos.append((aviso[0], (ancho / 2, 40), 28, {"centrado": True, "negrita": True}))
        panel_transparente(cuadro, (0, alto - 44, ancho, alto), (20, 20, 20), 0.55)
        rotulos.append(("Pellizca y arrastra para encerrar un objeto (o usa el ratón)  ·  pellizca una calcomanía para moverla  ·  z/c borrar  ·  q salir",
                        (20, alto - 36), 18, {"color": (220, 220, 220)}))
        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)

        tecla = cv2.waitKey(1) & 0xFF
        if tecla in (ord("q"), 27):
            break
        if tecla == ord("z") and calcos:
            calcos.pop()
        if tecla == ord("c"):
            calcos.clear()
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
