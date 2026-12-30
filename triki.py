"""Triki (tic tac toe) con la mano.

- Pellizca (pulgar + indice) sobre una casilla para marcarla, o deja el dedo
  quieto encima un momento. Tambien funciona con clic.
- Modos (botones a la derecha): contra la PC facil, contra la PC imposible
  y 2 jugadores. "Reiniciar" borra el marcador.
- Al terminar una partida empieza otra sola; cada ronda empieza un jugador distinto.
q o Esc: salir.
"""
import random
import time

import cv2
import numpy as np

from comun import (DetectorManos, Pellizco, abrir_camara, adentro, crear_sonido, dibujar_esqueleto,
                   iniciar_sonido, panel_transparente, textos, tiempo)
from hoja_de_vida import Particulas, Permanencia

COLOR_X = (90, 100, 255)     # coral
COLOR_O = (255, 200, 60)     # celeste
DORADO = (70, 200, 255)
MORADO = (140, 60, 90)
BLANCO = (255, 255, 255)
LINEAS = [(0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6)]
MODOS = [("pc_facil", "Contra la PC: fácil"), ("pc_imposible", "Contra la PC: imposible"),
         ("dos", "2 jugadores")]
ESPERA_CASILLA = 0.8
ESPERA_BOTON = 0.8
PIENSA = 0.7          # segundos que "piensa" la PC
PAUSA_FINAL = 3.0     # segundos antes de la siguiente ronda
DUR_TRAZO = 0.25


def ganador(t):
    """('X' u 'O', linea), ('empate', None) o (None, None) si sigue el juego."""
    for linea in LINEAS:
        a, b, c = linea
        if t[a] and t[a] == t[b] == t[c]:
            return t[a], linea
    if all(t):
        return "empate", None
    return None, None


def minimax(t, turno, yo):
    """Devuelve (puntaje, casilla) jugando perfecto. Prefiere ganar rapido y perder tarde."""
    quien, _ = ganador(t)
    if quien == yo:
        return 10, None
    if quien == "empate":
        return 0, None
    if quien:
        return -10, None
    mejor = (-99, None) if turno == yo else (99, None)
    otro = "O" if turno == "X" else "X"
    for i in range(9):
        if t[i]:
            continue
        t[i] = turno
        puntaje = minimax(t, otro, yo)[0]
        t[i] = None
        puntaje -= np.sign(puntaje)  # mas vale ganar ya que despues
        if (turno == yo and puntaje > mejor[0]) or (turno != yo and puntaje < mejor[0]):
            mejor = (puntaje, i)
    return mejor


def jugada_pc(t, yo, dificil):
    libres = [i for i in range(9) if not t[i]]
    if dificil:
        if len(libres) == 9:
            return random.choice([0, 2, 4, 6, 8])  # para que no empiece siempre igual
        return minimax(t, yo, yo)[1]
    rival = "O" if yo == "X" else "X"
    for quien in (yo, rival):  # facil: gana si puede y tapa lo obvio, si no juega al azar
        for i in libres:
            t[i] = quien
            gana = ganador(t)[0] == quien
            t[i] = None
            if gana and random.random() < 0.8:
                return i
    return random.choice(libres)


def crear_sonidos():
    try:
        iniciar_sonido()
    except Exception:
        return {}

    def campana(f, t, caida):
        return np.sin(2 * np.pi * f * t) * np.exp(-t * caida) * np.minimum(t / 0.004, 1)

    def nota(f, t, desde, caida=5):
        return np.where(t >= desde, campana(f, np.maximum(t - desde, 0), caida), 0)

    t = tiempo(0.35)
    x = campana(392, t, 11) + 0.4 * campana(784, t, 16)
    o = campana(587, t, 11) + 0.4 * campana(1175, t, 16)
    tic = campana(2000, tiempo(0.05), 90)
    t = tiempo(1.4)
    gana = sum(nota(f, t, d) for f, d in ((523, 0), (659, 0.1), (784, 0.2), (1047, 0.32)))
    empate = nota(523, t, 0, 4) + nota(392, t, 0.18, 4)
    pierde = nota(392, t, 0, 4) + nota(330, t, 0.2, 4) + nota(262, t, 0.4, 3)
    try:
        return {"X": crear_sonido(x, 0.4), "O": crear_sonido(o, 0.4), "tic": crear_sonido(tic, 0.12),
                "gana": crear_sonido(gana, 0.45), "empate": crear_sonido(empate, 0.4),
                "pierde": crear_sonido(pierde, 0.4)}
    except Exception:
        return {}


