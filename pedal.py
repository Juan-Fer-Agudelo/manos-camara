"""Lee un pedal USB, sea del tipo que sea, sin instalar nada.

Los pedales USB llegan a la PC de una de estas formas:
- como una tecla del teclado (los "foot switch" mas comunes),
- como un boton o eje de control de juego (joystick),
- como MIDI (pedales de bateria electronica).
Con aprender() se pisa el pedal una vez y se detecta cual es. Se guarda en pedal.json.
El pedal se revisa en un hilo aparte ~1000 veces por segundo: no depende de la camara.
"""
import ctypes
import json
import threading
import time
from ctypes import wintypes

from comun import CARPETA

ARCHIVO = CARPETA / "pedal.json"
_user32 = ctypes.windll.user32
_winmm = ctypes.windll.winmm
BOTONES_RATON = {0x01, 0x02, 0x04, 0x05, 0x06}
# Esc, Tab, F2 y las letras que tocan el piano: nunca se toman como pedal
TECLAS_DEL_PROGRAMA = {0x1B, 0x09, 0x71, 0x25, 0x27, 0xC0} | {ord(c) for c in "QWERTYUIOPASDFGHJKLZX"}
EJES = ("dwXpos", "dwYpos", "dwZpos", "dwRpos", "dwUpos", "dwVpos")
NOMBRES_TECLA = {0x20: "Espacio", 0x0D: "Enter", 0x09: "Tab", 0x10: "Shift", 0x11: "Ctrl", 0x12: "Alt",
                 0x21: "RePág", 0x22: "AvPág", 0x25: "Flecha izq.", 0x26: "Flecha arriba",
                 0x27: "Flecha der.", 0x28: "Flecha abajo", 0xA0: "Shift izq.", 0xA1: "Shift der.",
                 0xA2: "Ctrl izq.", 0xA3: "Ctrl der.", 0xA4: "Alt izq.", 0xA5: "Alt der."}


class _JOYINFOEX(ctypes.Structure):
    _fields_ = [("dwSize", wintypes.DWORD), ("dwFlags", wintypes.DWORD)] + \
               [(e, wintypes.DWORD) for e in EJES] + \
               [("dwButtons", wintypes.DWORD), ("dwButtonNumber", wintypes.DWORD),
                ("dwPOV", wintypes.DWORD), ("dwReserved1", wintypes.DWORD), ("dwReserved2", wintypes.DWORD)]


def _joystick(i):
    info = _JOYINFOEX()
    info.dwSize = ctypes.sizeof(info)
    info.dwFlags = 0xFF  # JOY_RETURNALL
    return info if _winmm.joyGetPosEx(i, ctypes.byref(info)) == 0 else None


def _teclas_pisadas():
    return {vk for vk in range(1, 255) if vk not in BOTONES_RATON and _user32.GetAsyncKeyState(vk) & 0x8000}


def nombre_tecla(vk):
    if vk in NOMBRES_TECLA:
        return NOMBRES_TECLA[vk]
    if 0x30 <= vk <= 0x5A:
        return chr(vk)
    if 0x70 <= vk <= 0x87:
        return f"F{vk - 0x6F}"
    return f"tecla {vk}"


