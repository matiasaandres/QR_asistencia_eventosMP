# Auditoría técnica independiente — Mundo Palabra Acceso

**Fecha:** 21 de septiembre de 2026  
**Revisión:** `99a6726` (`main`)  
**Alcance:** aplicación React/Vite, servicios Firebase, reglas Firestore, API Vercel, respaldos, pruebas y despliegue.  
**Método:** lectura del código y configuración, contraste de llamadas con reglas, ejecución parcial de pruebas locales. No se inspeccionó la configuración real de Firebase/Vercel ni datos de producción. Las conclusiones sobre explotación deben confirmarse en el emulador y en el entorno desplegado.

## Resumen ejecutivo

La app dispone de separación por escuela, roles, transacciones para registrar movimientos y una batería amplia de pruebas de dominio. Hay, sin embargo, riesgos importantes en la recuperación ante desastres, la permanencia de una credencial canjeada y algunas rutas de autorización. La prueba local ejecutó **139 pruebas correctas de 141**; las otras dos no llegaron a ejecutarse por dependencias faltantes en esta copia (`exceljs` y `@firebase/rules-unit-testing`). Por ello no se debe interpretar ese resultado como fallo funcional de esas pruebas ni como aprobación de las reglas.

## Hallazgos prioritarios

### A1 — Alto — El respaldo diario puede no terminar dentro del límite de ejecución

**Evidencia:** `api/backup.js:9-23, 34-69`; `vercel.json:2-4`. La función enumera todos los documentos de cada escuela, incluidas subcolecciones, sin paginación ni límite de volumen. Procesa todas las escuelas en serie, serializa la copia completa, la sube, la descarga y verifica antes de pasar a la siguiente. `maxDuration` es 300 segundos.

**Impacto:** al crecer el historial, una ejecución puede agotarse antes de respaldar las últimas escuelas. No hay reanudación ni punto de control por escuela. El estado `backupStatus/latest` solo se actualiza después del trabajo de esa escuela; una interrupción puede dejar un éxito anterior aunque el respaldo del día no exista.

**Acción:** dividir por escuela y por páginas, establecer límite explícito de memoria y tiempo, registrar un estado `running` al inicio y comprobar diariamente que cada escuela tenga un respaldo **de la fecha esperada**, verificado y recuperable. Ensayar con un volumen igual o mayor al previsto en producción.

### A2 — Alto — La verificación del respaldo no prueba una restauración

**Evidencia:** `api/backup.js:52-58`; `functions/backupCore.js:25-39`; `functions/verify-restore.mjs`; `functions/tests/restoreEmulator.test.mjs`.

**Impacto:** la descarga y SHA-256 detectan daños en el archivo, pero no prueban que todos los tipos de datos, rutas, reglas o límites de escritura permitan recuperar una escuela completa. Una copia íntegra puede seguir siendo inutilizable para restaurar el servicio.

**Acción:** ejecutar restauraciones periódicas en un proyecto aislado y comparar conteos, muestras, referencias y operaciones críticas (login, nómina, check-in). Documentar RPO/RTO medidos. Mantener un procedimiento de recuperación que pueda ejecutarse sin depender de la interfaz de producción.

### A3 — Alto — El portal familiar pierde la credencial al cerrar o recargar la página

**Evidencia:** `functions/guardianCore.js:7-27`; `src/components/GuardianPortal.jsx:6-37`. El canje marca el código como usado dentro de una transacción. La respuesta se conserva solo en estado React y se genera una imagen descargable; después de recargar, la credencial desaparece y el mismo código no puede recuperarla.

**Impacto:** una persona que canjee el código y cierre la pestaña antes de guardar el QR pierde el acceso. Es un riesgo operativo especialmente alto en móviles y conexiones inestables. La interfaz lo advierte, pero no evita la pérdida.

**Acción:** ofrecer una credencial recuperable mediante autenticación del tutor o un token de recuperación separado y revocable. Como medida inmediata, hacer explícita la descarga antes de concluir el canje y probar recarga, cambio de dispositivo y pérdida de conexión.

### A4 — Medio alto — La regla de lectura del documento escolar usa una lista desnormalizada

**Evidencia:** `firestore.rules:74`; `firestore.rules:30-35`. La lectura de `organizations/{id}` depende de `memberUids`, mientras que las demás colecciones comprueban la membresía activa en `members/{uid}` y el estado de la organización.

**Impacto:** si se deshabilita una cuenta sin retirar su UID de `memberUids`, esa cuenta conserva acceso al documento de la escuela. El permiso de lectura difiere del modelo de roles usado por el resto de la app. El documento incluye nombre, contacto, plan y lista de UID; no se confirmó exposición de nómina o registros por esta vía.

**Acción:** exigir membresía activa y escuela activa también en `allow get/list`; probar los casos de usuario deshabilitado, escuela suspendida y miembro eliminado.

### A5 — Medio — El límite de intentos requiere verificar la configuración del proxy y la limpieza de documentos

**Evidencia:** `api/guardian/redeem.js:11-19`. El límite de 100 intentos por hora usa el primer valor de `x-forwarded-for` sin comprobar que venga de un proxy de confianza. No se limita el crecimiento de `guardianRateLimits` en la aplicación.