def dibujar_x(img, centro, tam, progreso, color, grosor=16):
    cx, cy = centro
    r = tam * 0.3
    trazos = [((cx - r, cy - r), (cx + r, cy + r)), ((cx + r, cy - r), (cx - r, cy + r))]
    for i, (a, b) in enumerate(trazos):
        p = min(max(progreso * 2 - i, 0), 1)  # primero una diagonal, luego la otra
        if p <= 0:
            continue
        fin = (a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p)
        pa, pb = (int(a[0]), int(a[1])), (int(fin[0]), int(fin[1]))
        cv2.line(img, pa, pb, (30, 30, 30), grosor + 8, cv2.LINE_AA)
        cv2.line(img, pa, pb, color, grosor, cv2.LINE_AA)


def dibujar_o(img, centro, tam, progreso, color, grosor=16):
    c = (int(centro[0]), int(centro[1]))
    r = int(tam * 0.3)
    fin = 360 * min(max(progreso, 0), 1)
    if fin <= 0:
        return
    cv2.ellipse(img, c, (r, r), -90, 0, fin, (30, 30, 30), grosor + 8, cv2.LINE_AA)
    cv2.ellipse(img, c, (r, r), -90, 0, fin, color, grosor, cv2.LINE_AA)


def boton(img, caja, texto, activo, encima, rotulos, tam=20):
    color = DORADO if encima else (MORADO if activo else (60, 60, 60))
    panel_transparente(img, caja, color, 0.88)
    if activo:
        cv2.rectangle(img, (int(caja[0]), int(caja[1])), (int(caja[2]), int(caja[3])), BLANCO, 2, cv2.LINE_AA)
    rotulos.append((texto, ((caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2), tam,
                    {"centrado": True, "negrita": True}))


def main():
    camara = abrir_camara()
    ok, cuadro = camara.read()
    if not ok:
        raise SystemExit("No se pudo leer la camara.")
    alto, ancho = cuadro.shape[:2]

    lado = min(int(alto * 0.68), 480)
    celda = lado / 3
    x0, y0 = (ancho - lado) / 2, (alto - lado) / 2 + 20
    casillas = [(x0 + (i % 3) * celda, y0 + (i // 3) * celda,
                 x0 + (i % 3 + 1) * celda, y0 + (i // 3 + 1) * celda) for i in range(9)]
    centros = [((c[0] + c[2]) / 2, (c[1] + c[3]) / 2) for c in casillas]
    xb = x0 + lado + 40
    botones = {clave: (xb, 150 + n * 74, min(xb + 300, ancho - 20), 150 + n * 74 + 58)
               for n, (clave, _) in enumerate(MODOS)}
    botones["reiniciar"] = (xb, 150 + 3 * 74 + 20, min(xb + 300, ancho - 20), 150 + 3 * 74 + 78)

    detector = DetectorManos(num_manos=1)
    pellizco = Pellizco()
    permanencia = Permanencia()
    particulas = Particulas()
    sonidos = crear_sonidos()

    def sonar(nombre):
        if nombre in sonidos:
            sonidos[nombre].play()

    modo = "pc_facil"
    marcador = {"X": 0, "O": 0, "empate": 0}
    estado = {}

    def nueva_ronda(empieza):
        estado.update(tablero=[None] * 9, puesto=[0.0] * 9, turno=empieza, empezo=empieza,
                      fin=None, linea=None, t_fin=0.0, t_turno=time.monotonic())

    nueva_ronda("X")
    cursor = None
    raton = {"pos": None, "clic": False}
    ventana = "Triki (q para salir)"
    cv2.namedWindow(ventana)

    def al_raton(evento, x, y, *_):
        raton["pos"] = (x, y)
        if evento == cv2.EVENT_LBUTTONDOWN:
            raton["clic"] = True
    cv2.setMouseCallback(ventana, al_raton)

    def marcar(i, ahora):
        t = estado["tablero"]
        if t[i] or estado["fin"]:
            return
        quien = estado["turno"]
        t[i], estado["puesto"][i] = quien, ahora
        sonar(quien)
        particulas.estallido(*centros[i], 18, 200)
        fin, linea = ganador(t)
        if fin:
            estado.update(fin=fin, linea=linea, t_fin=ahora)
            marcador[fin] += 1
            if fin == "empate":
                sonar("empate")
            elif modo != "dos" and fin == "O":
                sonar("pierde")
            else:
                sonar("gana")
        else:
            estado["turno"] = "O" if quien == "X" else "X"
            estado["t_turno"] = ahora

    antes = time.monotonic()
    while True:
        ahora = time.monotonic()
        dt, antes = min(ahora - antes, 0.1), ahora
        if cuadro is None:
            ok, cuadro = camara.read()
            if not ok:
                break
        cuadro = cv2.flip(cuadro, 1)
        manos = detector.detectar(cuadro)
        rotulos = []

        pellizca = False
        if manos:
            clave, pts, _ = manos[0]
            cursor = pts[8] if cursor is None else cursor * 0.5 + pts[8] * 0.5
            _, evento = pellizco.actualizar(clave, pts)
            pellizca = evento == "toma"
            dibujar_esqueleto(cuadro, pts, (220, 220, 220), 2)
        else:
            cursor = None
        punto = cursor if cursor is not None else (np.array(raton["pos"], float) if raton["pos"] else None)
        clic, raton["clic"] = raton["clic"], False

        contra_pc = modo != "dos"
        turno_humano = not estado["fin"] and not (contra_pc and estado["turno"] == "O")

        # ---- Tablero ----
        panel_transparente(cuadro, (x0 - 20, y0 - 20, x0 + lado + 20, y0 + lado + 20), (25, 15, 20), 0.55)
        objetivo = None
        if punto is not None:
            for i, caja in enumerate(casillas):
                if adentro(caja, punto) and turno_humano and not estado["tablero"][i]:
                    objetivo = ("casilla", i)
            for clave, caja in botones.items():
                if adentro(caja, punto):
                    objetivo = ("boton", clave)
        for k in (1, 2):  # lineas del tablero
            xl, yl = int(x0 + k * celda), int(y0 + k * celda)
            cv2.line(cuadro, (xl, int(y0) + 10), (xl, int(y0 + lado) - 10), BLANCO, 6, cv2.LINE_AA)
            cv2.line(cuadro, (int(x0) + 10, yl), (int(x0 + lado) - 10, yl), BLANCO, 6, cv2.LINE_AA)
        if objetivo and objetivo[0] == "casilla":  # vista previa de la jugada
            i = objetivo[1]
            panel_transparente(cuadro, casillas[i], BLANCO, 0.12)
            sombra = cuadro.copy()
            (dibujar_x if estado["turno"] == "X" else dibujar_o)(
                sombra, centros[i], celda, 1, COLOR_X if estado["turno"] == "X" else COLOR_O)
            cv2.addWeighted(sombra, 0.35, cuadro, 0.65, 0, cuadro)
        for i, quien in enumerate(estado["tablero"]):
            if quien:
                p = (ahora - estado["puesto"][i]) / DUR_TRAZO
                if quien == "X":
                    dibujar_x(cuadro, centros[i], celda, p, COLOR_X)
                else:
                    dibujar_o(cuadro, centros[i], celda, p, COLOR_O)

        # ---- Linea ganadora ----
        if estado["linea"]:
            a, c = centros[estado["linea"][0]], centros[estado["linea"][2]]
            dx, dy = c[0] - a[0], c[1] - a[1]
            largo = max(np.hypot(dx, dy), 1)
            extra = celda * 0.35
            ini = (a[0] - dx / largo * extra, a[1] - dy / largo * extra)
            fin = (c[0] + dx / largo * extra, c[1] + dy / largo * extra)
            p = min(max((ahora - estado["t_fin"] - DUR_TRAZO) / 0.35, 0), 1)
            if p > 0:
                punta = (ini[0] + (fin[0] - ini[0]) * p, ini[1] + (fin[1] - ini[1]) * p)
                cv2.line(cuadro, tuple(int(v) for v in ini), tuple(int(v) for v in punta), (30, 30, 30), 22, cv2.LINE_AA)
                cv2.line(cuadro, tuple(int(v) for v in ini), tuple(int(v) for v in punta), DORADO, 14, cv2.LINE_AA)
                if p < 1:
                    particulas.estallido(punta[0], punta[1], 3, 150)
                elif not estado.get("celebrado"):
                    estado["celebrado"] = True
                    for i in estado["linea"]:
                        particulas.estallido(*centros[i], 35, 330)

        # ---- Turno de la PC ----
        if contra_pc and not estado["fin"] and estado["turno"] == "O" and ahora - estado["t_turno"] > PIENSA:
            marcar(jugada_pc(estado["tablero"], "O", modo == "pc_imposible"), ahora)

        # ---- Fin de ronda: la siguiente empieza sola ----
        if estado["fin"] and ahora - estado["t_fin"] > PAUSA_FINAL:
            nueva_ronda("O" if estado["empezo"] == "X" else "X")
            estado["celebrado"] = False

        # ---- Paneles ----
        panel_transparente(cuadro, (0, 0, ancho, 64), (40, 20, 30), 0.85)
        rotulos.append(("Triki", (24, 10), 34, {"negrita": True}))
        rotulos.append(("tic tac toe", (130, 24), 18, {"color": (200, 200, 200)}))
        nombre_o = "PC" if contra_pc else "Jugador O"
        nombre_x = "Tú" if contra_pc else "Jugador X"
        if estado["fin"] == "empate":
            msg, color = "¡Empate!", BLANCO
        elif estado["fin"]:
            quien = nombre_x if estado["fin"] == "X" else nombre_o
            msg = "¡Ganó la PC!" if quien == "PC" else ("¡Ganaste!" if quien == "Tú" else f"¡Ganó {quien}!")
            color = COLOR_X if estado["fin"] == "X" else COLOR_O
        elif contra_pc and estado["turno"] == "O":
            msg, color = "La PC está pensando" + "." * (int(ahora * 3) % 4), COLOR_O
        else:
            msg = "Tu turno (X)" if contra_pc else f"Turno de {nombre_x if estado['turno'] == 'X' else nombre_o}"
            color = COLOR_X if estado["turno"] == "X" else COLOR_O
        rotulos.append((msg, (ancho / 2, 34), 32, {"centrado": True, "negrita": True, "color": color}))
        if estado["fin"]:
            falta = PAUSA_FINAL - (ahora - estado["t_fin"])
            rotulos.append((f"Otra ronda en {max(int(np.ceil(falta)), 1)}...", (ancho / 2, y0 + lado + 34), 22,
                            {"centrado": True}))

        # Marcador a la izquierda
        mx = max(int(x0 - 300), 20)
        panel_transparente(cuadro, (mx, 150, mx + 260, 400), (25, 15, 20), 0.6)
        rotulos.append(("Marcador", (mx + 130, 178), 24, {"centrado": True, "negrita": True}))
        for n, (clave, nombre, col) in enumerate(((("X", nombre_x, COLOR_X)), ("O", nombre_o, COLOR_O),
                                                  ("empate", "Empates", (220, 220, 220)))):
            y = 220 + n * 58
            rotulos.append((nombre, (mx + 24, y), 24, {"negrita": True, "color": col}))
            rotulos.append((str(marcador[clave]), (mx + 230, y + 15), 34,
                            {"centrado": True, "negrita": True, "color": col}))

        # Botones a la derecha
        for clave, texto in MODOS:
            boton(cuadro, botones[clave], texto, modo == clave, objetivo == ("boton", clave), rotulos)
        boton(cuadro, botones["reiniciar"], "Reiniciar marcador", False, objetivo == ("boton", "reiniciar"),
              rotulos)

        # ---- Pulsar: pellizco, dedo quieto o clic ----
        espera = ESPERA_CASILLA if objetivo and objetivo[0] == "casilla" else ESPERA_BOTON
        anterior = permanencia.objetivo
        progreso, disparo = permanencia.actualizar(objetivo, punto, ahora, espera)
        if objetivo and objetivo != anterior:
            sonar("tic")
        if objetivo and (pellizca or clic):
            disparo = True
            permanencia.hecho = True
        if disparo and objetivo:
            if objetivo[0] == "casilla":
                marcar(objetivo[1], ahora)
            elif objetivo[1] == "reiniciar":
                marcador.update(X=0, O=0, empate=0)
                nueva_ronda("X")
                sonar("empate")
            elif objetivo[1] != modo:
                modo = objetivo[1]
                marcador.update(X=0, O=0, empate=0)
                nueva_ronda("X")

        panel_transparente(cuadro, (0, alto - 50, ancho, alto), (20, 20, 20), 0.6)
        rotulos.append(("Pellizca sobre una casilla o deja el dedo quieto encima   ·   "
                        "Elige el modo a la derecha   ·   q: salir", (ancho / 2, alto - 25), 19, {"centrado": True}))
        textos(cuadro, rotulos)

        particulas.dibujar(cuadro, dt)
        if cursor is not None:
            c = tuple(int(v) for v in cursor)
            if progreso > 0:
                cv2.ellipse(cuadro, c, (30, 30), -90, 0, 360 * progreso, BLANCO, 6, cv2.LINE_AA)
            col = COLOR_X if estado["turno"] == "X" else COLOR_O
            cv2.circle(cuadro, c, 11, col, -1, cv2.LINE_AA)
            cv2.circle(cuadro, c, 11, BLANCO, 2, cv2.LINE_AA)

        cv2.imshow(ventana, cuadro)
        tecla = cv2.waitKey(1) & 0xFF
        cuadro = None
        if tecla in (ord("q"), 27) or cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break

    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
