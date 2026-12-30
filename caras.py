"""Detecta caras y les pone filtros (lentes, sombrero, bigote, corona...).

Usa el detector clasico de caras que ya viene dentro de OpenCV (no descarga nada).
Cambia de filtro con un clic en los botones de arriba, con las flechas o con 1-8.
Salir: q o Esc.
"""
import math

import cv2
import numpy as np

from comun import BarraBotones, abrir_camara, panel_transparente, textos

FILTROS = ["Recuadro", "Lentes", "Sombrero", "Bigote", "Corona", "Payaso", "Gato", "Pixelar"]
NEGRO, BLANCO, ROJO, DORADO = (25, 25, 25), (255, 255, 255), (40, 40, 220), (30, 190, 245)

RUTA = cv2.data.haarcascades
DET_CARA = cv2.CascadeClassifier(RUTA + "haarcascade_frontalface_default.xml")
DET_SONRISA = cv2.CascadeClassifier(RUTA + "haarcascade_smile.xml")


class Cara:
    """Una cara seguida entre cuadros, con la posicion suavizada."""

    def __init__(self, caja):
        self.caja = np.array(caja, float)
        self.perdida = 0
        self.sonrisa = 0.0  # 0 a 1, suavizado

    def actualizar(self, caja):
        self.caja = 0.6 * self.caja + 0.4 * np.array(caja, float)
        self.perdida = 0


def emparejar(caras, detectadas):
    libres = list(detectadas)
    for cara in caras:
        if not libres:
            cara.perdida += 1
            continue
        cx = cara.caja[:2] + cara.caja[2:] / 2
        distancias = [np.linalg.norm(cx - (np.array(d[:2]) + np.array(d[2:]) / 2)) for d in libres]
        i = int(np.argmin(distancias))
        if distancias[i] < cara.caja[2] * 0.8:
            cara.actualizar(libres.pop(i))
        else:
            cara.perdida += 1
    caras[:] = [c for c in caras if c.perdida < 8] + [Cara(d) for d in libres]


