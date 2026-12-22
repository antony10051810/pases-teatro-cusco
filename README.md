# Sistema de Pases de Palco · Teatro Municipal del Cusco

Sistema para **emitir pases de palco con código QR firmado** y **validarlos en la puerta** con el celular. Cada pase sirve una sola vez y el gerente ve en vivo quién entró.

```
sistema-pases-tmc/
├── supabase/schema.sql          ← base de datos (se pega una vez en Supabase)
├── web/                         ← la aplicación (se publica en internet)
│   ├── index.html
│   ├── js/config.js             ← AQUÍ van la URL y la clave de Supabase
│   └── ...
└── .github/workflows/           ← tarea automática para que la base no se "duerma"
```

---

## 1. Cómo funciona

| Rol | Quién | Qué hace |
|---|---|---|
| **Administrador** | Gerente | Ve el panel en vivo, crea y activa usuarios, fija cupos y configura el sistema |
| **Emisión** | Encargada de impresión | Emite los pases de cada función, descarga el Word, anula o reemplaza pases |
| **Control** | Máximo 2 personas en el cafetín | Escanea los pases con el celular |

**Seguridad:**
- Cada QR lleva una **firma digital** que solo el servidor sabe calcular. La clave se genera sola al instalar y **nadie la conoce**: ni la encargada, ni los controladores, ni el programador.
- Cuando un pase se escanea queda marcado como **usado en el servidor**. Si alguien llega con una fotocopia o una foto del mismo pase, el otro celular la rechaza al instante.
- Un pase solo es válido **el día de su función**.
- Los pases anulados quedan bloqueados.
- Queda registrado **quién emitió, quién anuló y quién dejó pasar** cada pase, y a qué hora.

**Lo que ve el controlador al escanear:**
- 🟩 **PASE VÁLIDO** + el palco en letras grandes, por ejemplo "PALCO B‑2", para que el acomodador lleve a la persona.
- 🟥 **YA FUE USADO** (posible copia), **PASE FALSO**, **PASE ANULADO** o **NO ES UN PASE**.
- 🟧 **NO ES PARA HOY**.

---

## 2. Probar sin instalar nada (modo demo)

Si `web/js/config.js` está vacío, la app funciona en **modo demo**. Usa datos de prueba que se guardan solo en ese navegador.

1. Abre la carpeta `web` con un servidor local. Por ejemplo, desde una terminal dentro de `web`:
   `python -m http.server 8000`
2. Entra a `http://localhost:8000` y elige "Gerente", "Encargada impresión" o "Control 1/2". La contraseña es `demo1234`.

> Así se le puede mostrar el sistema al gerente antes de crear las cuentas reales.

---

## 3. Instalación real (una sola vez, unos 30 minutos)

### Paso 1 · Crear la base de datos en Supabase (gratis)
1. Entra a **https://supabase.com** y crea una cuenta **con el correo institucional del teatro**, no con un correo personal.
2. **New project** → nombre: `pases-teatro` → región: **South America (São Paulo)** → crea una contraseña de base de datos y guárdala en un lugar seguro.
3. Cuando termine de crearse, abre **SQL Editor → New query**. Pega todo el contenido de `supabase/schema.sql` y pulsa **Run**. Tiene que decir *Success*.
4. Ve a **Authentication → Sign In / Providers → Email**:
   - Deja activado **Email**.
   - Opcional: desactiva **Confirm email** para que no sea necesario confirmar por correo. Si lo dejas activado, cada usuario tendrá que abrir el enlace que le llega antes de entrar.
5. Ve a **Project Settings → API** y copia dos datos:
   - **Project URL**, por ejemplo `https://abcdxyz.supabase.co`
   - **anon public key**. Es una clave larga y es pública, no es secreta.
   - ⚠️ **Nunca** uses ni compartas la clave **service_role**.

### Paso 2 · Configurar la app
Abre `web/js/config.js` y pega los dos datos:
```js
SUPABASE_URL: 'https://abcdxyz.supabase.co',
SUPABASE_ANON_KEY: 'eyJhbGciOi...',
```

