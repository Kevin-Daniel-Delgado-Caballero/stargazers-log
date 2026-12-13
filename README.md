# Stars

Aplicación web para iniciar sesión con GitHub y consultar los repositorios que has marcado con una estrella. La lista se obtiene directamente de la API de GitHub, incluye todas las páginas y no se guarda en el navegador.

## Requisitos

- Node.js 20 o posterior.
- Una OAuth App de GitHub con la URL de callback `http://localhost:3000/auth/github/callback`.

## Inicio local

1. Crea una OAuth App en GitHub y copia su Client ID y Client Secret.
2. Copia `.env.example` a `.env` y completa `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` y `SESSION_SECRET`. El secreto de sesión debe tener al menos 32 caracteres aleatorios.
3. Instala y ejecuta la aplicación:

   ```sh
   npm install
   npm start
   ```

4. Abre `http://localhost:3000`.

Puedes generar el secreto de sesión con:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Al desplegar, configura `APP_URL` con el origen HTTPS público y registra exactamente `${APP_URL}/auth/github/callback` como callback de la OAuth App. Si el servicio está detrás de un proxy HTTPS, configura también `TRUST_PROXY=true`.

## Permisos de GitHub

La aplicación solicita `repo`, `read:user` y `offline_access`: necesita `repo` para consultar también las estrellas de repositorios privados. GitHub define `repo` como acceso amplio de lectura y escritura a repositorios públicos y privados; la aplicación solo usa la API para leer el perfil y los repositorios con estrella. `offline_access` permite renovar los tokens de acceso sin pedir iniciar sesión repetidamente. Puedes revocar el acceso desde la configuración de aplicaciones autorizadas de GitHub.

Los tokens permanecen en una sesión del servidor; no se envían al JavaScript del navegador ni se guardan en `localStorage`. La cookie de sesión es `HttpOnly`, `SameSite=Lax` y, bajo HTTPS, `Secure`.

## Despliegue

El servidor usa el almacén de sesiones en memoria de `express-session`, adecuado para desarrollo y una única instancia pequeña. Para producción con reinicios o varias instancias, reemplázalo por un almacén de sesiones compartido y persistente; no uses `MemoryStore` como almacenamiento de producción.
