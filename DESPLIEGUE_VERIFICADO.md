# Publicación verificada

Firebase permanece en **Spark**. La web se publica en Firebase Hosting y Vercel; el portal de apoderados y los respaldos usan la API de Vercel. La cuenta `vercel-mp@mundopalabra-acceso.iam.gserviceaccount.com` accede a Firestore mediante identidad federada OIDC limitada al proyecto `mundopalabra-acceso` y al entorno Vercel Production. No se usa una clave privada persistente.

El respaldo diario se ejecuta con Vercel Cron a las 06:00 UTC. Guarda por escuela un JSON en el almacén privado `mundopalabra-respaldos`, lo lee de vuelta, comprueba SHA-256 y conserva 30 días. La primera ejecución manual en producción guardó y verificó **1.462 documentos** de `colegio-mundopalabra` el 19 de septiembre de 2026. La próxima ejecución programada debe comprobarse en los registros de Vercel y en `backupStatus/latest`.

El portal permite que una administración escolar genere un código de un solo uso para un estudiante. El código vence a las 48 horas; el canje es transaccional y tiene límite de intentos. Se comprobaron en producción el bloqueo de emisión sin sesión (401) y el rechazo de un código inexistente (404). La emisión y canje con una cuenta administradora deben comprobarse en la interfaz.

## Publicación desde GitHub Actions

El flujo `.github/workflows/deploy.yml` ejecuta pruebas, reglas en el emulador y compilación antes de publicar. Para usarlo se requieren Java 21 y los secretos `FIREBASE_SERVICE_ACCOUNT`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID` en el entorno GitHub `production`. Estos secretos de CI aún deben configurarse; las publicaciones actuales se hicieron con las sesiones locales autorizadas.

## Verificación de restauración

Un administrador autorizado puede descargar el archivo privado `school-backups/<escuela>/<fecha>.json` a un equipo seguro. Con el emulador Firestore activo y `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, ejecutar `node functions/verify-restore.mjs <archivo.json>`. El script rechaza un host remoto, restaura todos los documentos en el emulador y compara cada uno con el respaldo. No modifica producción.
