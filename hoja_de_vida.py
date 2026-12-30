"""Hoja de vida interactiva: abre la carpeta Documentos con el dedo y explora el PDF.

- Deja el indice quieto sobre la carpeta y se abre (con sonido y particulas).
- Pasa de pagina con los botones (deja el dedo encima), deslizando la mano
  abierta hacia un lado, con las flechas del teclado o con clic. La hoja se
  voltea como en un libro.
- Senala con el indice (solo ese dedo) para ver una lupa.
- Deja el dedo quieto sobre una seccion (Perfil, Experiencia, Habilidades...)
  y sale como una tarjeta grande. Si es larga, sube o baja el dedo para leerla.
  Aleja el dedo para cerrarla.
- Deja el dedo sobre un enlace (GitHub, LinkedIn, portafolio) y se abre en el navegador.
- "Cerrar" guarda el documento en la carpeta. q o Esc: salir.

El documento es documentos/hoja_de_vida.pdf (o el primer PDF de esa carpeta).
Las secciones y enlaces se leen del propio PDF (barras de titulo y links).
"""
import time
import webbrowser
from collections import deque
from urllib.parse import urlparse

import cv2
import numpy as np

from comun import (CARPETA, DetectorManos, abrir_camara, adentro, dedos_levantados,
                   dibujar_esqueleto, panel_transparente, textos)

# Colores sacados del PDF (en BGR, como los usa OpenCV)
AZUL = (146, 57, 31)          # #1F3992, barras y titulos de la hoja de vida
AZUL_OSCURO = (105, 38, 20)
AZUL_CLARO = (205, 140, 90)
FONDO_HV = (241, 236, 233)    # #E9ECF1, fondo de la hoja
DORADO = (70, 200, 255)
GRIS = (95, 95, 95)
BLANCO = (255, 255, 255)

ESPERA_CARPETA = 1.0   # segundos con el dedo quieto encima para...
ESPERA_BOTON = 0.7     # ...pulsar un boton
ESPERA_SECCION = 0.8   # ...ampliar una seccion
ESPERA_ENLACE = 1.2    # ...abrir un enlace
QUIETO = 35            # pixeles que puede moverse el dedo y seguir "quieto"
DUR_ABRIR = 0.9
DUR_PAGINA = 0.65
DUR_TARJETA = 0.3
RESOLUCION = 3.0       # la pagina se dibuja 3 veces mas grande para lupa y tarjetas
LUPA = 2.4             # aumento de la lupa
RADIO_LUPA = 170
BARRA = 58             # alto de la barra azul de arriba
AYUDA = 56             # alto de la barra de ayuda de abajo


# ---------------------------------------------------------------- el PDF
def buscar_pdf():
    carpeta = CARPETA / "documentos"
    preferido = carpeta / "hoja_de_vida.pdf"
    if preferido.exists():
        return preferido
    pdfs = sorted(carpeta.glob("*.pdf")) if carpeta.exists() else []
    return pdfs[0] if pdfs else None


def _es_barra(dibujo):
    """Barras de titulo: rectangulos rellenos, bajitos, anchos y de color oscuro."""
    color, r = dibujo.get("fill"), dibujo["rect"]
    return bool(color) and 8 < r.height < 30 and r.width > 80 and sum(color) < 2.0


def _lineas(pagina):
    lineas = []
    for bloque in pagina.get_text("dict")["blocks"]:
        for linea in bloque.get("lines", []):
            texto = "".join(s["text"] for s in linea["spans"]).strip()
            if texto:
                tam = max(s["size"] for s in linea["spans"])
                lineas.append((tuple(linea["bbox"]), texto, tam))
    return lineas


def leer_secciones(pagina, ultima_por_columna):
    """Divide la pagina en secciones usando las barras de titulo de cada columna."""
    alto_pt = pagina.rect.height
    barras = sorted((tuple(d["rect"]) for d in pagina.get_drawings() if _es_barra(d)), key=lambda r: r[1])
    lineas = _lineas(pagina)
    imagenes = [tuple(i["bbox"]) for i in pagina.get_image_info()]
    columnas = []
    for r in sorted(barras):
        if not any(abs(r[0] - c[0]) < 10 for c in columnas):
            columnas.append((r[0], r[2]))

    def titulo_de(barra):
        for (x0, y0, x1, y1), texto, _ in lineas:
            if barra[0] <= (x0 + x1) / 2 <= barra[2] and barra[1] <= (y0 + y1) / 2 <= barra[3]:
                return texto.capitalize()
        return "Sección"

    secciones, encabezado = [], []
    for cx0, cx1 in columnas:
        clave = round(cx0 / 10)
        propias = [b for b in barras if abs(b[0] - cx0) < 10]
        en_columna = [l for l in lineas if cx0 - 2 <= (l[0][0] + l[0][2]) / 2 <= cx1 + 2]
        primera = propias[0][1] if propias else alto_pt
        arriba = [l[0] for l in en_columna if l[0][3] <= primera + 1]
        if arriba:
            if clave in ultima_por_columna:  # sigue la seccion de la pagina anterior
                secciones.append({"titulo": ultima_por_columna[clave] + " (continuación)",
                                  "rect": (cx0 - 1, min(r[1] for r in arriba) - 5, cx1 + 1,
                                           max(r[3] for r in arriba) + 5)})
            else:
                encabezado += arriba
        for i, barra in enumerate(propias):
            limite = propias[i + 1][1] if i + 1 < len(propias) else alto_pt
            debajo = [l[0][3] for l in en_columna if l[0][1] >= barra[3] - 1 and l[0][3] <= limite + 1]
            fondo = min(max(debajo + [barra[3]]) + 5, limite - 1)
            titulo = titulo_de(barra)
            secciones.append({"titulo": titulo, "rect": (cx0 - 1, barra[1] - 2, cx1 + 1, fondo)})
            ultima_por_columna[clave] = titulo
    if encabezado and columnas:
        tope = min(b[1] for b in barras) - 2
        cajas = encabezado + [im for im in imagenes if im[3] <= tope + 2]
        secciones.append({"titulo": "Contacto",
                          "rect": (min(c[0] for c in columnas) - 1, min(r[1] for r in cajas) - 6,
                                   max(c[1] for c in columnas) + 1, min(max(r[3] for r in cajas) + 6, tope))})
    return secciones


