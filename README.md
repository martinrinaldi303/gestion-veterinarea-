# Gestión Veterinaria

App web para llevar la salud y la medicación de tus mascotas: **Node.js + Express + MySQL**,
ingreso con **Google**, un **dashboard** y un **asistente** que responde con gráficos, y
**avisos por correo** antes de cada dosis.

## Qué hace

- **Alta guiada en 5 pasos**: datos (con foto), intervenciones (pregunta si está castrado/a y
  otras cirugías), enfermedades, medicación (qué toma y **cada cuánto**) y confirmación. Cada
  intervención y cada enfermedad puede llevar **varias medicaciones** (lo que se le indicó).
- **Historial sanitario** de cada mascota (diseño de Google Stitch): enfermedades, medicación,
  intervenciones, evolución de peso, próximas dosis y últimas dosis aplicadas. Cada enfermedad e
  intervención muestra su medicación, y se le pueden sumar más desde su tarjeta.
- **Carnet de vacunación**: vacunas con su vencimiento, dosis aplicadas, carnet escaneado (foto o
  PDF) y versión para imprimir.
- **Registrar dosis**: un botón y la próxima se programa sola según la frecuencia. En la ficha queda
  quién registró cada una.
- **Stock de medicación** (opcional): cuánto queda, hasta cuándo alcanza y aviso antes de que falte. Cada
  dosis registrada se descuenta sola y el Dashboard junta todo lo que hay que conseguir.
- **Alergias**: a la vista en la ficha y cada vez que se le da o se le carga un remedio.
- **Compartir por link y QR** el carnet de vacunación o la ficha completa: se abre sin cuenta, es
  de sólo lectura, siempre muestra lo último cargado y se puede dejar de compartir cuando quieras.
  El QR se descarga para imprimirlo.
- **Cada cuánto**: en horas (por ejemplo, cada 5 horas), días, semanas, meses o años. La próxima
  dosis siempre se cuenta desde la **última aplicación** (con su hora, si es cada tantas horas), no
  desde el día en que se carga el dato.
- **Dashboard**: dosis de la semana, atrasadas, próximas 30 días y gráficos (dosis por mes, peso,
  tipos de animal, medicación y enfermedades).
- **Asistente**: preguntás en español ("¿cuánto pesa Rocky?", "¿qué dosis están atrasadas?",
  "¿está castrado Michi?") y responde con tus datos y un gráfico a la derecha.
- **Avisos por correo** antes de cada vencimiento: cada usuario elige a qué correo, a qué hora y con
  cuántos días de anticipación (y puede mandarse una prueba). La medicación cada tantas horas
  avisa aparte, a la hora de cada dosis.
- **Modo oscuro** con un botón (o según el tema del sistema) y sin emojis.
- **Se adapta a cualquier pantalla** (celular, tablet o PC) y se puede **abrir desde el celular**
  escaneando un código QR. En el celular las tablas se ven como tarjetas y los botones son más grandes.
- **Nada se borra**: las mascotas se dan de baja o se registra el deceso, y se pueden reactivar.
- **Multiusuario con Google**: cada persona entra con su cuenta y ve sólo sus mascotas; los avisos
  le llegan a su correo (el de la cuenta u otro que elija).
- **Familia**: el dueño suma por correo a quienes también cuidan a la mascota (botón "Familia" en la
  ficha). Ven todo, cargan datos y registran dosis; sólo el dueño la da de baja o la comparte.
  Sirve para un refugio con hogares de tránsito: el refugio ve todos sus animales y cada hogar, sólo
  los que le asignaron.
- **App instalable y notificaciones**: se instala en el celular o la PC ("Instalar la app") y los
  avisos también llegan como notificación ("Avisos en este dispositivo").
- **Bienvenida para cuentas nuevas** y un único correo a los 2 días si todavía no cargaron una mascota.
- **Manual de uso** en `/ayuda.html` y **privacidad** en `/privacidad.html`.
- **Panel de administración**: CPU, memoria RAM, disco, tiempo encendido, usuarios en línea y
  cuentas (agregar, hacer admin, suspender y reactivar).

