# Solicitud de QR por apoderados

El ingreso escolar ofrece **«Soy apoderado: solicitar QR de mi pupilo»** cuando `VITE_GUARDIAN_PORTAL_ENABLED` no está deshabilitado. El formulario solicita escuela, evento, curso, RUT del alumno, nombre y RUT del solicitante, parentesco y al menos un contacto (correo o teléfono).

El servidor compara el RUT y curso con una única inscripción activa del evento. La respuesta pública es deliberadamente la misma cuando no hay coincidencia, para evitar consultar la nómina mediante el formulario. Se admiten hasta diez solicitudes por IP y hora. Las solicitudes coincidentes quedan en `organizations/{organizationId}/guardianRequests` y solo los administradores de esa escuela pueden leerlas.

En **Estudiantes y credenciales**, el administrador revisa la solicitud. Debe comprobar por un canal conocido que la persona esté autorizada; nombre, RUT y parentesco declarados no son prueba de identidad. Puede rechazarla o aprobarla para generar un enlace de un solo uso y enviarlo al contacto verificado. El enlace caduca a las 48 horas. El apoderado lo abre, pulsa **Mostrar credencial** y descarga el QR.

El backend exige `GUARDIAN_BACKEND_ENABLED=true` para el catálogo, la solicitud y la emisión. Los documentos incluyen `expiresAt` a siete días; el respaldo diario elimina hasta 400 solicitudes vencidas por escuela antes de crear la copia. Debe configurarse además la política TTL de Firestore para las colecciones `guardianRequests` y `guardianRateLimits` en el proyecto de producción, para mantener la limpieza aunque falle el respaldo.