def nombre_enlace(uri):
    if uri.startswith("mailto:"):
        return "Escribir a " + uri[7:]
    partes = urlparse(uri)
    sitio = partes.netloc.replace("www.", "")
    ruta = partes.path.strip("/")
    if sitio == "github.com":
        return f"Abrir GitHub: {ruta}" if ruta else "Abrir GitHub"
    if sitio == "linkedin.com":
        return "Abrir LinkedIn"
    return f"Abrir {sitio}"


class Documento:
    def __init__(self, ruta, alto_hoja):
        import pymupdf
        self.paginas = []
        self.nombre = self.cargo = ""
        ultima_por_columna = {}
        with pymupdf.open(ruta) as doc:
            for n, pagina in enumerate(doc):
                self.ancho_pt = pagina.rect.width
                zoom = alto_hoja * RESOLUCION / pagina.rect.height
                pix = pagina.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
                rgb = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)
                grande = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
                ancho_hoja = round(pix.w * alto_hoja / pix.h)
                normal = cv2.resize(grande, (ancho_hoja, alto_hoja), interpolation=cv2.INTER_AREA)
                # Reverso: papel con el texto apenas transparentandose
                reverso = cv2.addWeighted(normal, 0.15, np.full_like(normal, FONDO_HV), 0.85, 0)
                self.paginas.append({
                    "normal": normal, "grande": grande, "reverso": reverso, "zoom": zoom,
                    "secciones": leer_secciones(pagina, ultima_por_columna),
                    "enlaces": [(tuple(l["from"]), l["uri"]) for l in pagina.get_links() if l.get("uri")],
                })
                if n == 0:
                    lineas = sorted(_lineas(pagina), key=lambda l: l[0][1])
                    if lineas:
                        principal = max(lineas, key=lambda l: l[2])
                        self.nombre = principal[1]
                        despues = [l for l in lineas if l[0][1] >= principal[0][3] - 1 and l is not principal]
                        self.cargo = despues[0][1] if despues else ""


class Vista:
    """Pasa de puntos del PDF a pixeles de la pantalla."""

    def __init__(self, caja, ancho_pt):
        self.x0, self.y0 = caja[0], caja[1]
        self.s = (caja[2] - caja[0]) / ancho_pt

    def pantalla(self, r):
        return (self.x0 + r[0] * self.s, self.y0 + r[1] * self.s,
                self.x0 + r[2] * self.s, self.y0 + r[3] * self.s)