class Pedal:
    def __init__(self, al_pisar=None, al_soltar=None):
        self.al_pisar, self.al_soltar = al_pisar, al_soltar
        self.config = self._cargar()
        self.pisado = False
        self.aprendiendo = False
        self.ultimo_pisoton = -10.0
        self._base = None
        self._midi = []
        self._vivo = True
        threading.Thread(target=self._bucle, daemon=True).start()

    # ---------- configuracion ----------
    @staticmethod
    def _cargar():
        try:
            return json.loads(ARCHIVO.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def descripcion(self):
        c = self.config
        if self.aprendiendo:
            return "Pisa tu pedal ahora..."
        if not c:
            return "Pedal sin configurar: pulsa F2 y pisa el pedal"
        if c["tipo"] == "tecla":
            return f"Pedal: tecla {nombre_tecla(c['vk'])}"
        if c["tipo"] == "boton":
            return f"Pedal: control de juego {c['joy'] + 1}, botón {c['boton'] + 1}"
        if c["tipo"] == "eje":
            return f"Pedal: control de juego {c['joy'] + 1}, eje {c['eje'][2]}"
        return f"Pedal: MIDI, nota {c['nota']}"

    def aprender(self):
        self._base = None
        self.aprendiendo = not self.aprendiendo

    def es_tecla_del_pedal(self, codigo):
        """Para ignorar en la ventana la tecla que manda el pedal (si es de tipo tecla)."""
        c = self.config
        return bool(c and c["tipo"] == "tecla" and codigo in (c["vk"], c["vk"] + 32))

    def cerrar(self):
        self._vivo = False

    # ---------- hilo que revisa el pedal ----------
    def _abrir_midi(self):
        try:
            import pygame.midi
            pygame.midi.init()
            for i in range(pygame.midi.get_count()):
                if pygame.midi.get_device_info(i)[2]:  # es una entrada
                    self._midi.append(pygame.midi.Input(i))
        except Exception:
            self._midi = []

    def _notas_midi(self):
        """Devuelve [(nota, encendida)] recibidas desde la ultima vez."""
        eventos = []
        for entrada in self._midi:
            try:
                while entrada.poll():
                    for (estado, nota, velocidad, _), _ in entrada.read(32):
                        tipo = estado & 0xF0
                        if tipo == 0x90 and velocidad > 0:
                            eventos.append((nota, True))
                        elif tipo == 0x80 or (tipo == 0x90 and velocidad == 0):
                            eventos.append((nota, False))
            except Exception:
                pass
        return eventos

    def _foto(self):
        joys = {}
        for i in self._conectados:  # solo los controles que estaban conectados
            info = _joystick(i)
            if info:
                joys[i] = (info.dwButtons, {e: getattr(info, e) for e in EJES})
        return _teclas_pisadas(), joys

    def _intentar_aprender(self):
        if self._base is None:
            # buscar controles de juego es lento (~2 ms cada uno): se hace una sola vez
            self._conectados = [i for i in range(16) if _joystick(i)]
            teclas, joys = self._foto()
            self._notas_midi()
            self._base = (teclas, joys)  # lo que ya estaba pisado no cuenta
            return
        teclas, joys = self._foto()
        midi = self._notas_midi()
        base_teclas, base_joys = self._base
        nuevo = None
        for nota, encendida in midi:
            if encendida:
                nuevo = {"tipo": "midi", "nota": nota}
        nuevas = teclas - base_teclas - TECLAS_DEL_PROGRAMA
        if nuevas and not nuevo:
            nuevo = {"tipo": "tecla", "vk": min(nuevas)}
        for i, (botones, ejes) in joys.items():
            if nuevo or i not in base_joys:
                continue
            b0, e0 = base_joys[i]
            recien = botones & ~b0
            if recien:
                nuevo = {"tipo": "boton", "joy": i, "boton": (recien & -recien).bit_length() - 1}
                break
            for e in EJES:
                if abs(ejes[e] - e0[e]) > 15000:
                    nuevo = {"tipo": "eje", "joy": i, "eje": e, "reposo": e0[e]}
                    break
        if nuevo:
            self.config = nuevo
            ARCHIVO.write_text(json.dumps(nuevo), encoding="utf-8")
            self.aprendiendo = False
            self.pisado = True  # hay que soltarlo antes de que suene

    def _leer(self):
        c = self.config
        if c["tipo"] == "midi":
            for nota, encendida in self._notas_midi():
                if nota == c["nota"]:
                    if encendida:
                        self._cambiar(False)  # cada golpe MIDI cuenta aunque no llegue el "soltar"
                        self._cambiar(True)
                    else:
                        self._cambiar(False)
            return None  # ya se aviso dentro del for
        if c["tipo"] == "tecla":
            return bool(_user32.GetAsyncKeyState(c["vk"]) & 0x8000)
        info = _joystick(c["joy"])
        if info is None:
            return False
        if c["tipo"] == "boton":
            return bool(info.dwButtons & (1 << c["boton"]))
        distancia = abs(getattr(info, c["eje"]) - c["reposo"])
        return distancia > (8000 if self.pisado else 15000)  # dos umbrales: no rebota

    def _cambiar(self, pisado):
        if pisado == self.pisado:
            return
        self.pisado = pisado
        if pisado:
            self.ultimo_pisoton = time.monotonic()
            if self.al_pisar:
                self.al_pisar()
        elif self.al_soltar:
            self.al_soltar()

    def _bucle(self):
        self._abrir_midi()
        while self._vivo:
            try:
                if self.aprendiendo:
                    self._intentar_aprender()
                elif self.config:
                    estado = self._leer()
                    if estado is not None:
                        self._cambiar(estado)
            except Exception:
                pass
            time.sleep(0.001)
