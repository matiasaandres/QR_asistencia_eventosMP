# Auditoría técnica — MundoPalabra Acceso

Fecha de actualización: 17 de septiembre de 2026
Versión auditada: 1.10.0

## Resultado ejecutivo

- 141 pruebas unitarias y de contrato aprobadas.
- Las pruebas de integración de reglas y restauración se ejecutan con Java 21 o superior.
- Compilación de producción aprobada.
- La auditoría de dependencias de producción no encontró vulnerabilidades conocidas (`npm audit --audit-level=moderate --omit=dev`).
- La aplicación usa Firebase Authentication, roles y aislamiento por organización.
- Las entradas, salidas y reingresos se registran mediante transacciones atómicas.

## Mejoras de seguridad incorporadas

- Separación explícita entre el portal escolar y el portal maestro, incluyendo el ingreso con Google.
- Configuración Firebase analizada como datos; nunca se ejecuta el texto pegado por el usuario.
- Content Security Policy y encabezados defensivos equivalentes en Firebase Hosting y Vercel.
- Caché Firestore en memoria y limpieza de datos locales sensibles al cerrar sesión en equipos compartidos.
- Integración opcional de Firebase App Check con reCAPTCHA Enterprise mediante `VITE_FIREBASE_APPCHECK_SITE_KEY`; la exigencia de tokens debe activarse en Firebase Console después de observar métricas.
- Respaldos nuevos firmados con HMAC-SHA-256 y clave privada no persistida.
- Reglas con autorización maestra solo mediante Custom Claims y aislamiento entre escuelas.
- Recuperación pública de QR retirada hasta disponer de un endpoint limitado y un segundo factor apropiado.

## Rendimiento

- El historial visible está paginado.
- La analítica usa documentos agregados por puerta y hora.
- Antes de reconstruir estadísticas se compara un conteo agregado; el historial completo solo se descarga cuando existe una desincronización o cambia la versión del esquema.
- Excel, PDF, ZIP y QR se cargan en paquetes separados bajo demanda.

## Gestión de accesos

- La pestaña **Entradas y accesos** permite agregar, renombrar y quitar accesos, conservando al menos uno.
- Cada acceso tiene una identidad estable y los nombres anteriores se agrupan en las métricas posteriores al cambio. Hay un máximo de 20 accesos.
- El panel muestra las sesiones por puerta y los movimientos del historial cargado. Quitar una puerta del selector conserva los movimientos anteriores.

## Maquetador de recintos escolares

- La creación guiada ofrece multicancha, casino, comedor, gimnasio o auditorio, y patio; cada recinto guarda ancho y largo en metros.
- El plano sitúa sillas, escenario, cancha, mesas y acceso con posiciones ajustables. El formulario rechaza distribuciones de sillas que exceden las medidas indicadas.
- Se pueden configurar varios pasillos entre columnas y entre filas con ancho en metros. En el plano, la paleta permite agregar escenario y pasillos con arrastrar y soltar, y mover los elementos ya colocados con el puntero o teclado.
- Al mover un pasillo, se reubican las sillas alrededor y se conservan sus identificadores y asignaciones.
- Los pasillos y el bloque de sillas comparten las mismas coordenadas de dibujo. Los planos escolares guardados se realinean al cargarse sin cambiar las asignaciones.
- Un administrador puede eliminar un recinto desde Asientos. La aplicación comprueba todas las referencias de eventos y exige liberar primero los asientos asignados; la regla de Firestore reserva el borrado a administradores.
- Los planos y asignaciones existentes conservan sus identificadores; las nuevas medidas solo se agregan a recintos creados con el maquetador escolar.

Los paquetes de Excel y PDF continúan siendo grandes, pero ya no forman parte del paquete inicial. Para volúmenes masivos conviene trasladar exportaciones y respaldos a tareas de backend.

## Riesgos y trabajo de plataforma pendiente

- El portal de apoderados y el respaldo diario usan una API de Vercel y un almacén privado Vercel Blob para mantener Firebase en Spark. Su activación requiere identidad federada de Vercel en Google Cloud, acceso a Firestore limitado a producción y una prueba real del canje y del respaldo. La interfaz permanece desactivada hasta ese momento.
- La publicación pasa las pruebas del emulador y la compilación mediante `.github/workflows/deploy.yml`; las instrucciones de activación se encuentran en `DESPLIEGUE_VERIFICADO.md`.

1. El claim maestro fue asignado y verificado en Firebase Authentication. La interfaz y las reglas están publicadas; comprobar funcionalmente `/master` con una sesión renovada y el archivado de eventos. `CLAIM_MAESTRO.md` conserva el procedimiento de provisión.
2. Activar la recuperación de QR mediante código de un solo uso después de configurar la identidad federada y comprobar el backend en producción.
3. Trasladar agregados y exportaciones muy grandes a tareas de backend cuando aumente el volumen.
4. Incorporar pruebas E2E en teléfonos reales para cámara, permisos, pérdida de red y operación simultánea de varias porterías.
5. Definir retención, eliminación y respuesta a incidentes para los datos personales escolares.

## Verificación

```text
npm test
npm run test:rules
npm run build
npm audit --audit-level=moderate
```
