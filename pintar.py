"""Pinta en el aire con el dedo indice.

- Solo el indice levantado: pintas.
- Indice + medio levantados: mueves el puntero sin pintar. Asi eliges en la barra
  de arriba: deja el puntero un momento sobre un color o herramienta.
- Puño: pausa (no pinta).
Teclas: c limpia, s guarda, b pizarra blanca, + / - grosor, q o Esc sale.
Los dibujos se guardan en la carpeta "dibujos".
"""
import time

import cv2
import numpy as np

from comun import (DetectorManos, abrir_camara, adentro, dedos_levantados, dibujar_esqueleto,
                   guardar_imagen, panel_transparente, textos)

COLORES = [("Rojo", (50, 50, 230)), ("Naranja", (30, 140, 255)), ("Amarillo", (40, 220, 250)),
           ("Verde", (70, 190, 60)), ("Azul", (230, 130, 40)), ("Morado", (190, 70, 150)),
           ("Rosa", (180, 110, 245)), ("Blanco", (255, 255, 255)), ("Negro", (20, 20, 20))]
HERRAMIENTAS = ["Borrador", "Grosor -", "Grosor +", "Pizarra", "Limpiar", "Guardar"]
ESPERA_BOTON = 0.35


def main():
    camara = abrir_camara()
    detector = DetectorManos()
    ventana = "Pintar en el aire (q para salir)"

    color, borrador, grosor, pizarra = COLORES[0][1], False, 8, False
    lienzo = mascara = None
    anterior = {}        # mano -> ultimo punto pintado
    suave = {}           # mano -> puntero suavizado
    espera = {}          # boton -> momento en que el puntero llego
    bloqueados = set()   # botones ya activados hasta que el puntero salga
    aviso = ("", 0.0)

    while True:
        ok, cuadro = camara.read()
        if not ok:
            break
        cuadro = cv2.flip(cuadro, 1)
        alto, ancho = cuadro.shape[:2]
        ahora = time.monotonic()
        if lienzo is None or lienzo.shape[:2] != (alto, ancho):
            lienzo = np.zeros_like(cuadro)
            mascara = np.zeros((alto, ancho), np.uint8)

        # Barra de botones
        nombres = [n for n, _ in COLORES] + HERRAMIENTAS
        ancho_boton = (ancho - 20) / len(nombres)
        cajas = [(10 + i * ancho_boton + 3, 8, 10 + (i + 1) * ancho_boton - 3, 68) for i in range(len(nombres))]

        manos = detector.detectar(cuadro)
        punteros = []  # (punto, modo) para dibujar al final
        sobre_botones = set()
        vistas = set()
        for clave, pts, _ in manos:
            vistas.add(clave)
            d = dedos_levantados(pts)
            p = pts[8] if clave not in suave else 0.55 * suave[clave] + 0.45 * pts[8]
            suave[clave] = p
            pintando = d[1] and not d[2] and not d[3]
            eligiendo = d[1] and d[2] and not d[3]
            if pintando and p[1] > 75:
                ini = anterior.get(clave, p)
                a, b = tuple(ini.astype(int)), tuple(p.astype(int))
                if borrador:
                    cv2.line(mascara, a, b, 0, grosor * 4, cv2.LINE_AA)
                else:
                    cv2.line(lienzo, a, b, color, grosor, cv2.LINE_AA)
                    cv2.line(mascara, a, b, 255, grosor, cv2.LINE_AA)
                anterior[clave] = p
            else:
                anterior.pop(clave, None)
            if eligiendo:
                for i, caja in enumerate(cajas):
                    if adentro(caja, p):
                        sobre_botones.add(i)
            dibujar_esqueleto(cuadro, pts, (180, 180, 180))
            punteros.append((p, "pinta" if pintando else "elige" if eligiendo else "pausa"))
        for clave in list(suave):
            if clave not in vistas:
                suave.pop(clave)
                anterior.pop(clave, None)

        # Activar botones al dejar el puntero encima
        for i in list(espera):
            if i not in sobre_botones:
                del espera[i]
        bloqueados &= sobre_botones
        for i in sobre_botones - bloqueados:
            espera.setdefault(i, ahora)
            if ahora - espera[i] >= ESPERA_BOTON:
                bloqueados.add(i)
                nombre = nombres[i]
                if i < len(COLORES):
                    color, borrador = COLORES[i][1], False
                elif nombre == "Borrador":
                    borrador = True
                elif nombre == "Grosor -":
                    grosor = max(2, grosor - 3)
                elif nombre == "Grosor +":
                    grosor = min(40, grosor + 3)
                elif nombre == "Pizarra":
                    pizarra = not pizarra
                elif nombre == "Limpiar":
                    mascara[:] = 0
                elif nombre == "Guardar":
                    ruta = guardar_imagen(final, "dibujos")
                    aviso = (f"Guardado en dibujos\\{ruta.name}", ahora + 3)

        # Mezclar el dibujo con la camara (o con una pizarra blanca)
        base = np.full_like(cuadro, 255) if pizarra else cuadro
        final = np.where(mascara[..., None] > 0, lienzo, base)
        salida = final.copy()

        rotulos = []
        for i, (nombre, caja) in enumerate(zip(nombres, cajas)):
            x0, y0, x1, y1 = (int(v) for v in caja)
            elegido = (i < len(COLORES) and not borrador and COLORES[i][1] == color) or \
                      (nombre == "Borrador" and borrador) or (nombre == "Pizarra" and pizarra)
            if i < len(COLORES):
                cv2.rectangle(salida, (x0, y0), (x1, y1), COLORES[i][1], -1)
            else:
                panel_transparente(salida, caja, (60, 60, 60), 0.85)
                rotulos.append((nombre, ((x0 + x1) / 2, (y0 + y1) / 2), 15, {"centrado": True}))
            cv2.rectangle(salida, (x0, y0), (x1, y1), (255, 255, 255) if elegido else (90, 90, 90),
                          4 if elegido else 1)
            if i in espera and i not in bloqueados:  # barrita de progreso
                prog = min((ahora - espera[i]) / ESPERA_BOTON, 1)
                cv2.rectangle(salida, (x0, y1 - 6), (int(x0 + (x1 - x0) * prog), y1), (0, 255, 255), -1)

        for p, modo in punteros:
            c = tuple(p.astype(int))
            if modo == "pinta":
                if borrador:
                    cv2.circle(salida, c, grosor * 2, (255, 255, 255), 2, cv2.LINE_AA)
                else:
                    cv2.circle(salida, c, max(grosor // 2, 4), color, -1, cv2.LINE_AA)
                    cv2.circle(salida, c, max(grosor // 2, 4) + 2, (255, 255, 255), 1, cv2.LINE_AA)
            elif modo == "elige":
                cv2.circle(salida, c, 12, (0, 255, 255), 2, cv2.LINE_AA)
            else:
                cv2.circle(salida, c, 8, (150, 150, 150), 2, cv2.LINE_AA)

        panel_transparente(salida, (0, alto - 44, ancho, alto), (20, 20, 20), 0.55)
        herramienta = "Borrador" if borrador else "Pincel"
        rotulos.append((f"Índice: pintar  ·  Índice + medio: elegir en la barra  ·  Puño: pausa   |   "
                        f"{herramienta}, grosor {grosor}   ·   c limpiar  s guardar  q salir",
                        (20, alto - 36), 18, {"color": (230, 230, 230)}))
        if aviso[1] > ahora:
            rotulos.append((aviso[0], (ancho / 2, 100), 28, {"centrado": True, "negrita": True}))
        textos(salida, rotulos)
        cv2.imshow(ventana, salida)

        tecla = cv2.waitKey(1) & 0xFF
        if tecla in (ord("q"), 27):
            break
        if tecla == ord("c"):
            mascara[:] = 0
        if tecla == ord("b"):
            pizarra = not pizarra
        if tecla in (ord("+"), ord("=")):
            grosor = min(40, grosor + 3)
        if tecla in (ord("-"), ord("_")):
            grosor = max(2, grosor - 3)
        if tecla == ord("s"):
            ruta = guardar_imagen(final, "dibujos")
            aviso = (f"Guardado en dibujos\\{ruta.name}", ahora + 3)
        if cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