# ---------------------------------------------------------------- dibujo
def suave(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def rebote(t):
    """Crece pasandose un poco y vuelve (para la entrada de la carpeta)."""
    t = min(max(t, 0.0), 1.0)
    c1 = 1.70158
    return 1 + (c1 + 1) * (t - 1) ** 3 + c1 * (t - 1) ** 2


def mezclar(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def pegar(img, hoja, caja, sombra=True):
    """Pega una imagen estirada a la caja (x0, y0, x1, y1), recortando lo que salga."""
    x0, y0, x1, y1 = (int(round(v)) for v in caja)
    w, h = x1 - x0, y1 - y0
    if w < 2 or h < 2:
        return
    if sombra:
        panel_transparente(img, (x0 + 10, y0 + 12, x1 + 10, y1 + 12), (0, 0, 0), 0.45)
    if (w, h) == (hoja.shape[1], hoja.shape[0]):
        pieza = hoja
    else:
        pieza = cv2.resize(hoja, (w, h), interpolation=cv2.INTER_AREA if w < hoja.shape[1] else cv2.INTER_LINEAR)
    alto, ancho = img.shape[:2]
    ax0, ay0, ax1, ay1 = max(x0, 0), max(y0, 0), min(x1, ancho), min(y1, alto)
    if ax1 > ax0 and ay1 > ay0:
        img[ay0:ay1, ax0:ax1] = pieza[ay0 - y0:ay1 - y0, ax0 - x0:ax1 - x0]


def pegar_cuadrilatero(img, src, quad):
    """Pega src deformada en perspectiva sobre un cuadrilatero (esquinas en orden horario)."""
    quad = np.float32(quad)
    alto, ancho = img.shape[:2]
    x0, y0 = np.floor(quad.min(0)).astype(int)
    x1, y1 = np.ceil(quad.max(0)).astype(int)
    cx0, cy0, cx1, cy1 = max(x0, 0), max(y0, 0), min(x1, ancho), min(y1, alto)
    if cx1 - cx0 < 2 or cy1 - cy0 < 2:
        return
    h, w = src.shape[:2]
    origen = np.float32([(0, 0), (w, 0), (w, h), (0, h)])
    destino = quad - np.float32([cx0, cy0])
    matriz = cv2.getPerspectiveTransform(origen, destino)
    tam = (cx1 - cx0, cy1 - cy0)
    deformada = cv2.warpPerspective(src, matriz, tam, flags=cv2.INTER_LINEAR)
    mascara = np.zeros((tam[1], tam[0]), np.uint8)
    cv2.fillConvexPoly(mascara, np.int32(np.round(destino)), 255, cv2.LINE_AA)
    zona = img[cy0:cy1, cx0:cx1]
    m = mascara > 127
    zona[m] = deformada[m]


def voltear(img, caja, abajo, arriba, reverso, angulo):
    """La hoja de 'abajo' queda plana; la de 'arriba' gira sobre el borde izquierdo.

    angulo 0 = plana encima, pi = volteada del todo hacia la izquierda.
    """
    x0, y0, x1, y1 = caja
    pegar(img, abajo, caja)
    s, c = np.sin(angulo), np.cos(angulo)
    panel_transparente(img, caja, (0, 0, 0), 0.30 * s)  # sombra que hace la hoja al levantarse
    xr = x0 + (x1 - x0) * c
    if abs(xr - x0) < 3:
        return
    crece = (y1 - y0) * 0.10 * s  # el borde que se acerca se ve mas grande
    quad = [(x0, y0), (xr, y0 - crece), (xr, y1 + crece), (x0, y1)]
    if c >= 0:
        src = cv2.convertScaleAbs(arriba, alpha=1 - 0.45 * s)
    else:
        src = cv2.convertScaleAbs(reverso, alpha=0.75 + 0.25 * -c)
    pegar_cuadrilatero(img, src, quad)


class Carpeta:
    """Carpeta azul con la primera pagina asomandose; se abre con 'apertura' de 0 a 1."""

    def __init__(self, centro, tam, miniatura):
        self.cx, self.cy = centro
        self.w = tam
        self.miniatura = miniatura

    @property
    def h(self):
        return self.w * 0.72

    @property
    def caja(self):
        x0, y0 = self.cx - self.w / 2, self.cy - self.h / 2
        return (x0, y0 - self.h * 0.12, x0 + self.w, y0 + self.h)

    def hoja(self, apertura):
        """Donde esta la hoja que se asoma (sube un poco al abrir)."""
        if self.miniatura is None:
            return None
        y0 = self.cy - self.h / 2
        ancho = self.w * 0.74
        alto = ancho * self.miniatura.shape[0] / self.miniatura.shape[1]
        arriba = y0 + self.h * 0.06 - apertura * self.h * 0.30
        return (self.cx - ancho / 2, arriba, self.cx + ancho / 2, arriba + alto)

    def dibujar(self, img, apertura, encima, rotulos, etiqueta=True):
        w, h = self.w, self.h
        if w < 10:
            return
        x0, y0 = self.cx - w / 2, self.cy - h / 2
        x1, y1 = x0 + w, y0 + h
        panel_transparente(img, (x0 + 14, y0 + 18, x1 + 14, y1 + 18), (0, 0, 0), 0.35)  # sombra
        if encima:  # brillo alrededor cuando el dedo esta encima
            borde = np.array([(x0 - 8, y1 + 8), (x0 - 8, y0 - h * 0.12 - 8), (x0 + w * 0.32 + 6, y0 - h * 0.12 - 8),
                              (x0 + w * 0.40 + 8, y0 - 8), (x1 + 8, y0 - 8), (x1 + 8, y1 + 8)], np.int32)
            cv2.fillPoly(img, [borde], AZUL_CLARO, cv2.LINE_AA)
        atras = np.array([(x0, y1), (x0, y0 - h * 0.12), (x0 + w * 0.32, y0 - h * 0.12),
                          (x0 + w * 0.40, y0), (x1, y0), (x1, y1)], np.int32)
        cv2.fillPoly(img, [atras], AZUL_OSCURO, cv2.LINE_AA)

        caja_hoja = self.hoja(apertura)
        if caja_hoja is not None:
            hx0, hy0, hx1, hy1 = caja_hoja
            alto_vis = int(min(hy1, y1 - h * 0.04) - hy0)
            if alto_vis > 2 and hx1 - hx0 > 2:
                pieza = cv2.resize(self.miniatura, (int(hx1 - hx0), int(hy1 - hy0)), interpolation=cv2.INTER_AREA)
                pegar(img, pieza[:alto_vis], (hx0, hy0, hx1, hy0 + alto_vis), sombra=False)

        # Tapa de adelante: al abrir baja y se abre hacia los lados (perspectiva)
        arriba = y0 + h * (0.24 + 0.42 * apertura)
        lado = w * 0.07 * apertura
        tapa = np.array([(x0, y1), (x0 - lado, arriba), (x1 + lado, arriba), (x1, y1)], np.int32)
        cv2.fillPoly(img, [tapa], AZUL, cv2.LINE_AA)
        cv2.line(img, (int(x0 - lado), int(arriba)), (int(x1 + lado), int(arriba)), AZUL_CLARO, 3, cv2.LINE_AA)
        if etiqueta:
            rotulos.append(("Documentos", (self.cx, (arriba + y1) / 2), max(18, int(w * 0.11)),
                            {"centrado": True, "negrita": True}))


def dibujar_lupa(img, grande, caja, punto):
    r = RADIO_LUPA
    x0, y0, x1, y1 = caja
    gh, gw = grande.shape[:2]
    lado = int(2 * r * (gw / (x1 - x0)) / LUPA)  # trozo de la pagina grande que cabe en la lupa
    gx = int((punto[0] - x0) / (x1 - x0) * gw) - lado // 2
    gy = int((punto[1] - y0) / (y1 - y0) * gh) - lado // 2
    trozo = np.full((lado, lado, 3), FONDO_HV, np.uint8)
    sx0, sy0, sx1, sy1 = max(gx, 0), max(gy, 0), min(gx + lado, gw), min(gy + lado, gh)
    if sx1 > sx0 and sy1 > sy0:
        trozo[sy0 - gy:sy1 - gy, sx0 - gx:sx1 - gx] = grande[sy0:sy1, sx0:sx1]
    lente = cv2.resize(trozo, (2 * r, 2 * r), interpolation=cv2.INTER_AREA)
    mascara = np.zeros((2 * r, 2 * r), np.uint8)
    cv2.circle(mascara, (r, r), r, 255, -1, cv2.LINE_AA)
    cx, cy = int(punto[0]), int(punto[1])
    alto, ancho = img.shape[:2]
    ax0, ay0, ax1, ay1 = max(cx - r, 0), max(cy - r, 0), min(cx + r, ancho), min(cy + r, alto)
    if ax1 <= ax0 or ay1 <= ay0:
        return
    zona = img[ay0:ay1, ax0:ax1]
    m = mascara[ay0 - cy + r:ay1 - cy + r, ax0 - cx + r:ax1 - cx + r] > 127
    zona[m] = lente[ay0 - cy + r:ay1 - cy + r, ax0 - cx + r:ax1 - cx + r][m]
    cv2.circle(img, (cx, cy), r, AZUL, 6, cv2.LINE_AA)
    cv2.circle(img, (cx, cy), r + 4, BLANCO, 2, cv2.LINE_AA)


def boton(img, caja, flecha, texto, activo, encima, rotulos):
    color = (AZUL_CLARO if encima else AZUL) if activo else GRIS
    panel_transparente(img, caja, color, 0.92)
    if encima and activo:
        cv2.rectangle(img, (int(caja[0]), int(caja[1])), (int(caja[2]), int(caja[3])), BLANCO, 2, cv2.LINE_AA)
    cx, cy = (caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2
    color_texto = BLANCO if activo else (190, 190, 190)
    if flecha:
        rotulos.append((flecha, (cx, cy - 16), 64, {"centrado": True, "negrita": True, "color": color_texto}))
        rotulos.append((texto, (cx, cy + 34), 20, {"centrado": True, "negrita": True, "color": color_texto}))
    else:
        rotulos.append((texto, (cx, cy), 20, {"centrado": True, "negrita": True, "color": color_texto}))


def etiqueta(img, texto, x, y, tam, rotulos, color=AZUL):
    """Cajita azul con texto blanco; (x, y) es la esquina inferior izquierda."""
    ancho = int(len(texto) * tam * 0.55) + 24
    panel_transparente(img, (x, y - tam - 14, x + ancho, y), color, 0.95)
    rotulos.append((texto, (x + 12, y - tam - 10), tam, {"negrita": True}))


class Tarjeta:
    """Una seccion de la hoja ampliada, que sale de su sitio y se puede desplazar."""

    def __init__(self, datos, seccion, vista, area, ahora):
        self.titulo, self.rect_pt = seccion["titulo"], seccion["rect"]
        x0, y0, x1, y1 = self.rect_pt
        ancho_max, alto_max = area[2] - area[0], area[3] - area[1]
        self.esc = min(ancho_max / (x1 - x0), 2.3)  # pixeles por punto del PDF
        z = datos["zoom"]
        g = datos["grande"]
        recorte = g[max(int(y0 * z), 0):int(y1 * z), max(int(x0 * z), 0):int(x1 * z)]
        tam = (max(round((x1 - x0) * self.esc), 2), max(round((y1 - y0) * self.esc), 2))
        self.img = cv2.resize(recorte, tam, interpolation=cv2.INTER_AREA if self.esc < z else cv2.INTER_CUBIC)
        self.alto_vis = min(self.img.shape[0], alto_max)
        cx, cy = (area[0] + area[2]) / 2, (area[1] + area[3]) / 2
        w = self.img.shape[1]
        self.caja = (cx - w / 2, cy - self.alto_vis / 2, cx + w / 2, cy + self.alto_vis / 2)
        self.origen = vista.pantalla(self.rect_pt)
        self.desplaz = 0.0
        self.ancla_y = None  # altura del dedo al abrir: desde ahi se cuenta el desplazamiento
        self.t0, self.cerrando, self.fuera_desde = ahora, None, None

    @property
    def sobra(self):
        return self.img.shape[0] - self.alto_vis

    def progreso(self, ahora):
        if self.cerrando is None:
            return suave((ahora - self.t0) / DUR_TARJETA)
        return 1 - suave((ahora - self.cerrando) / DUR_TARJETA)

    def terminada(self, ahora):
        return self.cerrando is not None and ahora - self.cerrando >= DUR_TARJETA

    def cerrar(self, ahora):
        if self.cerrando is None:
            self.cerrando = ahora - DUR_TARJETA * (1 - self.progreso(ahora))

    def vigilar(self, punto, ahora):
        """Desplaza con la altura del dedo y se cierra si el dedo se va."""
        dentro = punto is not None and (adentro(self.caja, punto) or adentro(self.origen, punto))
        if dentro:
            self.fuera_desde = None
            if self.ancla_y is None:
                self.ancla_y = punto[1]
            if self.sobra > 0 and adentro(self.caja, punto):
                # Bajar el dedo 40 % del alto de la tarjeta recorre todo el texto
                objetivo = (punto[1] - self.ancla_y) / (self.alto_vis * 0.4) * self.sobra
                objetivo = min(max(objetivo, 0), self.sobra)
                self.desplaz += (objetivo - self.desplaz) * 0.2
        else:
            self.fuera_desde = self.fuera_desde or ahora
            if ahora - self.fuera_desde > (0.45 if punto is not None else 0.9):
                self.cerrar(ahora)

    def a_pdf(self, punto):
        x0, y0 = self.rect_pt[:2]
        return (x0 + (punto[0] - self.caja[0]) / self.esc,
                y0 + (punto[1] - self.caja[1] + self.desplaz) / self.esc)

    def dibujar(self, img, ahora, rotulos):
        a = self.progreso(ahora)
        caja = mezclar(self.origen, self.caja, a)
        off = int(self.desplaz)
        ventana = self.img[off:off + self.alto_vis]
        x0, y0, x1, y1 = caja
        panel_transparente(img, (x0 - 8, y0 - 8, x1 + 8, y1 + 8), AZUL, 0.95)
        pegar(img, ventana, caja)
        if a > 0.85:
            etiqueta(img, self.titulo, int(x0 - 8), int(y0 - 10), 20, rotulos)
            if self.sobra > 0:  # barra de desplazamiento
                cv2.rectangle(img, (int(x1 + 14), int(y0)), (int(x1 + 22), int(y1)), (90, 90, 90), -1)
                pos = y0 + (y1 - y0) * (self.desplaz / self.img.shape[0])
                largo = (y1 - y0) * self.alto_vis / self.img.shape[0]
                cv2.rectangle(img, (int(x1 + 14), int(pos)), (int(x1 + 22), int(pos + largo)), BLANCO, -1)


class Particulas:
    def __init__(self):
        self.lista = []  # [x, y, vx, vy, vida, vida_inicial, tam, color, gravedad]
        self.rng = np.random.default_rng()

    def estallido(self, x, y, n, fuerza=320):
        for _ in range(n):
            ang = self.rng.uniform(0, 2 * np.pi)
            v = self.rng.uniform(0.3, 1.0) * fuerza
            vida = self.rng.uniform(0.6, 1.2)
            color = (AZUL_CLARO, BLANCO, DORADO)[self.rng.integers(3)]
            self.lista.append([x, y, np.cos(ang) * v, np.sin(ang) * v - fuerza * 0.4, vida, vida,
                               self.rng.uniform(3, 7), color, 420])

    def rastro(self, x, y):
        vida = self.rng.uniform(0.35, 0.6)
        color = (AZUL_CLARO, BLANCO)[self.rng.integers(2)]
        self.lista.append([x + self.rng.normal(0, 4), y + self.rng.normal(0, 4), self.rng.normal(0, 25),
                           self.rng.normal(-20, 15), vida, vida, self.rng.uniform(2, 5), color, 0])

    def dibujar(self, img, dt):
        vivas = []
        for p in self.lista:
            p[0] += p[2] * dt
            p[1] += p[3] * dt
            p[3] += p[8] * dt
            p[4] -= dt
            if p[4] > 0:
                r = max(1, int(p[6] * p[4] / p[5]))
                cv2.circle(img, (int(p[0]), int(p[1])), r, p[7], -1, cv2.LINE_AA)
                vivas.append(p)
        self.lista = vivas[-400:]


class Permanencia:
    """Pulsar dejando el dedo quieto encima: devuelve el progreso y si ya se disparo."""

    def __init__(self):
        self.objetivo, self.desde, self.hecho, self.ancla = None, 0.0, False, None

    def actualizar(self, objetivo, punto, ahora, espera):
        movido = (punto is not None and self.ancla is not None
                  and np.hypot(*(np.asarray(punto) - self.ancla)) > QUIETO)
        if objetivo != self.objetivo or movido:
            if objetivo != self.objetivo:
                self.hecho = False  # no repite hasta que el dedo salga y vuelva a entrar
            self.objetivo, self.desde = objetivo, ahora
            self.ancla = None if punto is None else np.asarray(punto, float)
        if objetivo is None or self.hecho:
            return 0.0, False
        progreso = (ahora - self.desde) / espera
        if progreso >= 1:
            self.hecho = True
            return 1.0, True
        return progreso, False


class Deslizar:
    """Mano abierta que se mueve rapido hacia un lado: -1 (izquierda) o +1 (derecha)."""

    def __init__(self, ancho):
        self.ancho = ancho
        self.puntos = deque()
        self.ultimo = 0.0

    def actualizar(self, centro, abierta, ahora):
        if not abierta or centro is None:
            self.puntos.clear()
            return 0
        self.puntos.append((ahora, centro[0], centro[1]))
        while self.puntos and ahora - self.puntos[0][0] > 0.4:
            self.puntos.popleft()
        if ahora - self.ultimo < 0.8 or len(self.puntos) < 3:
            return 0
        dx = self.puntos[-1][1] - self.puntos[0][1]
        dy = self.puntos[-1][2] - self.puntos[0][2]
        if abs(dx) > 0.22 * self.ancho and abs(dy) < 0.6 * abs(dx):
            self.ultimo = ahora
            self.puntos.clear()
            return 1 if dx > 0 else -1
        return 0


def crear_sonidos():
    """Sonidos sintetizados (sin archivos). Si no hay audio, el modo funciona en silencio."""
    try:
        from comun import crear_sonido, iniciar_sonido, tiempo
        iniciar_sonido()
    except Exception:
        return {}
    rng = np.random.default_rng(7)

    def norm(x):
        return x / (np.abs(x).max() + 1e-9)

    def suavizar(x, k):
        return np.convolve(x, np.ones(k) / k, mode="same")

    def campana(f, t, caida):
        return np.sin(2 * np.pi * f * t) * np.exp(-t * caida) * np.minimum(t / 0.004, 1)

    def nota(f, t, desde, caida=5):
        return np.where(t >= desde, campana(f, np.maximum(t - desde, 0), caida), 0)

    t = tiempo(0.35)
    hoja = norm(suavizar(rng.standard_normal(len(t)), 7)) * np.sin(np.pi * t / 0.35) ** 2 * (1 - t / 0.5)
    t = tiempo(1.0)
    soplo = norm(suavizar(rng.standard_normal(len(t)), 25)) * np.exp(-((t - 0.16) / 0.08) ** 2)
    abrir = 0.7 * soplo + 0.5 * nota(784, t, 0.12) + 0.45 * nota(1175, t, 0.22)
    cerrar = 0.7 * soplo + 0.5 * nota(1175, t, 0.05) + 0.45 * nota(784, t, 0.15)
    enlace = nota(659, t, 0) + nota(880, t, 0.08) + nota(1319, t, 0.16)
    t = tiempo(0.3)
    pop = campana(880, t, 14) + 0.5 * campana(1760, t, 20)
    t = tiempo(0.05)
    tic = campana(2200, t, 90)
    try:
        return {"hoja": crear_sonido(hoja, 0.35), "abrir": crear_sonido(abrir, 0.45),
                "cerrar": crear_sonido(cerrar, 0.4), "pop": crear_sonido(pop, 0.3),
                "tic": crear_sonido(tic, 0.12), "enlace": crear_sonido(enlace, 0.4)}
    except Exception:
        return {}


# ---------------------------------------------------------------- programa
def main():
    camara = abrir_camara()
    ok, cuadro = camara.read()
    if not ok:
        raise SystemExit("No se pudo leer la camara.")
    alto, ancho = cuadro.shape[:2]

    ruta = buscar_pdf()
    alto_hoja = alto - BARRA - AYUDA - 40
    doc = Documento(ruta, alto_hoja) if ruta else None
    paginas = doc.paginas if doc else []
    nombre = "Hoja de vida" if ruta and ruta.stem == "hoja_de_vida" else (ruta.stem if ruta else "")
    ancho_hoja = paginas[0]["normal"].shape[1] if paginas else int(alto_hoja * 0.77)
    caja_hoja = ((ancho - ancho_hoja) / 2, BARRA + 10, (ancho + ancho_hoja) / 2, BARRA + 10 + alto_hoja)
    vista = Vista(caja_hoja, doc.ancho_pt) if doc else None
    medio = (caja_hoja[1] + caja_hoja[3]) / 2
    cajas = {
        "anterior": (caja_hoja[0] - 190, medio - 70, caja_hoja[0] - 30, medio + 70),
        "siguiente": (caja_hoja[2] + 30, medio - 70, caja_hoja[2] + 190, medio + 70),
        "cerrar": (ancho - 180, 9, ancho - 14, BARRA - 9),
    }
    area_tarjeta = (60, BARRA + 52, ancho - 60, alto - AYUDA - 16)
    tam_carpeta = min(320, ancho * 0.25)
    centro_carpeta = (ancho / 2, alto * 0.45)
    carpeta = Carpeta(centro_carpeta, tam_carpeta, paginas[0]["normal"] if paginas else None)

    detector = DetectorManos(num_manos=1)
    sonidos = crear_sonidos()
    particulas = Particulas()
    permanencia = Permanencia()
    deslizar = Deslizar(ancho)
    estado, t_estado, t_intro = "carpeta", 0.0, time.monotonic()
    pagina, cambio, tarjeta = 0, None, None  # cambio = (desde, hacia, inicio, direccion)
    cursor, aviso = None, None
    tam_actual = tam_carpeta
    raton = {"pos": None, "clic": False}
    antes = time.monotonic()

    def sonar(nombre_sonido):
        if nombre_sonido in sonidos:
            sonidos[nombre_sonido].play()

    ventana = "Hoja de vida (q para salir)"
    cv2.namedWindow(ventana)

    def al_raton(evento, x, y, *_):
        raton["pos"] = (x, y)
        if evento == cv2.EVENT_LBUTTONDOWN:
            raton["clic"] = True
    cv2.setMouseCallback(ventana, al_raton)

    def ir_a(direccion, ahora):
        nonlocal pagina, cambio, tarjeta
        destino = pagina + direccion
        if estado != "documento" or cambio or not 0 <= destino < len(paginas):
            return
        cambio = (pagina, destino, ahora, direccion)
        pagina, tarjeta = destino, None
        sonar("hoja")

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

        # ---- La mano: cursor (punta del indice), lupa y deslizar ----
        senalando, centro_palma, abierta = False, None, False
        if manos:
            _, pts, _ = manos[0]
            d = dedos_levantados(pts)
            cursor = pts[8] if cursor is None else cursor * 0.5 + pts[8] * 0.5
            senalando = d[1] and not d[2] and not d[3]
            abierta = sum(d[1:]) >= 4
            centro_palma = pts[[0, 5, 9, 13, 17]].mean(0)
        else:
            cursor = None
        punto = cursor if cursor is not None else (np.array(raton["pos"], float) if raton["pos"] else None)
        clic, raton["clic"] = raton["clic"], False
        datos = paginas[pagina] if paginas else None

        # ---- Fondo ----
        if estado == "carpeta":
            panel_transparente(cuadro, (0, 0, ancho, alto), (30, 20, 10), 0.25)
            if manos:
                dibujar_esqueleto(cuadro, manos[0][1], (230, 230, 230), 2)
        else:
            p = 1.0 if estado == "documento" else suave((ahora - t_estado) / DUR_ABRIR * 1.4 - 0.4)
            if estado == "cerrando":
                p = 1 - p
            panel_transparente(cuadro, (0, 0, ancho, alto), (25, 18, 12), 0.25 + 0.4 * p)

        panel_transparente(cuadro, (0, 0, ancho, BARRA), AZUL, 0.94)
        titulo = "Documentos" if estado == "carpeta" else f"Documentos  ›  {nombre}"
        rotulos.append((titulo, (22, 12), 26, {"negrita": True}))

        objetivo, lupa = None, False
        if estado == "carpeta":
            # Entrada con rebote, flota suave y crece cuando el dedo esta encima
            entrada = rebote((ahora - t_intro) / 0.7)
            encima = punto is not None and adentro(carpeta.caja, punto) and bool(paginas)
            tam_actual += ((tam_carpeta * (1.08 if encima else 1.0)) - tam_actual) * 0.25
            carpeta.w = tam_actual * entrada
            carpeta.cy = centro_carpeta[1] + 6 * np.sin(ahora * 2.2)
            if encima:
                objetivo = "carpeta"
            carpeta.dibujar(cuadro, 0.0, encima, rotulos)
            if doc and doc.nombre:  # nombre y cargo que se escriben solos
                letras = int(max(ahora - t_intro - 0.5, 0) * 32)
                y_texto = centro_carpeta[1] + tam_carpeta * 0.36 + 70
                cursor_txt = "|" if letras < len(doc.nombre) + len(doc.cargo) and int(ahora * 3) % 2 else ""
                rotulos.append((doc.nombre[:letras] + (cursor_txt if letras <= len(doc.nombre) else ""),
                                (ancho / 2, y_texto), 34, {"centrado": True, "negrita": True}))
                resto = max(letras - len(doc.nombre), 0)
                if resto:
                    rotulos.append((doc.cargo[:resto] + cursor_txt, (ancho / 2, y_texto + 44), 22,
                                    {"centrado": True, "color": (255, 215, 170)}))
            if not paginas:
                rotulos.append(("No encontré ningún PDF en la carpeta documentos/", (ancho / 2, alto * 0.86), 26,
                                {"centrado": True, "negrita": True, "color": (120, 180, 255)}))

        elif estado in ("abriendo", "cerrando"):
            p = (ahora - t_estado) / DUR_ABRIR
            if p >= 1:
                if estado == "abriendo":
                    estado = "documento"
                else:
                    estado, t_intro = "carpeta", ahora
                t_estado = ahora
                permanencia.objetivo = "inicio"  # que no pulse nada justo al terminar
            else:
                if estado == "cerrando":
                    p = 1 - p
                apertura = suave(p / 0.35)
                crecer = suave((p - 0.3) / 0.7)
                saliendo = crecer > 0.05  # la hoja pasa delante de la tapa cuando empieza a salir
                carpeta.dibujar(cuadro, apertura, False, rotulos, etiqueta=not saliendo)
                if saliendo:
                    pegar(cuadro, datos["normal"], mezclar(carpeta.hoja(apertura), caja_hoja, crecer))

        if estado == "documento":
            # Paginas: plana, o volteandose como un libro
            if cambio:
                desde, hacia, inicio, direccion = cambio
                s = suave((ahora - inicio) / DUR_PAGINA)
                if direccion > 0:
                    voltear(cuadro, caja_hoja, paginas[hacia]["normal"], paginas[desde]["normal"],
                            paginas[desde]["reverso"], np.pi * s)
                else:
                    voltear(cuadro, caja_hoja, paginas[desde]["normal"], paginas[hacia]["normal"],
                            paginas[hacia]["reverso"], np.pi * (1 - s))
                if s >= 1:
                    cambio = None
            else:
                pegar(cuadro, datos["normal"], caja_hoja)

            hay = {"anterior": pagina > 0, "siguiente": pagina < len(paginas) - 1, "cerrar": True}
            if tarjeta is None and not cambio and punto is not None:
                for clave, caja in cajas.items():
                    if hay[clave] and adentro(caja, punto):
                        objetivo = clave
                if objetivo is None:
                    for rect, uri in datos["enlaces"]:
                        if adentro(vista.pantalla(rect), punto):
                            objetivo = ("enlace", uri)
                if objetivo is None:
                    for i, sec in enumerate(datos["secciones"]):
                        if adentro(vista.pantalla(sec["rect"]), punto):
                            objetivo = ("seccion", i)
                            break
                # Resaltar lo que esta bajo el dedo
                if isinstance(objetivo, tuple) and objetivo[0] == "seccion":
                    sec = datos["secciones"][objetivo[1]]
                    x0, y0, x1, y1 = (int(v) for v in vista.pantalla(sec["rect"]))
                    panel_transparente(cuadro, (x0, y0, x1, y1), AZUL_CLARO, 0.12)
                    cv2.rectangle(cuadro, (x0, y0), (x1, y1), AZUL_CLARO, 2, cv2.LINE_AA)
                    etiqueta(cuadro, sec["titulo"], x0, y0 - 2, 16, rotulos)
                if isinstance(objetivo, tuple) and objetivo[0] == "enlace":
                    rect = next(r for r, u in datos["enlaces"] if u == objetivo[1])
                    x0, y0, x1, y1 = (int(v) for v in vista.pantalla(rect))
                    panel_transparente(cuadro, (x0 - 3, y0 - 2, x1 + 3, y1 + 2), DORADO, 0.35)
                    cv2.rectangle(cuadro, (x0 - 3, y0 - 2), (x1 + 3, y1 + 2), DORADO, 2, cv2.LINE_AA)
                    etiqueta(cuadro, nombre_enlace(objetivo[1]), x0, y0 - 6, 16, rotulos)
                lupa = (senalando and adentro(caja_hoja, punto)
                        and (objetivo is None or objetivo[0] == "seccion"))

            if tarjeta is None:  # con la tarjeta abierta no se pasa de pagina
                boton(cuadro, cajas["anterior"], "‹", "Anterior", hay["anterior"], objetivo == "anterior", rotulos)
                boton(cuadro, cajas["siguiente"], "›", "Siguiente", hay["siguiente"], objetivo == "siguiente", rotulos)
            boton(cuadro, cajas["cerrar"], None, "Cerrar", True, objetivo == "cerrar", rotulos)
            rotulos.append((f"Página {pagina + 1} de {len(paginas)}", (cajas["cerrar"][0] - 190, 15), 22,
                            {"negrita": True}))
            for i in range(len(paginas)):
                c = (int(ancho / 2 + (i - (len(paginas) - 1) / 2) * 26), int(caja_hoja[3] + 16))
                cv2.circle(cuadro, c, 7 if i == pagina else 5, BLANCO if i == pagina else (170, 170, 170), -1, cv2.LINE_AA)

            if lupa:
                dibujar_lupa(cuadro, datos["grande"], caja_hoja, punto)

            if tarjeta:
                a = tarjeta.progreso(ahora)
                panel_transparente(cuadro, (0, BARRA, ancho, alto - AYUDA), (20, 12, 5), 0.55 * a)
                tarjeta.vigilar(punto, ahora)
                tarjeta.dibujar(cuadro, ahora, rotulos)
                if punto is not None and adentro(tarjeta.caja, punto) and a > 0.9:  # enlaces dentro de la tarjeta
                    p_pdf = tarjeta.a_pdf(punto)
                    for rect, uri in datos["enlaces"]:
                        if adentro(rect, p_pdf):
                            objetivo = ("enlace", uri)
                            esc, (cx0, cy0) = tarjeta.esc, tarjeta.caja[:2]
                            x0 = int(cx0 + (rect[0] - tarjeta.rect_pt[0]) * esc)
                            y0 = int(cy0 + (rect[1] - tarjeta.rect_pt[1]) * esc - tarjeta.desplaz)
                            x1 = int(cx0 + (rect[2] - tarjeta.rect_pt[0]) * esc)
                            y1 = int(cy0 + (rect[3] - tarjeta.rect_pt[1]) * esc - tarjeta.desplaz)
                            cv2.rectangle(cuadro, (x0 - 3, y0 - 2), (x1 + 3, y1 + 2), DORADO, 3, cv2.LINE_AA)
                            etiqueta(cuadro, nombre_enlace(uri), x0, y0 - 6, 18, rotulos)
                if tarjeta.terminada(ahora):
                    tarjeta = None
            else:
                direccion = deslizar.actualizar(centro_palma, abierta, ahora)
                if direccion:
                    ir_a(-direccion, ahora)  # mano hacia la izquierda = pagina siguiente

        # ---- Pulsar: dedo quieto encima o clic ----
        if isinstance(objetivo, tuple):
            espera = ESPERA_ENLACE if objetivo[0] == "enlace" else ESPERA_SECCION
        else:
            espera = ESPERA_CARPETA if objetivo == "carpeta" else ESPERA_BOTON
        anterior_obj = permanencia.objetivo
        progreso, disparo = permanencia.actualizar(objetivo, punto, ahora, espera)
        if objetivo != anterior_obj and objetivo is not None and not (
                isinstance(objetivo, tuple) and objetivo[0] == "seccion"):
            sonar("tic")
        if clic and objetivo:
            disparo = True
        if disparo:
            if objetivo == "carpeta":
                estado, t_estado, pagina = "abriendo", ahora, 0
                sonar("abrir")
                particulas.estallido(carpeta.cx, carpeta.cy, 70)
            elif objetivo == "anterior":
                ir_a(-1, ahora)
            elif objetivo == "siguiente":
                ir_a(1, ahora)
            elif objetivo == "cerrar":
                estado, t_estado, cambio, tarjeta = "cerrando", ahora, None, None
                sonar("cerrar")
            elif objetivo[0] == "enlace":
                webbrowser.open(objetivo[1])
                sonar("enlace")
                particulas.estallido(punto[0], punto[1], 40, 240)
                aviso = (nombre_enlace(objetivo[1]).replace("Abrir", "Abriendo", 1) + " en el navegador...",
                         ahora + 2.5)
            elif objetivo[0] == "seccion":
                tarjeta = Tarjeta(datos, datos["secciones"][objetivo[1]], vista, area_tarjeta, ahora)
                sonar("pop")
                x0, y0, x1, y1 = vista.pantalla(tarjeta.rect_pt)
                particulas.estallido((x0 + x1) / 2, (y0 + y1) / 2, 30, 220)

        # ---- Ayuda de abajo y avisos ----
        panel_transparente(cuadro, (0, alto - AYUDA, ancho, alto), (20, 20, 20), 0.6)
        if estado == "carpeta":
            ayuda = "Deja el dedo índice sobre la carpeta para abrir la hoja de vida   ·   q: salir"
        elif tarjeta:
            ayuda = "Sube o baja el dedo para leer   ·   Aleja el dedo para cerrar la tarjeta"
        else:
            ayuda = ("Señala para la lupa   ·   Quédate quieto sobre una sección para ampliarla   ·   "
                     "Desliza la mano para pasar página")
        rotulos.append((ayuda, (ancho / 2, alto - AYUDA / 2), 19, {"centrado": True}))
        if aviso and ahora < aviso[1]:
            x_aviso = int(ancho / 2 - (len(aviso[0]) * 11 + 24) / 2)
            etiqueta(cuadro, aviso[0], x_aviso, BARRA + 46, 20, rotulos)
            cv2.rectangle(cuadro, (x_aviso, BARRA + 12), (x_aviso + len(aviso[0]) * 11 + 24, BARRA + 46),
                          DORADO, 2, cv2.LINE_AA)
        textos(cuadro, rotulos)

        # ---- Particulas, cursor y anillo de progreso ----
        if cursor is not None and not lupa and tarjeta is None:
            particulas.rastro(*cursor)
        particulas.dibujar(cuadro, dt)
        if cursor is not None:
            c = tuple(int(v) for v in cursor)
            if progreso > 0:
                cv2.ellipse(cuadro, c, (30, 30), -90, 0, 360 * progreso, BLANCO, 6, cv2.LINE_AA)
            if not lupa:
                cv2.circle(cuadro, c, 11, AZUL, -1, cv2.LINE_AA)
                cv2.circle(cuadro, c, 11, BLANCO, 2, cv2.LINE_AA)

        cv2.imshow(ventana, cuadro)
        tecla = cv2.waitKeyEx(1)
        cuadro = None
        if tecla in (ord("q"), 27) or cv2.getWindowProperty(ventana, cv2.WND_PROP_VISIBLE) < 1:
            break
        if tecla in (0x270000, ord(" ")):
            ir_a(1, ahora)
        elif tecla == 0x250000:
            ir_a(-1, ahora)
        elif tecla == 13 and estado == "carpeta" and paginas:
            estado, t_estado, pagina = "abriendo", ahora, 0
            sonar("abrir")
            particulas.estallido(carpeta.cx, carpeta.cy, 70)
        elif tecla == 8 and estado == "documento":
            if tarjeta:
                tarjeta.cerrar(ahora)
            else:
                estado, t_estado, cambio = "cerrando", ahora, None
                sonar("cerrar")

    detector.cerrar()
    camara.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
