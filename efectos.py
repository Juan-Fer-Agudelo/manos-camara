"""Efectos de camara: caricatura, lapiz, termica, neon, espejo, fantasma, movimiento...

Todo con OpenCV, sin modelos. Cambia de efecto con un clic en los botones de arriba
o con las flechas. Pulsa "Foto" (o la tecla f) para guardar una foto en la carpeta "fotos".
Salir: q o Esc.
"""
import time

import cv2
import numpy as np

from comun import BarraBotones, abrir_camara, guardar_imagen, panel_transparente, textos

EFECTOS = ["Normal", "Caricatura", "Lápiz", "Térmica", "Neón", "Espejo", "Espejo x4",
           "Fantasma", "Movimiento", "Pixel", "Retro", "Foto"]
FOTO = len(EFECTOS) - 1


def caricatura(f, _):
    alto, ancho = f.shape[:2]
    chica = cv2.resize(f, (ancho // 2, alto // 2))
    color = chica
    for _ in range(2):
        color = cv2.bilateralFilter(color, 9, 60, 60)
    color = (color // 40) * 40 + 20  # menos colores, como dibujo animado
    gris = cv2.medianBlur(cv2.cvtColor(chica, cv2.COLOR_BGR2GRAY), 7)
    bordes = cv2.adaptiveThreshold(gris, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 5)
    return cv2.resize(cv2.bitwise_and(color, color, mask=bordes), (ancho, alto))


def lapiz(f, _):
    alto, ancho = f.shape[:2]
    gris = cv2.cvtColor(cv2.resize(f, (ancho // 2, alto // 2)), cv2.COLOR_BGR2GRAY)
    invertido = cv2.GaussianBlur(255 - gris, (21, 21), 0)
    dibujo = cv2.divide(gris, 255 - invertido, scale=256)
    return cv2.cvtColor(cv2.resize(dibujo, (ancho, alto)), cv2.COLOR_GRAY2BGR)


def termica(f, _):
    gris = cv2.equalizeHist(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY))
    return cv2.applyColorMap(cv2.GaussianBlur(gris, (9, 9), 0), cv2.COLORMAP_INFERNO)


def neon(f, estado):
    alto, ancho = f.shape[:2]
    gris = cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    bordes = cv2.dilate(cv2.Canny(gris, 50, 130), None)
    # color que va cambiando con el tiempo y con la posicion
    tono = ((np.arange(ancho)[None, :] / ancho * 180 + time.monotonic() * 40) % 180).astype(np.uint8)
    hsv = np.dstack([np.repeat(tono, alto, 0), np.full((alto, ancho), 255, np.uint8), bordes])
    lineas = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
    brillo = cv2.GaussianBlur(lineas, (0, 0), 6)
    return cv2.addWeighted(lineas, 1.0, brillo, 2.0, 0)


def espejo(f, _):
    f = f.copy()
    mitad = f.shape[1] // 2
    f[:, mitad:mitad * 2] = f[:, :mitad][:, ::-1]
    return f


def espejo4(f, _):
    alto, ancho = f.shape[:2]
    chica = cv2.resize(f, (ancho // 2, alto // 2))
    arriba = np.hstack([chica, chica[:, ::-1]])
    return cv2.resize(np.vstack([arriba, arriba[::-1]]), (ancho, alto))


def fantasma(f, estado):
    acumulado = estado.get("fantasma")
    if acumulado is None or acumulado.shape != f.shape:
        acumulado = estado["fantasma"] = f.astype(np.float32)
    cv2.accumulateWeighted(f, acumulado, 0.12)  # deja una estela de lo que se mueve
    return cv2.convertScaleAbs(acumulado)


def movimiento(f, estado):
    gris = cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (21, 21), 0)
    previo = estado.get("previo")
    estado["previo"] = gris
    salida = f.copy()
    if previo is None or previo.shape != gris.shape:
        return salida
    cambio = cv2.dilate(cv2.threshold(cv2.absdiff(gris, previo), 22, 255, cv2.THRESH_BINARY)[1], None, iterations=3)
    rojo = salida.copy()
    rojo[cambio > 0] = (0, 0, 255)
    salida = cv2.addWeighted(rojo, 0.45, salida, 0.55, 0)
    contornos, _ = cv2.findContours(cambio, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    grandes = [c for c in contornos if cv2.contourArea(c) > 2500]
    for c in grandes:
        x, y, w, h = cv2.boundingRect(c)
        cv2.rectangle(salida, (x, y), (x + w, y + h), (0, 255, 255), 2)
    estado["hay_movimiento"] = bool(grandes)
    return salida


def pixel(f, _):
    alto, ancho = f.shape[:2]
    chica = cv2.resize(f, (ancho // 16, alto // 16), interpolation=cv2.INTER_AREA)
    chica = (chica // 51) * 51 + 25
    return cv2.resize(chica, (ancho, alto), interpolation=cv2.INTER_NEAREST)


def retro(f, estado):
    alto, ancho = f.shape[:2]
    sepia = cv2.transform(f, np.array([[0.272, 0.534, 0.131],
                                       [0.349, 0.686, 0.168],
                                       [0.393, 0.769, 0.189]]))
    if estado.get("vineta") is None or estado["vineta"].shape[:2] != (alto, ancho):
        y, x = np.ogrid[:alto, :ancho]
        d = np.sqrt(((x - ancho / 2) / (ancho / 2)) ** 2 + ((y - alto / 2) / (alto / 2)) ** 2)
        vineta = np.clip(1.25 - 0.55 * d, 0, 1)
        estado["vineta"] = cv2.merge([vineta.astype(np.float32)] * 3)
        rng = np.random.default_rng()  # unas cuantas texturas de grano, se van turnando
        estado["granos"] = [cv2.merge([rng.normal(0, 12, (alto, ancho)).astype(np.int16)] * 3) for _ in range(4)]
    estado["n"] = estado.get("n", 0) + 1
    con_vineta = cv2.multiply(sepia.astype(np.float32), estado["vineta"]).astype(np.int16)
    return np.clip(con_vineta + estado["granos"][estado["n"] % 4], 0, 255).astype(np.uint8)


APLICAR = [lambda f, _: f, caricatura, lapiz, termica, neon, espejo, espejo4,
           fantasma, movimiento, pixel, retro]


def main():
    camara = abrir_camara()
    ventana = "Efectos de camara (q para salir)"
    barra = BarraBotones(ventana, EFECTOS, tam_texto=15)
    estado = {}
    previo = 0
    aviso = ("", 0.0)
    salida = None
    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()

        if barra.activo == FOTO:
            barra.activo = previo
            if salida is not None:
                ruta = guardar_imagen(salida, "fotos")
                aviso = (f"Foto guardada en fotos\\{ruta.name}", ahora + 3)
        previo = barra.activo

        salida = APLICAR[barra.activo](cuadro, estado)
        pantalla = salida.copy()
        rotulos = barra.dibujar(pantalla, (160, 90, 20))
        if EFECTOS[barra.activo] == "Movimiento" and estado.get("hay_movimiento"):
            rotulos.append(("¡Movimiento detectado!", (ancho / 2, 100), 36,
                            {"centrado": True, "negrita": True, "color": (80, 80, 255)}))
        if aviso[1] > ahora:
            rotulos.append((aviso[0], (ancho / 2, alto / 2), 32, {"centrado": True, "negrita": True}))
        panel_transparente(pantalla, (0, alto - 44, ancho, alto), (20, 20, 20), 0.55)
        rotulos.append(("Clic en un botón o flechas para cambiar   ·   f: foto   ·   q: salir",
                        (20, alto - 36), 19, {"color": (230, 230, 230)}))
        textos(pantalla, rotulos)
        cv2.imshow(ventana, pantalla)

        tecla = cv2.waitKeyEx(1)
        if tecla in (ord("q"), 27):
            break
        if tecla == ord("f"):
            ruta = guardar_imagen(salida, "fotos")
            aviso = (f"Foto guardada en fotos\\{ruta.name}", ahora + 3)
        if tecla == 2555904:
            barra.activo = (barra.activo + 1) % FOTO
        if tecla == 2424832:
            barra.activo = (barra.activo - 1) % FOTO
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
