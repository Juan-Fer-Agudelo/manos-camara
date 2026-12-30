"""Crea web/public/hoja_de_vida.pdf: una hoja de vida DE EJEMPLO con datos ficticios.

Usa el mismo diseño que espera el modo "Hoja de vida" (fondo #E9ECF1, barras de
título azules #1F3992 en dos columnas, nombre grande arriba y enlaces reales).
Para mostrar tu propia hoja de vida, reemplaza el PDF generado por el tuyo
(sin teléfonos ni datos de referencias si el sitio es público).

Uso (desde la raíz del proyecto):
    .venv\\Scripts\\python.exe web\\scripts\\crear_hoja_ejemplo.py
"""
from pathlib import Path

import pymupdf

SALIDA = Path(__file__).resolve().parents[1] / "public" / "hoja_de_vida.pdf"

ANCHO, ALTO = 595, 842  # A4 en puntos
FONDO = (0xE9 / 255, 0xEC / 255, 0xF1 / 255)
AZUL = (0x1F / 255, 0x39 / 255, 0x92 / 255)
TEXTO = (0.13, 0.15, 0.2)
GRIS = (0.35, 0.38, 0.45)
BLANCO = (1, 1, 1)

IZQ = (36, 206)    # columna izquierda (x0, x1)
DER = (224, 559)   # columna derecha
BARRA = 20         # alto de las barras de título

# Se incrusta Arial (si está instalada) para que el PDF se vea igual en cualquier navegador;
# si no está, se usan las fuentes estándar del PDF (Helvetica).
ARCHIVOS = {"helv": Path("C:/Windows/Fonts/arial.ttf"), "hebo": Path("C:/Windows/Fonts/arialbd.ttf")}
FUENTES = {clave: pymupdf.Font(fontfile=str(r)) for clave, r in ARCHIVOS.items() if r.exists()}
if len(FUENTES) < len(ARCHIVOS):
    FUENTES = {}


def largo(texto, fuente, tam):
    if FUENTES:
        return FUENTES[fuente].text_length(texto, fontsize=tam)
    return pymupdf.get_text_length(texto, fontname=fuente, fontsize=tam)


def escribir(pagina, punto, texto, fuente="helv", tam=10.5, color=TEXTO):
    if FUENTES:
        nombre = "ArialHV" if fuente == "helv" else "ArialNegritaHV"
        pagina.insert_text(punto, texto, fontname=nombre, fontfile=str(ARCHIVOS[fuente]), fontsize=tam, color=color)
    else:
        pagina.insert_text(punto, texto, fontname=fuente, fontsize=tam, color=color)


def envolver(texto, ancho, fuente, tam):
    palabras, lineas, actual = texto.split(), [], ""
    for palabra in palabras:
        prueba = f"{actual} {palabra}".strip()
        if largo(prueba, fuente, tam) <= ancho:
            actual = prueba
        else:
            lineas.append(actual)
            actual = palabra
    if actual:
        lineas.append(actual)
    return lineas


class Columna:
    def __init__(self, pagina, x, y):
        self.p, (self.x0, self.x1), self.y = pagina, x, y

    def barra(self, titulo):
        self.y += 16
        self.p.draw_rect(pymupdf.Rect(self.x0, self.y, self.x1, self.y + BARRA), color=None, fill=AZUL)
        escribir(self.p, (self.x0 + 8, self.y + 14.2), titulo.upper(), "hebo", 11, BLANCO)
        self.y += BARRA + 8

    def parrafo(self, texto, tam=10.5, fuente="helv", color=TEXTO, sangria=0, espacio=3):
        for linea in envolver(texto, self.x1 - self.x0 - sangria, fuente, tam):
            self.y += tam + 4.5
            escribir(self.p, (self.x0 + sangria, self.y), linea, fuente, tam, color)
        self.y += espacio

    def vineta(self, texto, tam=10.5):
        escribir(self.p, (self.x0 + 2, self.y + tam + 4.5), "•", "helv", tam, AZUL)
        self.parrafo(texto, tam, sangria=10, espacio=2)


def enlace(pagina, x, y, texto, url, tam=9):
    escribir(pagina, (x, y), texto, "helv", tam, AZUL)
    ancho = largo(texto, "helv", tam)
    pagina.insert_link({"kind": pymupdf.LINK_URI, "from": pymupdf.Rect(x, y - tam, x + ancho, y + 2.5),
                        "uri": url})
    return x + ancho


def nueva_pagina(doc):
    pagina = doc.new_page(width=ANCHO, height=ALTO)
    pagina.draw_rect(pagina.rect, color=None, fill=FONDO)
    return pagina


