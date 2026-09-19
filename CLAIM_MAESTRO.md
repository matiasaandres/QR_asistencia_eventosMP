# Activación del claim de administrador maestro

## Estado de esta instalación

El 17 de septiembre de 2026 se asignó y verificó en Firebase Authentication
`platformAdmin: true` para el UID maestro confirmado. La interfaz se publicó en
Vercel y Firebase Hosting; ambos despliegues terminaron correctamente. Un error
de carga inicial detectado en Firebase Hosting fue corregido y la corrección se
publicó en ambos alojamientos. Las reglas se publicaron después de probar en el
emulador el acceso por claim maestro y el archivado de eventos antiguos. Falta
la comprobación funcional del portal maestro y del archivado por el usuario.

Hay dos direcciones públicas de la aplicación:

- Vercel: <https://mundopalabra-acceso-alpha.vercel.app/master>
- Firebase Hosting: <https://mundopalabra-acceso.web.app/master>

Cada alojamiento web requiere su propia publicación. Primero se publica la
interfaz en Vercel y Firebase Hosting. Después se cierra sesión, se vuelve a
entrar en `/master` en ambas direcciones y se confirma que el panel y las
organizaciones son accesibles. Solo entonces se publican las reglas nuevas de
Firestore en `mundopalabra-acceso`; esa publicación afecta a ambas direcciones.

## Procedimiento de provisión para otras instalaciones

El portal maestro y las reglas de Firestore aceptan únicamente un Custom Claim
firmado por Firebase Authentication: `platformAdmin: true` o
`role: "master_admin"`. El correo electrónico ya no concede privilegios.

Antes de desplegar esta versión, un administrador del proyecto Firebase debe
asignar el claim a la cuenta maestra mediante Firebase Admin SDK en un entorno
administrativo con credenciales de servicio. Ejemplo con Node.js:

```js
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

initializeApp({ credential: applicationDefault() });
const auth = getAuth();
const user = await auth.getUserByEmail(process.env.MASTER_EMAIL);
await auth.setCustomUserClaims(user.uid, {
  ...user.customClaims,
  platformAdmin: true
});
console.log(`Claim asignado a UID ${user.uid}`);
```

Ejecute el código con `firebase-admin` instalado en ese entorno y con
`GOOGLE_APPLICATION_CREDENTIALS` apuntando a una credencial autorizada.
Use el proyecto Firebase `mundopalabra-acceso`, confirme el UID y el proyecto
antes de aplicar el cambio. Luego cierre e inicie sesión nuevamente en `/master`
para renovar el ID token. Verifique que el panel maestro y el acceso a las
organizaciones funcionan antes de publicar las nuevas reglas de Firestore.

No guarde la credencial de servicio en este repositorio.
