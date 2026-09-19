# Publicación verificada

El flujo `.github/workflows/deploy.yml` ejecuta pruebas de la aplicación, reglas de Firestore en el emulador y compilación antes de publicar Hosting, reglas y Vercel. Requiere Java 21. Para usarlo se deben configurar los secretos de despliegue `FIREBASE_SERVICE_ACCOUNT`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID` en el entorno GitHub `production`.

El proyecto Firebase permanece en **Spark**. El portal de apoderados y el respaldo diario están implementados como API de Vercel (`api/guardian/*` y `api/backup.js`), pero permanecen desactivados hasta configurar la identidad federada de Vercel en Google Cloud. No se creó ni transfirió una clave privada de Firebase.

Se creó el almacén privado Vercel Blob `mundopalabra-respaldos`, conectado al entorno Production. Los respaldos diarios se guardarán por escuela, se leerán de vuelta y se comprobará su SHA-256; el código conserva 30 días. El código de apoderado vence a las 48 horas y se consume en una transacción.

## Activación pendiente

1. Configurar un pool y proveedor OIDC de Google Cloud para el emisor `https://oidc.vercel.com/mundo-palabra-acceso`, audiencia `https://vercel.com/mundo-palabra-acceso` y sujeto de producción `owner:mundo-palabra-acceso:project:mundopalabra-acceso:environment:production`.
2. Crear la cuenta `vercel-mp@mundopalabra-acceso.iam.gserviceaccount.com` con `roles/datastore.user` sobre el proyecto. Conceder `roles/iam.workloadIdentityUser` únicamente al sujeto anterior.
3. Configurar `CRON_SECRET` y `GUARDIAN_BACKEND_ENABLED=true` en Vercel Production, agregar un cron diario para `GET /api/backup` y desplegar. Solo después de probar emisión, canje único y respaldo verificado, compilar la web con `VITE_GUARDIAN_PORTAL_ENABLED=true` y publicar ambos alojamientos.

La configuración de IAM necesita aprobación explícita porque otorga acceso a datos escolares desde Vercel. Hasta entonces `/guardian` indica que el portal está en preparación y no hay enlaces de recuperación en la administración.

## Verificación de restauración

Un administrador autorizado puede descargar el archivo privado `school-backups/<escuela>/<fecha>.json` a un equipo seguro. Con el emulador Firestore activo y `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, ejecutar `node functions/verify-restore.mjs <archivo.json>`. El script rechaza un host remoto, restaura todos los documentos en el emulador y compara cada uno con el respaldo. No modifica producción.