def main():
    doc = pymupdf.open()

    # ---------------- Página 1
    p = nueva_pagina(doc)
    escribir(p, (DER[0], 66), "Alex Ejemplo", "hebo", 26, AZUL)
    escribir(p, (DER[0], 86), "Ingeniero de software y visión por computador", "helv", 12, GRIS)
    escribir(p, (IZQ[0], 66), "HOJA DE VIDA", "hebo", 11, AZUL)
    escribir(p, (IZQ[0], 84), "alex@example.com", "helv", 9, TEXTO)
    escribir(p, (IZQ[0], 98), "Ciudad Ejemplo", "helv", 9, TEXTO)
    x = enlace(p, DER[0], 106, "GitHub", "https://github.com")
    escribir(p, (x + 6, 106), "·", "helv", 9, GRIS)
    x = enlace(p, x + 14, 106, "LinkedIn", "https://www.linkedin.com")
    escribir(p, (x + 6, 106), "·", "helv", 9, GRIS)
    enlace(p, x + 14, 106, "Portafolio", "https://example.com")

    izq = Columna(p, IZQ, 118)
    izq.barra("Datos personales")
    for dato in ["Nacionalidad: Ejemplolandia", "Disponibilidad: inmediata", "Modalidad: remoto o híbrido",
                 "Licencia de conducción: sí"]:
        izq.parrafo(dato, espacio=1)
    izq.barra("Habilidades")
    for h in ["Python, TypeScript y C++", "OpenCV y MediaPipe", "React y Vite", "Procesamiento de audio",
              "Git y GitHub", "Docker y despliegue en la nube", "Pruebas automatizadas"]:
        izq.vineta(h)
    izq.barra("Competencias")
    for c in ["Trabajo en equipo", "Comunicación clara", "Resolución de problemas", "Aprendizaje continuo",
              "Liderazgo de proyectos pequeños"]:
        izq.vineta(c)

    der = Columna(p, DER, 118)
    der.barra("Perfil profesional")
    der.parrafo("Ingeniero de software con experiencia creando aplicaciones interactivas que usan la cámara "
                "y el reconocimiento de manos. Disfruto convertir ideas en prototipos que se pueden tocar, "
                "probar y mejorar rápido. Este documento es un ejemplo con datos ficticios.")
    der.barra("Experiencia laboral")
    trabajos = [
        ("Desarrollador de visión por computador", "Empresa Ficticia S.A.S. · 2022 – actual", [
            "Diseñé experiencias con gestos para museos y ferias.",
            "Reduje a la mitad el tiempo de respuesta del detector de manos.",
            "Acompañé a un equipo de cuatro personas en buenas prácticas de código.",
        ]),
        ("Desarrollador web", "Estudio Imaginario · 2020 – 2022", [
            "Construí paneles en React para clientes de logística.",
            "Automaticé pruebas y despliegues continuos.",
            "Mejoré la accesibilidad de los formularios principales.",
        ]),
        ("Practicante de ingeniería", "Laboratorio Demo · 2019 – 2020", [
            "Programé scripts de análisis de datos en Python.",
            "Documenté procesos para nuevos integrantes del equipo.",
        ]),
    ]
    for cargo, lugar, logros in trabajos:
        der.parrafo(cargo, tam=11.5, fuente="hebo", espacio=0)
        der.parrafo(lugar, tam=9.5, color=GRIS, espacio=1)
        for logro in logros:
            der.vineta(logro)
        der.y += 8

    # ---------------- Página 2 (la experiencia continúa arriba a la derecha)
    p = nueva_pagina(doc)
    der = Columna(p, DER, 40)
    for cargo, lugar, logros in [
        ("Asistente de soporte técnico", "Centro de Ayuda Ejemplo · 2017 - 2019", [
            "Atendí solicitudes de usuarios y resolví incidentes de hardware y software.",
            "Preparé guías paso a paso para los problemas más frecuentes.",
        ]),
        ("Voluntario en talleres de programación", "Club de Código Ficticio · 2016 - 2017", [
            "Enseñé fundamentos de programación a estudiantes de colegio.",
        ]),
    ]:
        der.parrafo(cargo, tam=11.5, fuente="hebo", espacio=0)
        der.parrafo(lugar, tam=9.5, color=GRIS, espacio=1)
        for logro in logros:
            der.vineta(logro)
        der.y += 8
    der.barra("Educación")
    der.parrafo("Ingeniería de Sistemas", tam=11.5, fuente="hebo", espacio=0)
    der.parrafo("Universidad de Ejemplo · 2014 - 2019", tam=9.5, color=GRIS)
    der.parrafo("Bachillerato académico", tam=11.5, fuente="hebo", espacio=0)
    der.parrafo("Colegio Imaginario · 2013", tam=9.5, color=GRIS)
    der.barra("Certificaciones")
    for c in ["Curso de visión por computador (ficticio)", "Introducción al aprendizaje automático (ficticio)",
              "Desarrollo web moderno con React (ficticio)"]:
        der.vineta(c)

    izq = Columna(p, IZQ, 30)
    izq.barra("Idiomas")
    izq.parrafo("Español: nativo", espacio=1)
    izq.parrafo("Inglés: intermedio (B2)", espacio=1)
    izq.parrafo("Portugués: básico", espacio=1)
    izq.barra("Intereses")
    for i in ["Música y percusión", "Fotografía", "Juegos de mesa", "Ciclismo"]:
        izq.vineta(i)

    doc.set_metadata({"title": "Hoja de vida de ejemplo", "author": "Alex Ejemplo (ficticio)"})
    if FUENTES:
        try:
            doc.subset_fonts(fallback=True)  # solo los caracteres usados: el PDF pesa mucho menos
        except Exception as error:
            print(f"Aviso: no se pudieron reducir las fuentes ({error})")
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    doc.save(SALIDA, garbage=4, deflate=True)
    print(f"PDF de ejemplo creado: {SALIDA}")


if __name__ == "__main__":
    main()
