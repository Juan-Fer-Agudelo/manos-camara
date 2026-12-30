"""Ventana para abrir rapido cada modo de la camara."""
import subprocess
import sys
import tkinter as tk
from pathlib import Path
from tkinter import messagebox

CARPETA = Path(__file__).parent
PYTHON = Path(sys.executable).with_name("python.exe")  # pythonw no muestra errores
SIN_CONSOLA = getattr(subprocess, "CREATE_NO_WINDOW", 0)
REGISTRO = CARPETA / "ultimo_error.log"

MODOS = [
    ("Líneas musicales",
     "Pellizca (pulgar + índice) para dibujar en el aire.\nToca las líneas con el índice para que suenen.",
     "lineas_musicales.py", "#7c4dff"),
    ("Puntos de la mano",
     "Muestra los 21 puntos de cada mano\ny si es la derecha o la izquierda.",
     "puntos_mano.py", "#1a73e8"),
    ("Figuras",
     "Menú con figuras (círculo, estrella, árbol, casa,\ncarro...). Tómalas con un pellizco y colócalas.",
     "figuras.py", "#00a884"),
    ("Gestos",
     "Reconoce gestos (pulgar arriba, victoria, puño,\nOK, te quiero, rock...) y cuenta los dedos.",
     "gestos.py", "#f4511e"),
    ("Caras y filtros",
     "Detecta caras y les pone lentes, sombrero,\nbigote, corona, orejas de gato... ¡y ve si sonríes!",
     "caras.py", "#d81b60"),
    ("Fondo mágico",
     "Cambia el fondo (playa, espacio, desenfoque)\no vuélvete invisible.",
     "fondo.py", "#00897b"),
    ("Recortar objetos",
     "Encierra un objeto real con un pellizco: se recorta\ny lo mueves como una calcomanía.",
     "recortar.py", "#6d4c41"),
    ("Pintar en el aire",
     "Pinta con el índice. Colores, borrador, grosor,\npizarra blanca y guardar tu dibujo.",
     "pintar.py", "#e53935"),
    ("Piano y batería",
     "Toca un piano de 2 octavas o 6 tambores\ncon las puntas de los dedos.",
     "piano.py", "#8e24aa"),
    ("Burbujas (juego)",
     "Revienta burbujas con los dedos en 45 segundos.\nDoradas +5, bombas −5. ¡Bate tu récord!",
     "burbujas.py", "#039be5"),
    ("Piedra, papel o tijera",
     "Juega contra la computadora con tu mano.\nLleva el marcador.",
     "ppt.py", "#43a047"),
    ("Efectos de cámara",
     "Caricatura, lápiz, térmica, neón, espejo,\nfantasma, movimiento, pixel, retro y fotos.",
     "efectos.py", "#fb8c00"),
    ("Instrumentos con teclas y pedal",
     "Batería con el cuerpo: manos en los muslos, pies\ny pedal USB. Piano de 3 octavas con el teclado.",
     "instrumentos_pedal.py", "#5e35b1"),
    ("Hoja de vida",
     "Deja el dedo sobre la carpeta Documentos para abrirla.\nCambia de página y lee con la lupa.",
     "hoja_de_vida.py", "#1f3992"),
    ("Triki (tic tac toe)",
     "Pellizca una casilla para marcarla. Contra la PC\n(fácil o imposible) o 2 jugadores, con marcador.",
     "triki.py", "#c2185b"),
]

FONDO, TARJETA, TEXTO, GRIS = "#16161d", "#22222c", "#f2f2f5", "#9a9aa8"