### Paso 3 · Publicar la app en internet (gratis, con HTTPS)
La cámara del celular solo funciona en páginas con **https**. Hay dos opciones:

**Opción A · Netlify (la más fácil)**
1. Entra a **https://app.netlify.com/drop**. Si la cuenta es institucional, inicia sesión con ella.
2. Arrastra la carpeta **`web`** completa a la página.
3. Te da una dirección como `https://pases-teatro.netlify.app`. Puedes cambiar el nombre en *Site settings*.

**Opción B · GitHub Pages**
1. Sube esta carpeta a un repositorio de GitHub.
2. Ve a *Settings → Pages* y publica la carpeta `web`.

Luego vuelve a Supabase → **Authentication → URL Configuration** y pon esa dirección en **Site URL**.

### Paso 4 · Crear el primer usuario (el gerente)
> ⚠️ **El primer usuario que se registre queda automáticamente como Administrador.** Por eso el gerente debe ser el primero.

1. El gerente abre la dirección de la app → **Solicitar acceso** → escribe su nombre, correo y contraseña.
2. Entra con esos datos y ya ve todas las pestañas.

### Paso 5 · Crear a los demás usuarios
1. La encargada de impresión y los controladores abren la app y pulsan **Solicitar acceso**.
2. El gerente entra a **Ajustes → Usuarios**. A cada uno le pone el rol (**Emisión** o **Control**), marca **Activo** y pulsa **Guardar**.
3. Si un trabajador deja el teatro o pierde su celular, el gerente le quita **Activo** y queda bloqueado al instante.

### Paso 6 · Revisar palcos y configuración
En **Ajustes** revisa:
- los **cupos** de cada palco (vienen Alcaldía 11, A‑1 13 y los demás 11);
- el **prefijo** de la serie;
- dónde va el **QR**: en el frente, en lugar del sello, o en el reverso;
- si se permite **salida y reingreso** en el intermedio.

---

## 4. Instalar la app en los celulares (APK)

### Opción rápida: sin APK
En el celular Android, abre la dirección en **Chrome** → menú ⋮ → **Agregar a pantalla principal / Instalar app**. Queda un ícono "Pases TMC" que abre a pantalla completa, igual que una app.

### Opción APK: archivo instalable
1. Entra a **https://www.pwabuilder.com**, pega la dirección de la app (por ejemplo `https://pases-teatro.netlify.app`) y pulsa **Start**.
2. Elige **Package for stores → Android → Generate package**. Deja que la opción de firma (*signing key*) se genere automáticamente.
3. Descarga el `.zip`. Adentro hay:
   - el archivo **`.apk`**, que es el que se instala;
   - un archivo **`signing.keystore`** con sus contraseñas. ⚠️ **Guárdalo en un lugar seguro:** hace falta para publicar actualizaciones del APK.
   - un archivo **`assetlinks.json`**.
4. Copia `assetlinks.json` dentro de la carpeta `web/.well-known/` y vuelve a publicar la carpeta `web`. Así la app abre sin la barra de dirección del navegador.
5. Pasa el `.apk` a cada celular (por WhatsApp, cable o Drive) y ábrelo. Android pedirá **permitir instalar apps de esta fuente**: acepta solo para ese archivo.
6. La primera vez, la app pedirá permiso de **cámara**: hay que **Permitir**.

> Al actualizar la app (los archivos de `web`), los celulares reciben los cambios solos. No hace falta reinstalar el APK.

---

## 5. Evitar que la base de datos se "duerma"

En el plan gratuito, Supabase **pausa el proyecto si pasa una semana con poca actividad**. Los datos no se pierden, pero la app deja de funcionar hasta que alguien lo reactive desde el panel de Supabase (**Resume project**). Para evitarlo:

1. Sube esta carpeta a un repositorio de **GitHub**. Puede ser privado.
2. En el repositorio ve a **Settings → Secrets and variables → Actions → New repository secret** y crea dos secrets:
   - `SUPABASE_URL` = la Project URL
   - `SUPABASE_ANON_KEY` = la anon public key