## Requisitos

- [Node.js](https://nodejs.org) 20 o superior.
- MySQL 8 **o** el MariaDB que trae [XAMPP](https://www.apachefriends.org).

## Puesta en marcha

```bash
npm install
```

```bash
copy .env.example .env
```

En `.env` completá al menos `DB_PASSWORD` (la contraseña de root de MySQL; en XAMPP suele ir vacía).

**Iniciá la base de datos** (una de las dos):

- MySQL instalado como servicio: en una terminal **como administrador**
  ```bash
  net start MySQL80
  ```
- XAMPP: abrí el panel de XAMPP y tocá **Start** en MySQL.

Creá la base y, si querés, cargá datos de ejemplo:

```bash
npm run init-db
```

```bash
npm run seed
```

Arrancá:

```bash
npm start
```

Abrí **http://localhost:3000**. Con `ALLOW_DEV_LOGIN=true` aparece **"Entrar como demo"**, que
no necesita Google (el seed carga sus datos para el usuario demo).

## Abrir desde el celular

> Sólo funciona con `ALLOW_DEV_LOGIN=true`: desde el celular no se puede entrar con Google, porque
> Google no acepta direcciones de red local. Con el demo apagado, el botón "Abrir en el celular" no
> aparece. En la PC, en cambio, Google funciona aunque abras la app con la IP de la red: el botón
> hace el ingreso por `http://localhost:3000`.

1. Con la app corriendo en la PC, tocá **Abrir en el celular** en el menú lateral.
2. Escaneá el código QR con la cámara del celular (o escribí la dirección que aparece, por
   ejemplo `http://192.168.0.16:3000`; también se muestra en la consola al arrancar).
3. Entrá con **Entrar como demo**.

Para que funcione:

- El celular tiene que estar en la **misma red** que la PC (el mismo WiFi o router), y la PC
  prendida con MySQL y la app corriendo.
- El Firewall de Windows tiene que permitir a **Node.js en redes privadas** (Windows lo pregunta la
  primera vez que arranca Node).
- Si aparece más de una dirección, la que sirve es la de tu red real; las de VirtualBox o WSL no.
- El ingreso **con Google funciona sólo desde la PC**: Google no acepta direcciones de red local.
  Para usarlo desde el celular habría que publicar la app en internet con HTTPS.
- **Ojo:** cualquiera conectado a tu misma red puede abrir la app y entrar como demo.

## Configurar Google

1. Entrá a <https://console.cloud.google.com/apis/credentials>.
2. Creá un **ID de cliente de OAuth** de tipo *Aplicación web* (o abrí uno que ya tengas).
3. En **URIs de redireccionamiento autorizados** agregá `http://localhost:3000/auth/google/callback`
   y guardá. Si falta, Google muestra **"Error 400: redirect_uri_mismatch"**.
4. Copiá el *Client ID* y el *Client Secret* a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env`
   (esta app usa el flujo del servidor: necesita los dos).
5. Reiniciá el servidor: aparece **"Continuar con Google"**.

Si la pantalla de consentimiento de Google está en modo **Prueba**, sólo pueden entrar las cuentas
cargadas como "usuarios de prueba"; para que entre cualquiera hay que **publicarla**.

## Cuentas y administración

- Cada cuenta de Google es un usuario distinto y ve **sólo sus mascotas**. Google deja elegir la
  cuenta al entrar, así varias personas pueden usar la misma PC.
- `ADMIN_EMAILS` (en `.env`, separados por coma) son administradores fijos: no se les puede quitar
  el rol ni suspender desde el panel.
- `REGISTRO_ABIERTO=true` deja entrar a cualquier cuenta de Google. Con `false` sólo entran las
  cuentas que un admin agregó antes.
- El **panel de administración** (menú lateral, sólo admins) muestra CPU, memoria RAM, disco, tiempo
  encendido, usuarios en línea y la lista de cuentas. Desde ahí se **agregan cuentas** por correo
  (con rol usuario o administrador), se hace o se deja de hacer admin a alguien, y se **suspende**
  o reactiva una cuenta. Una cuenta suspendida queda afuera al instante; sus datos se conservan.
  **Marcar como refugio** deja anotado que a esa cuenta no se le cobra nunca (hoy no cambia nada más:
  la app es gratis para todos).
- El admin no ve las mascotas de los demás: sólo cuántas tiene cada cuenta.

## Avisos por correo

**Cada usuario** configura sus avisos en el menú lateral, **Recordatorios > Configurar avisos**:

- si quiere recibirlos o no;
- a qué **correo** (vacío = el de su cuenta de Google);
- a qué **hora** y en qué **zona horaria** (la primera vez se toma la del dispositivo; sin zona,
  la de `TZ_CRON`);
- con cuánta **anticipación**: el mismo día, 1, 2 o 3 días antes, o una semana antes;
- **Mandarme una prueba**: manda un correo de ejemplo con sus dosis pendientes (uno por minuto).

La app revisa cada minuto a quién le llegó su hora y le manda **un solo correo por día** con todas
sus dosis por vencer. Si el servidor estuvo apagado a esa hora, el correo sale apenas vuelve, ese
mismo día. El botón **Notificar** (barra superior) hace el chequeo en el momento.

Los avisos son **de cada persona**: a quien cuida una mascota de otro le llegan los de esa mascota, con
sus propias preferencias, aunque el dueño tenga apagados los suyos.

### La cuenta de envío (la configura quien administra el servidor)

Es la cuenta **desde** la que salen todos los avisos. Con Gmail hace falta la verificación en 2
pasos y una **contraseña de aplicación** (<https://myaccount.google.com/apppasswords>), no la clave
normal:

```
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=tucuenta@gmail.com
MAIL_PASS=la-contraseña-de-aplicacion
MAIL_FROM="Gestión Veterinaria <tucuenta@gmail.com>"
```

- Si falta `MAIL_HOST` o `MAIL_USER` no sale ningún correo **y no se marca nada**: las dosis quedan
  pendientes y se avisan solas cuando se configure. El panel de administración lo advierte.
- `NOTIF_HORA` y `NOTIF_DIAS_ANTICIPACION` son los valores **por defecto** para quien todavía no
  eligió los suyos.
- Si el envío falla (por ejemplo, la contraseña está mal), se reintenta a los 15 minutos; el error
  queda en la consola del servidor.

## Notificaciones push

Opcionales. Generá las claves una sola vez y pegalas en el `.env`:

```bash
npm run vapid
```

Sin `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` la app funciona igual, pero no aparece "Avisos en este
dispositivo". Las notificaciones necesitan https (o `localhost`). En el iPhone sólo funcionan con la
app instalada en la pantalla de inicio.

## Problemas comunes

| Mensaje | Qué hacer |
|---|---|
| "No hay conexión con la base de datos" / `ECONNREFUSED` | MySQL no está corriendo: iniciá el servicio o MySQL en XAMPP y tocá **Reintentar**. |
| `ER_ACCESS_DENIED_ERROR` | Usuario o contraseña incorrectos: revisá `DB_USER` y `DB_PASSWORD` en `.env`. |
| `ER_BAD_DB_ERROR` | La base no existe todavía: `npm run init-db`. |
| "Entrar como demo" no aparece | Poné `ALLOW_DEV_LOGIN=true` en `.env` y reiniciá. |

Una base creada con una versión anterior se actualiza sola al arrancar (agrega las columnas y
tablas nuevas sin perder datos).

## Desarrollo

```bash
npm run dev     # reinicia solo al guardar
npm test        # tests de la lógica (fechas, asistente, validaciones); no usan base
```

La arquitectura y las reglas del proyecto están en [CLAUDE.md](CLAUDE.md). El diseño original
de Google Stitch quedó como referencia en [docs/stitch/](docs/stitch/).
