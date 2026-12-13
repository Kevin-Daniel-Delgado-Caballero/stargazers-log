# Stars

Sitio estático para consultar los repositorios públicos marcados con estrella por cualquier usuario de GitHub. No requiere servidor, Node.js, credenciales OAuth ni compilación.

## Publicar en GitHub Pages

1. En el repositorio, abre **Settings → Pages**.
2. En **Build and deployment**, selecciona **Deploy from a branch**, elige la rama principal y la carpeta raíz (`/`).
3. Abre la URL que muestra GitHub Pages y escribe el nombre de usuario de GitHub que quieres consultar.

La página recuerda el usuario en la URL (`?user=...`), así que al volver a abrirla carga su colección automáticamente. También puedes compartir ese enlace.

## Límites

GitHub Pages solo sirve archivos estáticos. Por eso esta versión no inicia sesión ni puede consultar estrellas privadas: obtiene únicamente las estrellas públicas mediante la API pública de GitHub. La API limita las consultas no autenticadas, por lo que podrías tener que esperar si se alcanza su límite.

Para consultar datos privados o autenticar la cuenta se necesita un backend que proteja las credenciales; no es seguro poner un secreto OAuth en un repositorio público.
