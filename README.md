# Manos y cámara

Colección de 15 modos interactivos que usan la cámara web para seguir tus manos y tu cuerpo: dibujar en el aire, tocar instrumentos, jugar y aplicar filtros. Está hecha en Python con MediaPipe, OpenCV, pygame y Pillow, y se abre desde una ventana lanzadora.

<!-- captura: docs/lanzador.png -->

## Contenido

- [Requisitos](#requisitos)
- [Instalación y uso](#instalación-y-uso)
- [Modelos de MediaPipe](#modelos-de-mediapipe)
- [Elegir la cámara](#elegir-la-cámara)
- [Los modos](#los-modos)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Problemas comunes](#problemas-comunes)
- [Versión web](#versión-web)
- [Licencia](#licencia)

## Requisitos

- Windows 10 u 11. El modo de instrumentos usa funciones de Windows para leer el teclado y el pedal, y el texto en pantalla usa la fuente Segoe UI de Windows.
- Python 3.11.
- Una cámara web.
- Opcional: un pedal USB para el modo "Instrumentos con teclas y pedal". Sirven pedales que se presentan como tecla de teclado, como control de juego (joystick) o como MIDI.

Las librerías que usa el código son:

| Librería | Para qué |
|---|---|
| MediaPipe | Seguimiento de manos (21 puntos) y del cuerpo (33 puntos) |
| OpenCV | Cámara, ventanas, dibujo, filtros y detección de caras |
| pygame | Reproducir los sonidos y leer pedales MIDI |
| NumPy | Cálculos y síntesis de sonido (no hay archivos de audio: todo se genera) |
| Pillow | Texto con tildes y ñ sobre la imagen |
| PyMuPDF | Mostrar el PDF en el modo "Hoja de vida" y leer sus secciones y enlaces |
| tkinter | Ventana lanzadora (viene con Python) |

`requirements.txt` lista `mediapipe`, `pygame` y `pymupdf`. OpenCV, NumPy y Pillow se instalan como dependencias de MediaPipe.

## Instalación y uso

### Forma rápida

1. Clona el repositorio:

   ```
   git clone <url-del-repositorio>
   ```

2. Entra en la carpeta y haz doble clic en `iniciar.bat`.

`iniciar.bat` hace tres cosas:

1. Si no existe, crea un entorno virtual en la carpeta `.venv` (con `py -m venv .venv`).
2. Instala las dependencias de `requirements.txt` dentro de ese entorno.
3. Abre el lanzador (`lanzador.py`) sin ventana de consola.

La primera vez tarda unos minutos por la instalación. Las siguientes veces abre el lanzador casi al instante.

`iniciar.bat` usa el comando `py`, que viene con el instalador oficial de Python para Windows. Si tienes varias versiones de Python, asegúrate de que la 3.11 sea la predeterminada para `py`, o crea el entorno a mano como se explica abajo.

### Forma manual

Desde una terminal en la carpeta del proyecto:

```
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python lanzador.py
```

### Usar el lanzador

<!-- captura: docs/lanzador-detalle.png -->

- Cada tarjeta es un modo. Pulsa **Abrir** y el modo se abre en otra ventana.
- Solo puede haber un modo abierto a la vez. Si abres otro, el lanzador pregunta si quieres cerrar el actual.
- **Detener** cierra el modo que está abierto.
- **Cámara** elige qué cámara usar (de 0 a 5). Ver [Elegir la cámara](#elegir-la-cámara).
- Casi todos los modos se cierran con `q` o `Esc`. El modo de instrumentos se cierra solo con `Esc`, porque las letras se usan para tocar el piano.

## Modelos de MediaPipe

El proyecto usa dos modelos de Google que no están en el repositorio:

| Archivo | Para qué | Quién lo usa |
|---|---|---|
| `hand_landmarker.task` | Seguimiento de manos | Todos los modos con manos |
| `pose_landmarker_lite.task` | Seguimiento del cuerpo | Solo "Instrumentos con teclas y pedal" (batería con el cuerpo) |

Se descargan solos la primera vez que abres un modo que los necesita. Las URL están en `comun.py`:

- `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`
- `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`

Por eso **el primer uso necesita internet**. Después los modelos quedan guardados en la carpeta del proyecto y no se vuelven a descargar.

Los modos "Caras y filtros", "Fondo mágico" y "Efectos de cámara" no usan estos modelos: funcionan solo con OpenCV.

## Elegir la cámara

El número de cámara que eliges en el lanzador se pasa al script como argumento. También puedes abrir cualquier modo directamente desde la terminal:

```
python efectos.py 1
```

Sin argumento se usa la cámara 0. Si tienes una cámara externa, prueba con 1.

## Los modos

Todos los modos muestran la imagen en espejo, como si te vieras en un espejo.

Un **pellizco** significa juntar las puntas del pulgar y del índice. Separarlas suelta lo que tengas tomado.

### 1. Líneas musicales

<!-- captura: docs/lineas_musicales.png -->

Dibujas líneas en el aire y suenan como cuerdas al tocarlas.

- La nota de cada línea depende de su altura: más arriba, más aguda. Todas las notas son de la escala pentatónica de Do (de Do3 a Do6), así que cualquier combinación suena bien.
- El sonido sale más por el altavoz izquierdo o derecho según dónde toques la línea.

| Control | Acción |
|---|---|
| Pellizco y mover la mano | Dibujar una línea |
| Separar los dedos | Guardar la línea (las muy cortas se descartan) |
| Pasar la punta del índice por una línea | Hacerla sonar y vibrar |
| `z` | Deshacer la última línea |
| `c` | Borrar todas |
| `q` / `Esc` | Salir |

### 2. Puntos de la mano

<!-- captura: docs/puntos_mano.png -->

Muestra los 21 puntos que MediaPipe detecta en cada mano, numerados del 0 al 20, y dice si es la mano derecha o la izquierda. Sirve para entender cómo ve el programa tus manos.

| Control | Acción |
|---|---|
| `q` / `Esc` | Salir |

### 3. Figuras

<!-- captura: docs/figuras.png -->

Un menú con 12 figuras que puedes tomar y colocar sobre la imagen: círculo, cuadrado, triángulo, estrella, hexágono, corazón, árbol, casa, carro, sol, nube y flor.

| Control | Acción |
|---|---|
| Índice quieto sobre el botón "Figuras" (o pellizco sobre él) | Abrir o cerrar el menú |
| Pellizco sobre una figura del menú | Tomarla |
| Pellizco sobre una figura ya puesta | Moverla |
| Pellizco con las dos manos sobre la misma figura | Cambiar tamaño (separar o juntar las manos) y girar |
| Soltar la figura sobre la papelera (abajo) | Borrarla |
| `m` | Abrir o cerrar el menú |
| `z` | Quitar la última figura |
| `c` | Borrar todas |
| `q` / `Esc` | Salir |

### 4. Gestos

<!-- captura: docs/gestos.png -->

Reconoce gestos de cada mano y cuenta los dedos levantados, por mano y en total. Los gestos se deducen de la posición de los dedos, sin un modelo extra.

Gestos que reconoce: pulgar arriba, pulgar abajo, pulgar, puño, mano abierta, victoria, señalando, señalando abajo, OK, te quiero, rock, llámame y pistola. Si no coincide con ninguno, muestra el número de dedos.

| Control | Acción |
|---|---|
| `q` / `Esc` | Salir |

### 5. Caras y filtros

<!-- captura: docs/caras.png -->

Detecta caras con el detector clásico de OpenCV (Haar cascades) y les pone un filtro. Si sonríes, aparece "¡Sonriendo!" debajo de tu cara.

Filtros: Recuadro, Lentes, Sombrero, Bigote, Corona, Payaso, Gato y Pixelar.

| Control | Acción |
|---|---|
| Clic en los botones de arriba | Elegir filtro |
| `1` a `8` | Elegir filtro por número |
| Flecha derecha, `d` o `Espacio` | Filtro siguiente |
| Flecha izquierda o `a` | Filtro anterior |
| `q` / `Esc` | Salir |

Funciona mejor mirando de frente a la cámara.

### 6. Fondo mágico

<!-- captura: docs/fondo.png -->

Cambia el fondo detrás de ti o te vuelve invisible. No usa IA: primero guarda una foto del lugar vacío y luego compara cada imagen con esa foto. Lo que cambió eres tú.

Efectos: Desenfoque, Playa, Espacio, Color, Invisible y Silueta.

Cómo usarlo:

1. Pulsa "Capturar fondo" (o `f`).
2. Sal de la imagen durante la cuenta de 3 segundos.
3. Vuelve a entrar.

La cámara debe quedarse quieta. Si la mueves o cambia la luz, captura el fondo otra vez.

| Control | Acción |
|---|---|
| Clic en los botones de arriba | Elegir efecto |
| Flechas izquierda / derecha | Cambiar efecto |
| `f` | Capturar el fondo |
| `+` / `-` | Subir o bajar la sensibilidad |
| `q` / `Esc` | Salir |

### 7. Recortar objetos

<!-- captura: docs/recortar.png -->

Encierras un objeto real con un recuadro y el programa lo recorta como una calcomanía con borde blanco, que luego puedes mover. Usa GrabCut, una técnica clásica de OpenCV.

| Control | Acción |
|---|---|
| Pellizco en un espacio vacío y arrastrar | Dibujar el recuadro alrededor del objeto |
| Soltar y retirar la mano | Se recorta a los 2 segundos |
| Arrastrar con el ratón | Dibujar el recuadro con el ratón (recorta al soltar) |
| Pellizco sobre una calcomanía | Moverla |
| Pellizco con las dos manos | Cambiar el tamaño |
| Soltar sobre la papelera (abajo) | Borrarla |
| `z` | Quitar la última |
| `c` | Borrar todas |
| `q` / `Esc` | Salir |

Si no logra recortar, prueba con un recuadro más ajustado al objeto.

### 8. Pintar en el aire

<!-- captura: docs/pintar.png -->

Pintas con la punta del índice. Arriba hay una barra con 9 colores y herramientas: Borrador, Grosor -, Grosor +, Pizarra, Limpiar y Guardar.

| Control | Acción |
|---|---|
| Solo el índice levantado | Pintar |
| Índice y medio levantados | Mover el puntero sin pintar |
| Índice y medio sobre un botón de la barra, un momento | Elegir ese color o herramienta |
| Puño | Pausa |
| `c` | Limpiar el dibujo |
| `b` | Pizarra blanca (activar o quitar) |
| `+` / `-` | Más o menos grosor |
| `s` | Guardar el dibujo |
| `q` / `Esc` | Salir |

**Archivos:** los dibujos se guardan como PNG en la carpeta `dibujos/`, con la fecha y hora como nombre.

### 9. Piano y batería

<!-- captura: docs/piano.png -->

Dos instrumentos que se tocan con las puntas de los dedos:

- **Piano:** 2 octavas en la parte de abajo de la imagen. Baja un dedo sobre una tecla para tocarla.
- **Batería:** 6 tambores en pantalla (Platillo, Hi-hat, Tom 1, Tom 2, Caja y Bombo). Suenan cuando el dedo entra con un movimiento hacia abajo.

| Control | Acción |
|---|---|
| Clic en los botones de arriba | Elegir Piano o Batería |
| `i` | Cambiar de instrumento |
| `q` / `Esc` | Salir |

### 10. Burbujas (juego)

<!-- captura: docs/burbujas.png -->

Revienta burbujas con las puntas de los dedos durante 45 segundos.

| Burbuja | Puntos |
|---|---|
| Normal | +1 |
| Dorada | +5 |
| Bomba (negra) | −5 |

- Toca la burbuja "JUGAR" para empezar y "OTRA VEZ" para repetir.
- Si revientas burbujas seguidas (menos de 1 segundo entre una y otra) sube el combo. Cada 5 de combo das un punto extra por burbuja.
- Con el tiempo las burbujas suben más rápido y aparecen más bombas.

| Control | Acción |
|---|---|
| Tocar con cualquier punta de dedo | Reventar |
| `q` / `Esc` | Salir |

**Archivos:** el récord se guarda en `record_burbujas.txt`.

### 11. Piedra, papel o tijera

<!-- captura: docs/ppt.png -->

Juegas contra la computadora con una mano. Muestra la mano y empieza la cuenta: "Piedra... papel... tijera... ¡Ya!". Haz tu jugada al decir "¡Ya!". La computadora elige al azar y el marcador lleva victorias, derrotas y empates.

| Gesto | Jugada |
|---|---|
| Puño | Piedra |
| Mano abierta | Papel |
| Índice y medio | Tijera |

| Control | Acción |
|---|---|
| `r` | Reiniciar el marcador |
| `q` / `Esc` | Salir |

### 12. Efectos de cámara

<!-- captura: docs/efectos.png -->

Filtros sobre la imagen hechos con OpenCV: Normal, Caricatura, Lápiz, Térmica, Neón, Espejo, Espejo x4, Fantasma, Movimiento, Pixel y Retro. El efecto Movimiento marca en rojo lo que se mueve y avisa "¡Movimiento detectado!".

| Control | Acción |
|---|---|
| Clic en los botones de arriba | Elegir efecto |
| Flechas izquierda / derecha | Cambiar efecto |
| Botón "Foto" o `f` | Guardar una foto con el efecto actual |
| `q` / `Esc` | Salir |

**Archivos:** las fotos se guardan como PNG en la carpeta `fotos/`, con la fecha y hora como nombre.

### 13. Instrumentos con teclas y pedal

<!-- captura: docs/instrumentos_piano.png -->
<!-- captura: docs/instrumentos_bateria.png -->

Es el modo más completo. Tiene dos instrumentos:

- **Piano** de 3 octavas que se toca con el teclado del PC, con los dedos frente a la cámara, o con los dos a la vez.
- **Batería con el cuerpo**, sentado, usando el modelo de postura.

En los dos se puede usar un pedal USB.

#### Controles generales

| Tecla | Acción |
|---|---|
| `Tab` | Cambiar entre Batería y Piano |
| Clic en los botones de arriba | Cambiar entre Batería y Piano |
| `F2` | Aprender el pedal (pulsar otra vez para cancelar) |
| `Esc` | Salir |

En este modo `q` no cierra la ventana.

#### Piano con el teclado del PC

Las teclas siguen la forma de un piano: la fila A–Ñ son las teclas blancas y las letras de arriba son las negras.

```
negras:   W  E     T  Y  U     O  P
blancas: A  S  D  F  G  H  J  K  L  Ñ
         Do Re Mi Fa Sol La Si Do Re Mi
```

| Tecla | Nota |
|---|---|
| A | Do |
| W | Do# |
| S | Re |
| E | Re# |
| D | Mi |
| F | Fa |
| T | Fa# |
| G | Sol |
| Y | Sol# |
| H | La |
| U | La# |
| J | Si |
| K | Do (octava siguiente) |
| O | Do# |
| L | Re |
| P | Re# |
| Ñ | Mi |

Se pueden tocar acordes (varias teclas a la vez). Las teclas solo suenan cuando la ventana del programa está al frente, así no suena mientras escribes en otra aplicación.

**Cambio de octava.** El piano en pantalla va de Do3 a Do6 (3 octavas, 22 teclas blancas). Las letras cubren solo una parte, marcada con una barra de color sobre las teclas. Para moverla:

| Tecla | Acción |
|---|---|
| `Z` o flecha izquierda | Octava abajo |
| `X` o flecha derecha | Octava arriba |

| Octava en pantalla | La tecla A toca |
|---|---|
| 1 de 3 | Do3 |
| 2 de 3 (al abrir) | Do4 (Do central) |
| 3 de 3 | Do5 |

En la octava 3 la tecla K toca Do6, la última nota. O, L, P y Ñ no suenan porque quedarían fuera del piano.

La tecla Ñ se detecta según la distribución del teclado de Windows. Con un teclado en inglés no está disponible.

#### Pedal USB

El pedal se revisa en segundo plano unas 1000 veces por segundo, sin depender de la cámara. No hace falta instalar nada extra.

**Cómo configurarlo:**

1. Conecta el pedal.
2. En el modo de instrumentos pulsa `F2`. Aparece "Pisa tu pedal una vez...".
3. Pisa el pedal una vez.

El programa detecta el tipo de pedal y guarda la configuración en `pedal.json`. Las próximas veces lo reconoce solo. Arriba a la izquierda se ve qué pedal está configurado.

**Tipos de pedal que acepta:**

| Tipo | Ejemplo |
|---|---|
| Tecla del teclado | Los "foot switch" USB más comunes |
| Botón o eje de un control de juego | Pedales que Windows ve como joystick |
| Nota MIDI | Pedales de batería electrónica |

Si el pedal envía una tecla, no puede ser `Esc`, `Tab`, `F2`, las flechas izquierda/derecha ni las letras que usa el piano, porque esas teclas ya tienen una función.

**Qué hace el pedal:**

| Instrumento | Función del pedal |
|---|---|
| Piano | Sostenido (sustain). Sin pisarlo, la nota se apaga al soltar la tecla. Pisándolo, las notas siguen sonando hasta que lo sueltas. |
| Batería | Bombo |

En el piano un recuadro arriba a la derecha muestra "Sostenido: PISADO" o "Sostenido: suelto".

#### Batería con el cuerpo

<!-- captura: docs/bateria_cuerpo.png -->

Siéntate frente a la cámara. La cámara debe verte de los hombros a las rodillas, y mejor si también ve los pies. Si no te ve, el programa muestra un aviso en pantalla.

| Movimiento | Sonido |
|---|---|
| Pie derecho: levantarlo y bajarlo | Bombo (también suena con el pedal USB) |
| Pie izquierdo: levantarlo y bajarlo | Pedal del hi-hat ("chick") |
| Mano derecha golpea el muslo izquierdo | Hi-hat: cerrado si el pie izquierdo está abajo, abierto si está levantado |
| Cualquier mano golpea el muslo derecho | Redoblante. Alternando las dos manos se hacen redobles. |
| Mano baja dentro del círculo "Platillo" (arriba a la izquierda) | Platillo |
| Mano baja dentro de "Tom 1" o "Tom 2" (arriba al centro) | Toms |
| Mano baja dentro del círculo "Crash" (arriba a la derecha) | Crash |

Detalles:

- Para los pies se usa el tobillo si la cámara lo ve. Si no, se usa la rodilla, que también sube al levantar el pie.
- Si pisas el pedal USB y la cámara ve bajar el pie derecho casi al mismo tiempo, el bombo suena una sola vez.
- Los muslos se marcan en pantalla con una barra que se ilumina al golpearlos.

### 14. Hoja de vida

<!-- captura: docs/hoja_de_vida.png -->

Muestra un PDF (pensado para una hoja de vida) que se explora con la mano. Pon tu PDF en la carpeta `documentos/` con el nombre `hoja_de_vida.pdf`; si tiene otro nombre, el modo usa el primer PDF que encuentre ahí. Esa carpeta está en `.gitignore` para que tus datos personales no se suban al repositorio.

| Acción | Cómo |
|---|---|
| Abrir la carpeta "Documentos" | Deja el índice quieto sobre ella 1 segundo (un anillo muestra el progreso), Enter o clic |
| Pasar de página | Deja el dedo sobre "Anterior" o "Siguiente", desliza la mano abierta hacia un lado, usa las flechas o haz clic. La hoja se voltea como en un libro |
| Lupa | Señala solo con el índice sobre la hoja |
| Ampliar una sección | Deja el dedo quieto sobre ella (Perfil, Experiencia, Habilidades...). Sale como tarjeta grande; sube o baja el dedo para leerla y aléjalo para cerrarla |
| Abrir un enlace | Deja el dedo sobre un enlace del PDF (GitHub, LinkedIn, portafolio) 1,2 segundos y se abre en el navegador |
| Volver a la carpeta | Botón "Cerrar" o Retroceso |

Detalles:

- Las secciones salen de las barras de título del PDF y los enlaces, de los links del propio PDF. Con otra hoja de vida funciona igual si sus títulos tienen barras de color.
- La interfaz usa los colores del PDF de ejemplo: azul `#1F3992` y gris claro `#E9ECF1`.
- Tiene sonidos sintetizados al abrir, pasar página y ampliar, y partículas que siguen el dedo.

### 15. Triki (tic tac toe)

<!-- captura: docs/triki.png -->

El clásico tres en línea, que en Latinoamérica se llama triki y en inglés *tic tac toe*.

| Acción | Cómo |
|---|---|
| Marcar una casilla | Pellizca (pulgar + índice) sobre ella, deja el dedo quieto encima 0,8 segundos o haz clic |
| Cambiar de modo | Botones de la derecha: "Contra la PC: fácil", "Contra la PC: imposible" o "2 jugadores" (cambiar de modo borra el marcador) |
| Reiniciar el marcador | Botón "Reiniciar marcador" |

Detalles:

- En "imposible" la PC juega perfecto (algoritmo minimax): lo mejor que puedes lograr es empatar.
- En "fácil" la PC gana si puede y tapa jugadas obvias casi siempre, pero el resto lo juega al azar.
- Al terminar una ronda, la siguiente empieza sola a los 3 segundos, y cada ronda empieza un jugador distinto.
- Antes de marcar se ve una vista previa de tu X u O en la casilla. Al ganar, una línea dorada tacha la jugada y salen partículas.

## Estructura del proyecto

| Archivo | Función |
|---|---|
| `lanzador.py` | Ventana con tkinter que abre cada modo y muestra los errores |
| `comun.py` | Piezas compartidas: cámara, detectores de manos y postura, pellizco, texto con tildes, sonido, guardar imágenes y barra de botones |
| `lineas_musicales.py` | Modo "Líneas musicales" |
| `puntos_mano.py` | Modo "Puntos de la mano" |
| `figuras.py` | Modo "Figuras" |
| `gestos.py` | Modo "Gestos" |
| `caras.py` | Modo "Caras y filtros" |
| `fondo.py` | Modo "Fondo mágico" |
| `recortar.py` | Modo "Recortar objetos" |
| `pintar.py` | Modo "Pintar en el aire" |
| `piano.py` | Modo "Piano y batería"; también aporta el teclado y los sonidos al modo de instrumentos |
| `burbujas.py` | Modo "Burbujas" |
| `ppt.py` | Modo "Piedra, papel o tijera" |
| `efectos.py` | Modo "Efectos de cámara" |
| `instrumentos_pedal.py` | Modo "Instrumentos con teclas y pedal": piano con teclado del PC y batería con el cuerpo |
| `bateria_cuerpo.py` | Lógica de la batería con el cuerpo (muslos, pies y círculos en el aire) |
| `pedal.py` | Lectura del pedal USB (tecla, control de juego o MIDI) y su configuración |
| `hoja_de_vida.py` | Modo "Hoja de vida": carpeta, páginas que se voltean, lupa, tarjetas por sección y enlaces. También aporta las partículas y el "dedo quieto para pulsar" al triki |
| `triki.py` | Modo "Triki": tablero, PC con minimax, marcador y animaciones |
| `iniciar.bat` | Crea el entorno, instala dependencias y abre el lanzador |
| `requirements.txt` | Dependencias de Python |

Archivos que se crean al usar el programa (no van en el repositorio):

| Archivo o carpeta | Lo crea |
|---|---|
| `.venv/` | `iniciar.bat` |
| `hand_landmarker.task`, `pose_landmarker_lite.task` | Descarga automática de los modelos |
| `fotos/` | Efectos de cámara |
| `dibujos/` | Pintar en el aire |
| `record_burbujas.txt` | Burbujas |
| `pedal.json` | Instrumentos con teclas y pedal |
| `documentos/` | La pones tú, con tu PDF, para el modo "Hoja de vida" |
| `ultimo_error.log` | Lanzador |

## Problemas comunes

**La cámara no abre.** Aparece "No se pudo abrir la camara". Cierra Zoom, Meet u otra aplicación que esté usando la cámara. Si tienes más de una cámara, cambia el número en el lanzador (prueba 1).

**No hay sonido.** Revisa el volumen de Windows y que la salida de audio correcta esté seleccionada. Los sonidos se generan al abrir el modo; si conectas unos audífonos después, cierra el modo y ábrelo otra vez.

**El modo se cierra solo o muestra "Algo falló".** El lanzador guarda la salida de errores del último modo abierto en `ultimo_error.log`, en la carpeta del proyecto. El archivo se sobrescribe cada vez que abres un modo. Ábrelo para ver el error completo.

**El primer arranque de un modo tarda.** La primera vez se descarga el modelo de MediaPipe y se carga la librería. Necesita internet.

**Avisos "Sparsity tensors" en el registro.** Al usar la batería con el cuerpo, el modelo de postura escribe avisos de MediaPipe en `ultimo_error.log`. Son normales y no afectan el funcionamiento.

**La batería con el cuerpo no detecta los golpes.** Aleja o inclina la cámara hasta que se vean tus rodillas. Usa buena luz.

**Fondo mágico se ve con manchas.** Vuelve a capturar el fondo con la cámara quieta y ajusta la sensibilidad con `+` y `-`.

**El pedal no responde.** Pulsa `F2` en el modo de instrumentos y písalo otra vez. Para empezar de cero, borra `pedal.json`.

## Versión web

La carpeta `web/` contiene una versión para navegador construida con Vite, React y TypeScript. No reemplaza ni modifica la aplicación de escritorio.

### Estado de implementación

Los 15 modos están disponibles en la versión web:

- **Fase 1:** página de inicio, cámara y detector de manos, Triki, Gestos y Pintar en el aire.
- **Fase 2:** Líneas musicales, Puntos de la mano, Figuras, Piano y batería, Burbujas y Piedra, papel o tijera.
- **Fase 3:** Caras y filtros, Fondo mágico, Recortar objetos, Efectos de cámara, Instrumentos con teclas y pedal (piano con el teclado del PC, batería con el cuerpo y pedal) y Hoja de vida.

La hoja de vida web muestra `web/public/hoja_de_vida.pdf`, un ejemplo con datos ficticios generado por `web/scripts/crear_hoja_ejemplo.py`. Para mostrar otra hoja de vida, reemplaza ese archivo por un PDF con el mismo diseño (barras de título azules). Todo lo que esté en `web/public/` queda publicado en internet, así que revisa antes que no tenga datos que no quieras compartir.

### Ejecutar en desarrollo

Desde la carpeta `web/`:

```bash
npm install
npm run dev
```

Vite muestra la dirección local, normalmente `http://localhost:5173/`. La cámara funciona en `localhost` o mediante HTTPS.

Para generar el sitio estático:

```bash
npm run build
```

El resultado queda en `web/dist/`.

### Desplegar en Vercel

Usa esta configuración:

| Opción | Valor |
|---|---|
| Root Directory | `web` |
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |

`web/vercel.json` dirige todas las rutas a `index.html`. Esto permite abrir o recargar enlaces directos como `/triki` sin recibir un error 404.

### Privacidad

La cámara, MediaPipe, los dibujos y los juegos se procesan dentro del navegador. La aplicación no sube imágenes a un servidor. Los modelos de MediaPipe se descargan desde Google durante la primera carga y quedan bajo la caché del navegador.

### Diferencias frente a la aplicación de escritorio

- La cámara se selecciona por nombre y `deviceId`, no por un número de OpenCV.
- Los dibujos y las fotos se descargan desde el navegador en vez de guardarse en carpetas locales.
- Los récords, tutoriales y configuraciones se guardan en `localStorage`.
- El audio se sintetiza con Web Audio API y necesita una primera interacción para habilitarse.
- El pedal no puede leerse con las funciones globales de Windows. La versión web lo aprende con `F2` y acepta una tecla, un control de juego (Gamepad API) o una nota MIDI (Web MIDI) mientras la pestaña esté activa. La configuración se guarda en `localStorage`.
- Caras y filtros usa el detector de caras de MediaPipe (478 puntos) en lugar de Haar.
- Fondo mágico usa el separador de personas de MediaPipe, así que solo el efecto Invisible necesita capturar el fondo vacío.
- Recortar objetos dibuja un lazo libre con el pellizco y recorta con esa forma en lugar de GrabCut.
- Efectos de cámara se dibuja con WebGL 2 en lugar de OpenCV.
- La hoja de vida usa PDF.js y un PDF público de ejemplo. El documento privado de la aplicación de escritorio no se copia a la web.

Más información técnica en [`web/README.md`](web/README.md).

## Licencia

Licencia: por definir.