**Impacto:** la [documentación de Vercel](https://vercel.com/docs/headers/request-headers) indica que su plataforma sobrescribe `X-Forwarded-For`, por lo que no hay evidencia de suplantación de IP en el despliegue directo actual. Si se añade otro proxy, esa garantía debe comprobarse de nuevo. Los documentos `guardianRateLimits` necesitan una política TTL configurada en Firestore para evitar crecimiento indefinido. La entropía del código (24 bytes aleatorios) hace improbable adivinar una credencial.

**Acción:** confirmar el comportamiento real de cabeceras si cambia la topología, configurar TTL para `expiresAt` y observar el volumen de intentos y documentos.

### A6 — Medio — La creación de organizaciones expuesta como servicio contradice las reglas vigentes

**Evidencia:** `src/services/auth.js:190-249`; `firestore.rules:75-77`; `src/components/LoginScreen.jsx:8,59`. `registerOrganization` intenta crear una escuela desde una cuenta recién creada, pero la regla permite crear organizaciones solo a `platformAdmin`. La pantalla de login actual no ofrece esa función, así que no hay evidencia de que afecte hoy al flujo visible.

**Impacto:** cualquier futura reutilización de esa función producirá una cuenta Auth sin escuela y un error de permisos. La limpieza intenta borrar la cuenta, pero puede fallar.

**Acción:** retirar la función si el alta de escuelas es exclusiva del administrador maestro, o rediseñar y probar un alta pública explícita con autorización de servidor.

### A7 — Medio — Modo local y modo nube tienen garantías distintas para el control de acceso

**Evidencia:** `src/services/storage.js:1162-1317`. En nube, el movimiento y la bitácora se guardan con `runTransaction`. En modo local se actualizan `localStorage` para cupos y logs en operaciones separadas, con un identificador de log basado en tiempo y `Math.random()`.

**Impacto:** cierres inesperados, cuota de almacenamiento o dos pestañas pueden dejar cupos y bitácora desalineados o registrar dos veces. El estado local tampoco queda disponible en otros dispositivos. Esto requiere confirmar en la interfaz en qué condiciones el modo local se ofrece al operador.

**Acción:** para eventos reales, impedir check-in cuando no esté configurada la nube y mostrar un estado de solo lectura ante pérdida de conexión. Si el modo local es un producto soportado, darle una cola persistente, idempotencia y reconciliación probada.

### A8 — Medio — La cobertura automática no refleja todo lo que exige el despliegue

**Evidencia:** `.github/workflows/ci.yml`; `.github/workflows/quality.yml`; `.github/workflows/deploy.yml`; `package.json:7-13`. CI ejecuta pruebas unitarias y build; Quality añade emulador; el despliegue manual añade pruebas de `functions/tests/*.test.mjs`. Los tres flujos no usan la misma puerta de calidad. La prueba de integración también entra en `npm test`, aunque necesita paquetes y emulador.

**Impacto:** el resultado de una acción verde no implica el mismo nivel de validación que otra. Puede ser difícil distinguir fallos del producto, entorno o emulador.

**Acción:** definir un único comando de verificación para PR y despliegue, separar pruebas unitarias de integración y publicar resultados distinguibles. Fijar dependencias y evitar `npx --yes` durante puertas críticas si se busca reproducibilidad total.

## Observaciones adicionales

- `server/firebase.js:8-13` mantiene orígenes CORS explícitos, una buena restricción; deben mantenerse alineados con todos los dominios de producción. CORS no sustituye autenticación.
- `firestore.rules:493-501, 576-580` vincula movimientos a actualizaciones de cupo y registros; conviene ampliar pruebas de emulador para cambios de rol, restauración y condiciones de carrera.
- `api/backup.js:58` aplica retención de 30 días. Confirmar que el plazo cubra incidentes detectados tarde y requisitos de la organización.
- `src/services/storage.js` supera las 2000 líneas y concentra persistencia, migraciones y reglas operativas. Separar por dominio facilitaría revisiones y cambios sin regresiones.
- Los datos escolares contienen información personal de menores. Revisar, fuera del repositorio, quién tiene acceso administrativo a Firebase y Vercel, retención real, revocación de cuentas y respuesta a incidentes.

## Verificación realizada y límites

1. Revisión del commit `99a6726`, reglas, APIs, servicios, interfaces, workflows y pruebas.
2. Ejecución local con Node incluido en Codex: **141 pruebas detectadas, 139 aprobadas, 2 no ejecutadas por módulos ausentes**. El `npm` de la máquina apunta a una instalación inexistente; `node_modules` está incompleto. No se ejecutó el build ni el emulador.
3. No se hizo prueba de penetración, restauración real ni consulta de datos o configuración de producción. Las prioridades reflejan impacto potencial y evidencia de código, no incidentes confirmados.

## Orden recomendado

1. Ensayar restauración completa y asegurar respaldo diario verificable por escuela (A1, A2).
2. Resolver recuperación de credenciales del portal familiar (A3).
3. Unificar autorización del documento escolar y probarla en el emulador (A4).
4. Endurecer rate limiting y limpiar documentos temporales (A5).
5. Retirar el alta de escuelas inoperante, definir claramente el modo local y unificar las puertas de CI (A6–A8).

## Seguimiento de implementación (21 de septiembre de 2026)

- **A1 mitigado parcialmente:** cada escuela queda marcada `queued` al iniciar la ejecución y luego `running`, `success` o `failed`; la interfaz señala un respaldo atrasado. Sigue pendiente dividir la copia en trabajos reanudables y probar límites de tiempo/volumen.
- **A3 mitigado parcialmente:** el portal descarga automáticamente el QR al canjear el código. Sigue pendiente una recuperación autenticada si la descarga falla o se pierde el archivo.
- **A4 corregido en código:** la lectura del documento escolar usa membresía activa; se añadió prueba de regresión del usuario deshabilitado. Falta ejecutarla en el emulador.
- **A5 reevaluado:** la documentación de Vercel descarta la suplantación directa de `X-Forwarded-For` en el despliegue actual. Persiste la tarea de configurar TTL y observar abuso.
- **A8 mejorado:** CI, Quality y despliegue ejecutan pruebas unitarias, backend, reglas y build. La ejecución local del emulador quedó bloqueada por una instalación defectuosa de `firebase-tools` en este equipo.
