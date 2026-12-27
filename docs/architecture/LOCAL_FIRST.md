# Local-first

- Todo el núcleo se ejecuta en el ordenador del usuario; no hay servidor central ni cuentas.
- Transporte MCP: stdio. No se abre ningún puerto.
- Tras instalar dependencias, compilar, probar y ejecutar no requiere Internet, GitHub,
  Cloudflare ni credenciales de IA.
- Ableton nunca se expone a Internet; no habrá túneles hacia él.

## Verificación

`tests/security/isolation.test.ts` arranca el servidor con un guardián que mata el proceso si
intenta usar la red (`connect`, `listen`, UDP, DNS, `fetch`) y con el entorno mínimo que pasa el
cliente MCP. Además comprueba estáticamente que el código no importa red, procesos ni evaluación
dinámica. La suite completa también pasó dentro de un sandbox sin red.

Límites de la prueba: el guardián es de nivel JavaScript (no un aislamiento del sistema operativo)
y no se ha probado en una máquina limpia sin conexión.

## Evolución hacia MCP remoto

La lógica depende de `Executor.execute(operación, argumentos, signal)`, no del transporte. Un MCP
remoto sería otro adaptador de entrada, opcional y desactivado por defecto, y necesitaría
autenticación, autorización por dispositivo y un canal saliente desde el ordenador. No se
implementa ahora.