class Lanzador(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Manos y cámara")
        self.configure(bg=FONDO, padx=24, pady=20)
        self.resizable(False, False)
        self.proceso = None
        self.nombre = ""

        tk.Label(self, text="Manos y cámara", font=("Segoe UI", 20, "bold"),
                 bg=FONDO, fg=TEXTO).pack(anchor="w")
        tk.Label(self, text="Elige un modo. Se abre en otra ventana; q o Esc la cierra.",
                 font=("Segoe UI", 10), bg=FONDO, fg=GRIS).pack(anchor="w", pady=(0, 14))

        rejilla = tk.Frame(self, bg=FONDO)
        rejilla.pack(fill="x")
        rejilla.columnconfigure((0, 1, 2), weight=1, uniform="col")
        for n, (titulo, desc, script, color) in enumerate(MODOS):
            tarjeta = tk.Frame(rejilla, bg=TARJETA, padx=14, pady=12)
            tarjeta.grid(row=n // 3, column=n % 3, sticky="nsew", padx=5, pady=5)
            texto = tk.Frame(tarjeta, bg=TARJETA)
            texto.pack(side="left", fill="x", expand=True)
            tk.Label(texto, text=titulo, font=("Segoe UI", 13, "bold"),
                     bg=TARJETA, fg=TEXTO).pack(anchor="w")
            tk.Label(texto, text=desc, font=("Segoe UI", 9), justify="left",
                     bg=TARJETA, fg=GRIS).pack(anchor="w")
            tk.Button(tarjeta, text="Abrir", font=("Segoe UI", 11, "bold"), width=9,
                      bg=color, fg="white", activebackground=color, activeforeground="white",
                      relief="flat", cursor="hand2",
                      command=lambda t=titulo, s=script: self.abrir(t, s)).pack(side="right", padx=(12, 0))

        abajo = tk.Frame(self, bg=FONDO)
        abajo.pack(fill="x", pady=(14, 0))
        tk.Label(abajo, text="Cámara:", font=("Segoe UI", 10), bg=FONDO, fg=GRIS).pack(side="left")
        self.camara = tk.Spinbox(abajo, from_=0, to=5, width=3, font=("Segoe UI", 10),
                                 state="readonly", readonlybackground=TARJETA, fg=TEXTO,
                                 buttonbackground=TARJETA, relief="flat")
        self.camara.pack(side="left", padx=(6, 0))
        tk.Label(abajo, text="(prueba 1 si tienes una cámara externa)",
                 font=("Segoe UI", 8), bg=FONDO, fg=GRIS).pack(side="left", padx=6)

        self.boton_detener = tk.Button(abajo, text="Detener", font=("Segoe UI", 10), width=9,
                                       bg="#c62828", fg="white", activebackground="#c62828",
                                       activeforeground="white", relief="flat", cursor="hand2",
                                       state="disabled", command=self.detener)
        self.boton_detener.pack(side="right")

        self.estado = tk.Label(self, text="Listo", font=("Segoe UI", 9), bg=FONDO, fg=GRIS)
        self.estado.pack(anchor="w", pady=(10, 0))
        self.protocol("WM_DELETE_WINDOW", self.salir)

    def abrir(self, titulo, script):
        if self.proceso and self.proceso.poll() is None:
            if not messagebox.askyesno("Ya hay un modo abierto",
                                       f"'{self.nombre}' está abierto. Cerrarlo y abrir '{titulo}'?"):
                return
            self.detener()
        self.nombre = titulo
        self.registro = open(REGISTRO, "w+b")
        self.proceso = subprocess.Popen(
            [str(PYTHON), str(CARPETA / script), self.camara.get()],
            cwd=CARPETA, stdout=subprocess.DEVNULL, stderr=self.registro,
            creationflags=SIN_CONSOLA)
        self.estado.config(text=f"Abriendo {titulo}... (la primera vez tarda unos segundos)", fg="#81c995")
        self.boton_detener.config(state="normal")
        self.after(500, self.vigilar)

    def vigilar(self):
        if not self.proceso:
            return
        codigo = self.proceso.poll()
        if codigo is None:
            self.estado.config(text=f"{self.nombre} abierto", fg="#81c995")
            self.after(500, self.vigilar)
            return
        self.registro.seek(0)
        error = self.registro.read().decode("utf-8", "replace")
        self.registro.close()
        self.proceso = None
        self.boton_detener.config(state="disabled")
        self.estado.config(text="Listo", fg=GRIS)
        if codigo not in (0, 1) or "Traceback" in error or "No se pudo" in error:
            lineas = [l for l in error.splitlines() if l.strip() and not l.startswith(("INFO", "W0000", "I0000"))]
            messagebox.showerror("Algo falló", "\n".join(lineas[-6:]) or f"Se cerro con codigo {codigo}")

    def detener(self):
        if self.proceso and self.proceso.poll() is None:
            self.proceso.terminate()
            self.proceso.wait(timeout=5)
        if getattr(self, "registro", None):
            self.registro.close()
        self.proceso = None
        self.boton_detener.config(state="disabled")
        self.estado.config(text="Listo", fg=GRIS)

    def salir(self):
        self.detener()
        self.destroy()


if __name__ == "__main__":
    Lanzador().mainloop()
