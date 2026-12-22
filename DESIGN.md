# Aspecto del Publicador

Consola oscura para desarrolladores, avanzada y con gráficos en movimiento. Lo pidió Pedro el 2026-12-22, después de descartar tres direcciones más sobrias.

## El telar

Es el gesto de la app y ocupa el tercio superior. Cada proyecto es un hilo que cruza cinco puertas, una por paso.

- Hecho: el tramo ondula, porque está vivo. Falta: se queda plano y punteado. No aplica: gris y punteado fino.
- La señal corre por cada hilo y choca en la primera puerta que falta.
- El hilo elegido se separa de los demás como bajo una lente.
- El paso en marcha vibra en ámbar; al terminar, una onda sale de su puerta.

Todo movimiento representa un dato. No se añade ninguno de adorno.

## Color

| Nombre | Valor | Uso |
|---|---|---|
| fondo | `#0a0c10` | Página |
| panel | `#10131a` | Consola, ficha y tarjeta |
| alto | `#181d26` | Selección |
| tinta / suave | `#e7ecf3` / `#9aa6b8` | Texto |
| señal | `#56e3c4` | Hecho, elegido y botón principal |
| falta | `#ff8468` | Pendiente y errores |
| marcha | `#ffd166` | Sólo lo que está ocurriendo ahora |

Cada estado lleva además icono o texto: el color nunca va solo.

## Letra

Martian Mono, alojada en `ui/fuentes`. Estrecha (80 %) para la interfaz y a su ancho normal para los nombres.

## Movimiento

Interfaz por debajo de 300 ms, con `cubic-bezier(0.23, 1, 0.32, 1)`. El nombre se descifra sólo al elegir con el ratón. El telar tiene botón de pausa, se detiene en segundo plano y se queda quieto con `prefers-reduced-motion`.