3. Ve a la pestaña **Actions** y habilita los workflows. La tarea *"Mantener activa la base de datos"* hace una consulta pequeña cada 3 días.

**Además, antes de cada función** abre la app y revisa que cargue. Si ves "Sin conexión" en todas las redes, entra a Supabase y verifica que el proyecto no esté pausado.

---

## 6. Uso diario

### Encargada de impresión
1. **Emitir pases** → escribe el nombre del evento, la fecha y la hora → revisa las cantidades por palco.
2. Pulsa **Emitir pases y descargar Word**. Se descarga el Word en A4 horizontal, con 6 pases por hoja y su reverso en la hoja siguiente.
3. Imprime a **doble cara**. Haz primero una hoja de prueba para confirmar la opción de volteo de la impresora (normalmente "borde corto").
4. Si un invitado pierde su pase: **Eventos** → elige el evento → escribe la serie → **Reemplazar e imprimir nuevo**. El pase anterior queda anulado.
5. Si perdiste el archivo Word: **Eventos** → elige el evento → **Descargar Word de pases válidos**.

### Controladores (cafetín)
1. Abre la app → pestaña **Puerta** → **Activar cámara**. La cámara queda encendida.
2. Apunta al QR de cada pase:
   - 🟩 **verde**: deja pasar y dile al acomodador el palco que aparece en grande;
   - 🟥 **rojo**: **no deja pasar** y avisa al supervisor;
   - 🟧 **naranja**: lee el mensaje (por ejemplo, "no es para hoy").
3. La pestaña **Ocupación** muestra cuántas personas hay en cada palco.
4. Si está habilitado el reingreso, cambia arriba a **SALIDA** para registrar a quien sale en el intermedio.

### Gerente
- **Panel en vivo**: personas adentro, pases por llegar, ocupación de cada palco, **intentos con pases falsos o copias** (con hora y controlador) y últimos ingresos. Se actualiza solo cada 5 segundos.
- **Ajustes**: usuarios, palcos y cupos, configuración.

---

## 7. Antes del primer evento real (prueba general)
1. Emitan un evento de prueba **para hoy** con 2 o 3 pases e imprímanlos.
2. Escaneen un pase → debe salir **verde**.
3. Escaneen el mismo pase con **el otro celular** → debe salir **YA FUE USADO**.
4. Saquen una fotocopia de otro pase, escaneen el original y luego la copia → la copia debe salir **rojo**.
5. Anulen un pase desde **Eventos** y escanéenlo → debe salir **PASE ANULADO**.
6. Revisen en el **Panel en vivo** que aparezca todo.

---

## 8. Notas técnicas (para soporte)
- **Frontend:** HTML, CSS y JavaScript sin compilación. Las librerías van incluidas en `web/lib` (supabase-js, JSZip, qrcode-generator, jsQR), así que no depende de CDNs.
- **Backend:** PostgreSQL en Supabase. Toda la lógica está en funciones `security definer` (`emitir_pases`, `validar_pase`, `anular_pase`, `reemplazar_pase`, `registrar_salida`, `resumen_evento`…).
- **RLS:** activado en todas las tablas. Las tablas `pases` y `escaneos` no se pueden leer directamente: solo a través de las funciones.
- **Firma del QR:** HMAC‑SHA256 con una clave de 256 bits guardada en `privado.secreto`, un esquema que la API no expone. Formato del QR: `TMC2|<serie>|<firma>`.
- **Concurrencia:** `validar_pase` bloquea la fila del pase (`FOR UPDATE`). Si los 2 controladores escanean el mismo pase al mismo tiempo, solo uno sale verde.
- **Hora oficial:** America/Lima.
- **Respaldo:** el plan gratuito no incluye backups automáticos. Una vez al mes conviene exportar las tablas desde *Table Editor → Export to CSV* o con `supabase db dump`.
- **Cambiar la clave de firma** (solo si se sospecha que se filtró): en el SQL Editor ejecutar
  `update privado.secreto set clave = encode(extensions.gen_random_bytes(32),'hex');`
  ⚠️ Esto **invalida todos los pases ya impresos**.