def detectar_sonrisa(gris, caja):
    x, y, w, h = (int(v) for v in caja)
    boca = gris[y + h // 2:y + h, x:x + w]
    if boca.size == 0:
        return False
    return len(DET_SONRISA.detectMultiScale(boca, 1.7, 22, minSize=(w // 4, h // 8))) > 0


# ---------- Filtros ----------
def lentes(img, x, y, w, h):
    ojo_y = int(y + 0.40 * h)
    r = int(0.17 * w)
    for cx in (int(x + 0.31 * w), int(x + 0.69 * w)):
        cv2.circle(img, (cx, ojo_y), r, NEGRO, -1, cv2.LINE_AA)
        cv2.circle(img, (cx, ojo_y), r, (60, 60, 60), max(2, w // 60), cv2.LINE_AA)
        cv2.ellipse(img, (cx - r // 3, ojo_y - r // 3), (r // 4, r // 6), -30, 0, 360, (200, 200, 200), -1, cv2.LINE_AA)
    g = max(3, w // 40)
    cv2.line(img, (int(x + 0.31 * w) + r, ojo_y), (int(x + 0.69 * w) - r, ojo_y), NEGRO, g, cv2.LINE_AA)
    cv2.line(img, (int(x + 0.31 * w) - r, ojo_y), (int(x + 0.02 * w), ojo_y - r // 3), NEGRO, g, cv2.LINE_AA)
    cv2.line(img, (int(x + 0.69 * w) + r, ojo_y), (int(x + 0.98 * w), ojo_y - r // 3), NEGRO, g, cv2.LINE_AA)


def sombrero(img, x, y, w, h):
    ala_y = int(y + 0.08 * h)
    cv2.ellipse(img, (int(x + w / 2), ala_y), (int(0.68 * w), int(0.09 * h)), 0, 0, 360, NEGRO, -1, cv2.LINE_AA)
    copa = np.array([(x + 0.18 * w, ala_y), (x + 0.22 * w, ala_y - 0.75 * h),
                     (x + 0.78 * w, ala_y - 0.75 * h), (x + 0.82 * w, ala_y)], np.int32)
    cv2.fillPoly(img, [copa], NEGRO, cv2.LINE_AA)
    banda = np.array([(x + 0.185 * w, ala_y - 0.05 * h), (x + 0.195 * w, ala_y - 0.2 * h),
                      (x + 0.805 * w, ala_y - 0.2 * h), (x + 0.815 * w, ala_y - 0.05 * h)], np.int32)
    cv2.fillPoly(img, [banda], ROJO, cv2.LINE_AA)


def bigote(img, x, y, w, h):
    cy = int(y + 0.72 * h)
    for lado in (-1, 1):
        cx = int(x + w / 2 + lado * 0.13 * w)
        cv2.ellipse(img, (cx, cy), (int(0.15 * w), int(0.06 * h)), lado * -12, 0, 360, (30, 45, 70), -1, cv2.LINE_AA)
        punta = (int(x + w / 2 + lado * 0.33 * w), int(cy - 0.06 * h))
        cv2.line(img, (int(x + w / 2 + lado * 0.24 * w), cy), punta, (30, 45, 70), max(3, w // 30), cv2.LINE_AA)


def corona(img, x, y, w, h):
    base = y + 0.02 * h
    alto = 0.42 * h
    pts = [(x + 0.12 * w, base)]
    for i in range(5):
        px = x + 0.12 * w + (i + 0.5) * 0.76 * w / 5
        pts += [(px - 0.076 * w, base - alto * 0.45), (px, base - alto)] if i == 0 else \
               [(px - 0.076 * w, base - alto * 0.45), (px, base - alto)]
    pts += [(x + 0.88 * w, base - alto * 0.45), (x + 0.88 * w, base)]
    poli = np.array(pts, np.int32)
    cv2.fillPoly(img, [poli], DORADO, cv2.LINE_AA)
    cv2.polylines(img, [poli], True, (20, 120, 170), max(2, w // 70), cv2.LINE_AA)
    for i, color in enumerate([(200, 60, 40), (40, 40, 220), (60, 180, 40), (40, 40, 220), (200, 60, 40)]):
        px = x + 0.12 * w + (i + 0.5) * 0.76 * w / 5
        cv2.circle(img, (int(px), int(base - alto * 0.22)), max(3, int(0.035 * w)), color, -1, cv2.LINE_AA)


def payaso(img, x, y, w, h):
    cv2.circle(img, (int(x + w / 2), int(y + 0.6 * h)), int(0.11 * w), ROJO, -1, cv2.LINE_AA)
    cv2.circle(img, (int(x + w / 2 - 0.03 * w), int(y + 0.57 * h)), int(0.03 * w), (180, 180, 255), -1, cv2.LINE_AA)
    for lado in (-1, 1):  # mejillas
        capa = img.copy()
        cv2.circle(capa, (int(x + w / 2 + lado * 0.3 * w), int(y + 0.68 * h)), int(0.09 * w), (150, 120, 255), -1, cv2.LINE_AA)
        cv2.addWeighted(capa, 0.45, img, 0.55, 0, img)


def gato(img, x, y, w, h):
    for lado in (-1, 1):
        base_x = x + w / 2 + lado * 0.3 * w
        oreja = np.array([(base_x - 0.17 * w, y + 0.12 * h), (base_x + lado * 0.05 * w, y - 0.35 * h),
                          (base_x + 0.17 * w, y + 0.12 * h)], np.int32)
        interior = np.array([(base_x - 0.09 * w, y + 0.05 * h), (base_x + lado * 0.04 * w, y - 0.22 * h),
                             (base_x + 0.09 * w, y + 0.05 * h)], np.int32)
        cv2.fillPoly(img, [oreja], (60, 60, 60), cv2.LINE_AA)
        cv2.fillPoly(img, [interior], (180, 150, 255), cv2.LINE_AA)
        for k in (-1, 0, 1):  # bigotes
            ini = (int(x + w / 2 + lado * 0.1 * w), int(y + 0.66 * h))
            fin = (int(x + w / 2 + lado * 0.45 * w), int(y + 0.66 * h + k * 0.07 * h))
            cv2.line(img, ini, fin, (40, 40, 40), max(2, w // 90), cv2.LINE_AA)
    nariz = np.array([(x + 0.45 * w, y + 0.58 * h), (x + 0.55 * w, y + 0.58 * h), (x + 0.5 * w, y + 0.64 * h)], np.int32)
    cv2.fillPoly(img, [nariz], (150, 110, 255), cv2.LINE_AA)


def pixelar(img, x, y, w, h):
    x0, y0 = max(int(x), 0), max(int(y), 0)
    x1, y1 = min(int(x + w), img.shape[1]), min(int(y + h), img.shape[0])
    if x1 - x0 < 10 or y1 - y0 < 10:
        return
    zona = img[y0:y1, x0:x1]
    chica = cv2.resize(zona, (12, 12), interpolation=cv2.INTER_LINEAR)
    img[y0:y1, x0:x1] = cv2.resize(chica, (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST)


def recuadro(img, x, y, w, h):
    cv2.rectangle(img, (int(x), int(y)), (int(x + w), int(y + h)), (0, 220, 120), 2, cv2.LINE_AA)


DIBUJAR = [recuadro, lentes, sombrero, bigote, corona, payaso, gato, pixelar]


def main():
    camara = abrir_camara()
    ventana = "Caras y filtros (q para salir)"
    barra = BarraBotones(ventana, FILTROS)
    caras = []
    cuadro_n = 0
    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        gris = cv2.equalizeHist(cv2.cvtColor(cuadro, cv2.COLOR_BGR2GRAY))

        # Buscar caras en una imagen reducida (mas rapido)
        escala = 0.5
        chica = cv2.resize(gris, None, fx=escala, fy=escala)
        detectadas = DET_CARA.detectMultiScale(chica, 1.15, 6, minSize=(50, 50))
        emparejar(caras, [tuple(v / escala for v in d) for d in detectadas])

        cuadro_n += 1
        rotulos = barra.dibujar(cuadro)
        filtro = barra.activo
        for cara in caras:
            x, y, w, h = cara.caja
            if cuadro_n % 2 == 0:  # la sonrisa se revisa cada dos cuadros
                cara.sonrisa = 0.7 * cara.sonrisa + 0.3 * detectar_sonrisa(gris, cara.caja)
            DIBUJAR[filtro](cuadro, x, y, w, h)
            if cara.sonrisa > 0.5:
                rotulos.append(("¡Sonriendo!", (x + w / 2, y + h + 30), 26,
                                {"centrado": True, "negrita": True, "color": (120, 230, 255)}))

        panel_transparente(cuadro, (0, alto - 44, ancho, alto), (20, 20, 20), 0.55)
        n = len(caras)
        resumen = "No veo ninguna cara: mira de frente a la cámara" if n == 0 else \
                  f"{n} cara{'s' if n != 1 else ''}"
        rotulos.append((f"{resumen}   ·   Clic en un botón, flechas o 1-8 para cambiar   ·   q: salir",
                        (20, alto - 36), 20, {"color": (220, 220, 220)}))
        textos(cuadro, rotulos)
        cv2.imshow(ventana, cuadro)

        tecla = cv2.waitKeyEx(1)
        if tecla in (ord("q"), 27):
            break
        if ord("1") <= tecla <= ord(str(len(FILTROS))):
            barra.activo = tecla - ord("1")
        if tecla in (2555904, ord("d"), ord(" ")):  # flecha derecha
            barra.activo = (barra.activo + 1) % len(FILTROS)
        if tecla in (2424832, ord("a")):  # flecha izquierda
            barra.activo = (barra.activo - 1) % len(FILTROS)
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
