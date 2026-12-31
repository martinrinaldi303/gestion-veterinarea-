# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Gestión Veterinaria es una app web para que un dueño gestione la salud y la medicación de sus
mascotas: **Node.js (Express, CommonJS) + MySQL + Google OAuth**, frontend HTML/JS sin build,
un asistente por reglas que responde con gráficos y avisos por mail cuando vence una dosis.
El código y los comentarios están en español (es-AR); la app es bilingüe, español e inglés, y cada
persona elige el idioma (ver "Idiomas").

## Comandos

```bash
npm install
npm run init-db     # crea la base + tablas + migraciones (MySQL tiene que estar corriendo)
npm run seed        # datos de ejemplo para el usuario demo (demo@local.test)
npm start           # http://localhost:3000   (npm run dev = node --watch)
npm test            # node:test; no usa base de datos
```

Un archivo de tests, o un test por nombre:

```bash
node --test tests/fechas.test.js
node --test --test-name-pattern="no se confunde" tests/
```

No hay linter ni paso de build. La config va en `.env` (plantilla `.env.example`), que
`config/index.js` carga siempre desde la raíz del proyecto. Con `ALLOW_DEV_LOGIN=true` aparece
"Entrar como demo" (`POST /auth/dev`) sin credenciales de Google. Para Google OAuth, la URI de
redirección autorizada es `http://localhost:3000/auth/google/callback`.

La base puede ser MySQL 8 o MariaDB (XAMPP): no usar sintaxis exclusiva de uno de los dos
(por ejemplo `ADD COLUMN IF NOT EXISTS` no existe en MySQL 8).

Para probar de punta a punta contra otra base o puerto sin tocar el `.env`:
`node --env-file=otro.env server.js` (dotenv no pisa variables ya definidas, así que las de
`otro.env` ganan). Vale igual para `db/init.js` y `db/seed.js`.

Producción: https://mifauna.miiaia.com, en el VPS de MIIA (pm2 `mifauna`, 127.0.0.1:3100, detrás
de nginx :80 y Cloudflare Flexible). Se actualiza con `bash deploy/subir.sh`, que **nunca** sube
`.env` ni `deploy/.env.produccion` (tienen claves); el `.env` del server se cambia aparte. Todo
está en `deploy/DESPLIEGUE.md`. Las sesiones se guardan en MySQL (`lib/sesiones.js`, tabla `sesiones`): un deploy
no desloguea a nadie. `deploy/bajar-copias.sh` baja a la PC (`backups/servidor/`) los backups que el server
hace cada 6 h; `deploy/` y `backups/` no van a GitHub.

## Arquitectura

### Orden del pipeline en `server.js` (no reordenar)
Primero va `lib/seguridad.js` (funciones puras testeadas en `tests/seguridad.test.js`):
- `forzarHttps`: en producción Cloudflare (SSL Flexible) llega a nginx por http y el protocolo real
  del visitante viene en `CF-Visitor`. Con http redirige (308) a `BASE_URL`; con https pone
  `X-Forwarded-Proto: https` para que la cookie de sesión (`secure: 'auto'`) salga **Secure**, y
  manda HSTS. En local no hay `CF-Visitor` y no cambia nada (la cookie sale sin Secure por http).
- `cabeceras`: `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` (nadie mete la app en un
  iframe), `nosniff`, `Referrer-Policy` y `Permissions-Policy`. La CSP no restringe scripts
  (hay scripts inline del tema y Cloudflare inyecta el suyo); endurecerla obliga a usar hashes.
- `mismoOrigen`: POST/PUT/DELETE con un `Origin` de otro host dan **403**. SameSite=Lax no alcanza
  porque los otros subdominios de miiaia.com (MIIA) cuentan como el mismo "sitio".

Los estáticos (`public/`) y `/api/salud` se montan **antes** de `express-session`/passport.
Las páginas HTML pasan antes por `lib/paginas.js`, que les agrega `?v=<hash de los JS y CSS>` a los
`/js/*` y `/css/*` propios y las sirve con `no-cache`: en producción Cloudflare hace que el navegador
guarde JS y CSS 4 horas, y sin la versión los usuarios seguían con el JS viejo después de un deploy.
Una página HTML nueva va en `PAGINAS` de ese archivo. Los links compartidos (`/c/<token>` y
`/api/compartido/...`, de `routes/compartir.js`) también se montan antes de la sesión: los abre gente
sin cuenta, y después de la sesión los `requireAuth` de los routers de `/api` les responderían 401.
`deserializeUser` consulta MySQL en cada pedido que trae cookie de sesión: si se montan después,
con la base caída deja de cargar hasta el login y el CSS. `/api/salud` informa el estado de la base
y qué métodos de ingreso hay.

Todo error termina en `middleware/errores.js`: los códigos de conexión de MySQL dan **503** con el
texto de `explicarError` (`db/errores.js`). mysql2 suele dejar `e.message` vacío (AggregateError),
así que se decide siempre por `e.code`. Errores con `e.status < 500` (validación 400, 404) salen con
su mensaje; el resto es un 500 genérico con el stack sólo en consola.

Cada router de `/api` hace `router.use(requireAuth)`, que responde **401 JSON** (nunca redirige;
el redirect al login lo hace el front). Por eso cualquier ruta pública de `/api` se monta antes de
la sesión, como `salud`.

### Propiedad de los datos y familia
Cada mascota tiene un dueño (`mascotas.usuario_id`) y puede tener **cuidadores** (`cuidadores`, por correo,
`routes/cuidadores.js`). Quién ve qué lo decide la vista **`acceso_mascotas`** (`usuario_id`, `mascota_id`,
`es_dueno`), definida al final de `db/schema.sql` (`CREATE OR REPLACE VIEW`, corre en cada arranque). Toda
consulta de "mis mascotas" filtra con `m.id IN (SELECT mascota_id FROM acceso_mascotas WHERE usuario_id = ?)`,
**nunca** con `m.usuario_id = ?`. `mascotaDe` / `registroDe` (`lib/db.js`) hacen el join con la vista y traen
`es_dueno`: un registro ajeno da **404**. Lo que sólo puede el dueño (dar de baja, reactivar, deceso, links
compartidos, sumar o quitar cuidadores) pasa por `soloDueno`, que da **403** a un cuidador. Los avisos
(correo y push) le llegan a cada persona por las mascotas que ve, ver "Avisos por mail". Caso de uso real:
un refugio carga los animales en su cuenta y suma a cada hogar de tránsito como cuidador del suyo; un hogar
**nunca** puede enterarse de los animales de otro.

### Cuentas, roles y administración
Multiusuario con Google: cada cuenta es una fila de `usuarios` y sólo ve lo suyo. El rol que vale
es `rolEfectivo` (`lib/cuentas.js`): los correos de `ADMIN_EMAILS` son **siempre** admin, más los que
tienen `usuarios.rol = 'admin'`. `estado = 'suspendido'` es la baja lógica de una cuenta:
`deserializeUser` descarta la sesión en el siguiente pedido y el ingreso con Google la rechaza.
Las reglas puras (`decidirIngreso`, `validarCambio`: no tocar admins fijos, no quitarse el rol ni
suspenderse uno mismo, dejar siempre un admin activo) están testeadas en `tests/cuentas.test.js`.
Con `REGISTRO_ABIERTO=false` sólo entran las cuentas que un admin agregó antes; esas filas nacen
sin `google_id` y se vinculan por correo en el primer ingreso.

`usuarios.sin_cargo = 1` ("Marcar como refugio" en el panel) anota a qué refugios se les prometió no
cobrarles **nunca**. Hoy la app es gratis para todos y nada más lo lee. Si alguna vez se cobra, no paga
ni esa cuenta ni la de sus hogares de tránsito (los `cuidadores` activos de sus mascotas), que entran cada uno
con su propia cuenta y no llevan la marca; y hay que cambiar los "gratis" del login, la ayuda y los links.

El ingreso con Google pide `prompt=select_account`, para que en una PC compartida cada uno elija
su cuenta, y usa `state: true` (un valor al azar en la sesión que Google devuelve: frena el login
CSRF; un `state` que no coincide vuelve al login con `?error=auth`). El callback es un callback propio: los rechazos vuelven al login como
`/?error=suspendida|no-autorizada|auth`. La URI de retorno (`GOOGLE_CALLBACK_URL`) tiene que
estar registrada en el cliente de Google; si no, Google responde `redirect_uri_mismatch`.

`/api/admin/*` (`routes/admin.js`) pasa por `requireAdmin`, que responde **403** si no sos admin.
Recursos del servidor en `services/servidor.js` (la CPU se mide cada 3 s con un `setInterval`
con `unref`). "En línea" (`lib/actividad.js`) es memoria del proceso: actividad de los últimos
5 minutos, más un latido del front cada 2 minutos con la pestaña visible. El admin ve cuántas
mascotas tiene cada cuenta, **nunca** sus datos.

### Validación y SQL dinámico
`lib/modelos.js` (`SPEC`) declara las columnas aceptadas de cada entidad. `lib/campos.js`
(`procesarCampos`) valida, convierte (`''` → NULL, `"12,5"` → 12.5) y devuelve **sólo** columnas
del SPEC (`parcial: true` en los PUT). `insertar`/`actualizar` arman el SQL con esas claves, y los
nombres de tabla salen de listas fijas (`RECURSOS` en `routes/subrecursos.js`, `TABLAS_HIJAS` en
`lib/db.js`). Un campo editable nuevo = agregarlo al SPEC. Las rutas de sub-registros se registran
explícitas por tabla: no usar comodines como `/:recurso/:id`, que se "comen" rutas de otros
routers montados en `/api` (por ejemplo `/carnets/:id`).

### Esquema vs. migración (trampa al agregar columnas)
`db/schema.sql` (`CREATE TABLE IF NOT EXISTS`) corre en **cada arranque** (`ensureSchema`), pero no
agrega columnas a tablas que ya existen. Toda columna nueva va en `schema.sql` **y** en `COLUMNAS`
de `db/migraciones.js`, que consulta `INFORMATION_SCHEMA` y hace el `ALTER TABLE`. Las migraciones
de datos de ese archivo corren siempre, así que tienen que ser idempotentes.

### Invariantes del dominio
- **Nada se borra: baja lógica** (`activo = 0`). Una mascota está viva si
  `activo = 1 AND fecha_deceso IS NULL`; listados, dashboard, asistente y avisos filtran por eso.
  Única excepción: al reemplazar la foto se borra el archivo viejo del disco.
- **Una medicación es un plan**: cada fila de `medicaciones` guarda la última aplicación y la
  próxima dosis; cada aplicación real va a `dosis_aplicadas` (historial, carnet, gráfico por mes).
  "Cada cuánto" = `frecuencia_valor` + `frecuencia_unidad` (`horas|dias|semanas|meses|anios`).
  `prepararMedicacion` calcula `proxima_fecha` cuando viene vacía. `POST /api/medicaciones/:id/aplicar`
  registra la dosis y reprograma la próxima; una aplicación anterior a la última sólo suma
  historial. Cambiar `proxima_fecha` o `proxima_hora` vuelve `notificado` a 0 (si queda igual, no).
  Las vacunas son medicaciones con `tipo = 'vacuna'`. `dosis_aplicadas.usuario_id` es quién la registró
  (NULL en las viejas): todo INSERT nuevo lo lleva, por eso `insertarMedicacion` e `insertarRegistro` reciben
  `usuarioId`. Se muestra en la ficha (`registrada_por`) y no sale nunca por un link compartido.
- **Stock** (`medicaciones.stock`; NULL = no se lleva la cuenta): sólo cambia por `POST /api/medicaciones/:id/stock`
  (`entrega` suma, `recuento` reemplaza, `dejar`) o al registrar una dosis (`descontar: false` para no restarla), nunca
  por el PUT; entregas y recuentos quedan en `stock_movimientos`. Para cuánto alcanza lo calcula `alcanceStock`
  (`services/fechas.js`, la misma en el front): el `nivel` mira cuándo hace falta la próxima, no cuánto queda (una pipeta
  trimestral en 0 no urge). `stock_aviso_dias`: NULL = 7, 0 = no avisar.
- **Alergias** (`mascotas.alergias`, texto libre): vacío es "nadie las cargó", no "no tiene"; ningún texto puede
  decir que no tiene. `UI.notaAlergias` las muestra donde se da o se carga un remedio.
- **Cada N horas: el reloj cuenta desde la última aplicación.** `hora_aplicacion` y `proxima_hora`
  ('HH:MM' en la zona del dueño, también `dosis_aplicadas.hora`) sólo existen con `frecuencia_unidad =
  'horas'`: ahí la hora de la última aplicación es obligatoria y `prepararMedicacion` calcula
  **siempre** la próxima con `proximaDosis` (`services/fechas.js`), ignorando la que mande el
  cliente; con días o más las dos horas se guardan NULL. "Registrar dosis" pide fecha y hora (sin
  nada, usa la de ahora en la zona del dueño). En el front, "Última aplicación" nace **vacía** (no hoy):
  si no, el plazo contaba desde el día en que se cargaba el dato. Para hoy está el botón "Ahora".
- **Medicación de una enfermedad o intervención**: `medicaciones.enfermedad_id` o
  `intervencion_id` (como mucho uno: lo frena `prepararMedicacion`). Al asociarla desde la API,
  `validarVinculo` (`lib/db.js`) exige que sea de la misma mascota y esté activa (400 si no). Una
  enfermedad o intervención nueva acepta `medicaciones: [...]` en el mismo POST, y ahí el vínculo
  lo pone el servidor (`medicacionAnidada` descarta el que mande el cliente). Al dar de baja la
  enfermedad, su medicación sigue activa y deja de mostrarse asociada (el front sólo busca entre
  las activas). Toda medicación nueva pasa por `insertarMedicacion`, que anota la primera dosis.
- **Peso**: `mascotas.peso_kg` es espejo del último registro activo de `pesos`. Toda escritura de
  peso pasa por `sincronizarPeso`; editar el peso de la mascota agrega un punto al historial.
- **Fechas**: las columnas DATE llegan como texto `'YYYY-MM-DD'` (`dateStrings`) y DECIMAL como
  número (`decimalNumbers`). La aritmética de fechas va en `services/fechas.js` (pura, sobre texto/UTC);
  no usar `new Date('YYYY-MM-DD')`, que corre un día según la zona horaria.
- El **alta** (`POST /api/mascotas`) crea mascota + intervenciones + enfermedades (cada una con sus
  `medicaciones`) + el resto de la medicación en una sola transacción (`enTransaccion`) y valida
  todo antes con `procesarLista` (`lib/campos.js`), indicando qué ítem falló ("Medicación 2: ...",
  "Enfermedad 1, medicación 2: ...").

### Compartir la ficha por link y QR (`routes/compartir.js` + `lib/compartir.js`)
El dueño crea un link de sólo lectura de una mascota: alcance `carnet` (vacunas, sus dosis y el
carnet escaneado) o `ficha` (además medicación, enfermedades, intervenciones, peso y observaciones).
Tabla `compartidos`: el `token` (24 bytes al azar en base64url, 32 caracteres) es la única llave;
hay como mucho un link activo por alcance y dejar de compartirlo es `activo = 0` (corta también el
QR). Un link deja de andar si la cuenta del dueño está suspendida. Qué datos salen lo decide
`armarCompartido` (pura, testeada en `tests/compartir.test.js`): nunca usuario, ids internos,
nombres de archivo en el disco ni `notificado`. La foto y el carnet escaneado se sirven por
`/api/compartido/:token/...`, verificando que sean de esa mascota. Todo sale con
`noindex` y `no-referrer`; `/c/:token` pone el nombre de la mascota en el `<title>` y `og:title`
(es lo que muestra WhatsApp). El QR lo arma el servidor con `qrcode` (SVG) y el front lo puede
bajar como PNG. La página pública es `compartido.html` + `js/compartido.js` y termina invitando a
probar Mi Fauna. `lib/ficha.js` (`datosFicha`) carga la ficha para el dueño y para el link.

### Archivos: foto de la mascota y carnet de vacunación
`services/subidas.js` (multer) guarda en `uploads/` (`UPLOADS_DIR`) con nombre UUID y extensión
derivada del mimetype permitido; `verificarFirma` revisa los magic bytes. **Nunca** se sirven como
estáticos: pasan por `routes/archivos.js` con control de dueño. Al cliente sólo llega `foto_url`
(`/api/mascotas/:id/foto?v=...`, el `v` invalida la caché), nunca el nombre del archivo.

### Asistente (`services/intenciones.js` + `services/asistente.js`)
Por reglas, sin API externa. `detectar()` es pura y está testeada: recorre `INTENCIONES` **en
orden** y gana la primera que coincide; una clave de una palabra coincide por prefijo de palabra y
una con espacios, como frase. Detecta la mascota nombrada (nombre más largo primero) y la saca del
texto antes de buscar claves; si sólo se nombra una mascota, la intención es `ficha`. Cada handler
de `HANDLERS` devuelve `{ respuesta, grafico? }` con
`grafico = { tipo: 'bar'|'line', titulo, labels, datos, unidad, horizontal, negativosCriticos, color }`,
que el front dibuja a la derecha del chat (`negativosCriticos`: días < 0 = vencido, en rojo). Al agregar o reordenar intenciones, cubrir el caso en `tests/asistente.test.js`.
Cada intención tiene claves en español **y** en inglés (se entiende cualquiera de los dos, elija el
idioma que elija); una clave en inglés no puede ser el comienzo de una palabra común en español
(por eso no están "due", "card", "fat" ni "all"). `responder(usuarioId, pregunta, idioma)` contesta en
el idioma del pedido con `ctx.t` / `ctx.p`; `{de}` en un texto es " de Rocky" o nada.

### Idiomas (español e inglés)
Estilo gettext: **el texto en español es la clave** y `services/idiomas.js` tiene el diccionario `EN`
(español -> inglés), `traducir(idioma, texto, {valores})`, las fechas en texto (`fechaCorta`,
`fechaLarga`, sin `new Date`) y los nombres de meses. Es UMD: el servidor lo sirve como
`/js/idiomas.js` (`window.Idiomas`), cargado en el `<head>` de cada página antes de Tailwind.
- **Front**: el idioma es `localStorage.idioma` o, si nunca se eligió, `elegirIdioma(navigator.languages)`:
  español si el navegador tiene español en cualquier lugar de la lista (muchas PC argentinas tienen
  inglés primero), inglés si tiene inglés y no español, y si no, español. Se pone en `<html lang>` y en
  la cookie `idioma`. Lo detectado **nunca** se guarda en la cuenta: sólo lo que se elige con el botón.
  Todo ícono lleva `translate="no"` (lo pone `UI.icono`): si no, el traductor de Chrome "traduce" el
  nombre del ícono ("search" -> "BUSCAR") y se ve la palabra gigante en lugar del dibujo. Si la
  persona eligió el idioma, `<html>` lleva `translate="no"` (Chrome con "traducir siempre" volvía a
  pasar a español la versión en inglés); el selector y su menú van siempre sin traducir. En el JS,
  `t('Texto con {nombre}', { nombre })` y `UI.plural(n, '{n} dosis', '{n} dosis')`. En el HTML fijo,
  `data-t` traduce el contenido del elemento (con los espacios normalizados: la clave es el HTML
  interno en una línea), `data-t-attr="aria-label,placeholder"` los atributos y
  `<title data-t-titulo>` el título. El selector (`[data-idioma]`, `UI.botonIdioma`) llama a
  `Idiomas.cambiar`, que guarda el idioma, lo manda a `PUT /api/idioma` y recarga.
- **Servidor**: `lib/idioma.js` pone `req.idioma` (cabecera `X-Idioma` que manda `api()`, después la
  cookie, `usuarios.idioma` y `Accept-Language`) y `req.t`. `errorValidacion('{campo}: mínimo {n}.',
  { campo, n })` guarda la plantilla: `e.message` queda en español y `middleware/errores.js` responde con
  `textoError(req.idioma, e)`, que traduce también los valores de texto (el nombre del campo) y el
  rótulo de la lista ("Enfermedad 1, medicación 2"). Un mensaje con valores **nunca** se arma con
  `${}` adentro de `errorValidacion`: no tendría traducción.
- **Correos y notificaciones** salen en `usuarios.idioma` de quien los recibe (NULL = español); la
  invitación de Familia, en el de la cuenta invitada si ya existe, o en el de quien la suma.
  `comun.js` (`sincronizarIdioma`) mantiene la columna al día con lo que se eligió en el dispositivo.
- `ayuda.html` y `privacidad.html` traen el texto entero en los dos idiomas (`data-version`):
  `tema.css` muestra el de `<html lang>` y `documento.js` saca el otro (así los `id` no se repiten).
  Un cambio en una de esas páginas va en las dos versiones.
- `tests/idiomas.test.js` falla si un texto que el código manda a traducir (`t`, `plural`, `req.t`,
  `traducir`, `errorValidacion`, `noEncontrado`, `soloDueno`, `data-t`...) no está en `EN`, o si una
  traducción cambia los `{valores}`. Un texto nuevo = agregarlo a `EN`. Los que llegan armados desde
  otro lado (las etiquetas de `lib/modelos.js`, los motivos de `explicarError` y de `validarCambio`)
  no los ve el test: también van en `EN`.
- Lo que escribe la persona (nombres, dosis, notas) no se traduce. El tipo de animal se guarda como se
  eligió; al mostrarlo pasa por `t()`, así "Perro" se ve "Dog" en inglés.

### Notificaciones push y app instalable
`public/manifest.webmanifest` + `public/sw.js` (sin caché: sólo instalación y push). `services/push.js`
(`web-push`, claves `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, `npm run vapid`) manda un aviso junto con cada
correo de `notificaciones.js`, a la misma persona y con las mismas dosis; una suscripción vencida (404/410) se borra.
Rutas en `routes/push.js`; en el front, `comun.js` ("Instalar la app", "Avisos en este dispositivo"). El
navegador integrado de Claude no registra service workers: probar en Chrome.

### Avisos por mail
Cada usuario elige sus avisos (`usuarios.aviso_activo`, `aviso_email` (NULL = el de la cuenta),
`aviso_hora` 'HH:MM', `aviso_dias` ∈ `DIAS_PERMITIDOS`); NULL toma `NOTIF_HORA` /
`NOTIF_DIAS_ANTICIPACION`. Se editan con `GET/PUT /api/avisos` (`routes/avisos.js`) y
`POST /api/avisos/prueba` manda un correo de muestra (límite: uno por minuto por usuario, no marca nada).
La regla de "a quién le toca" es pura y está testeada: `services/avisos.js` (`debeAvisar`) en `tests/avisos.test.js`.

**Zona horaria** (`usuarios.zona`, nombre IANA; NULL = `TZ_CRON`): `lib/zona.js` (`zonaDe`, `ahoraDe`)
da la fecha y hora de cada cuenta. En el servidor **nunca** usar `CURDATE()`, `hoyISO()` sin zona ni la
hora del proceso para saber qué día es: `ahoraDe(req.user).fecha`. Las horas de una mascota son siempre
las de su **dueño**: `aplicar` toma "ahora" de ahí, las medicaciones y la ficha viajan con `zona`, y a un
cuidador que está en otra zona se le avisa qué hora anotar (`UI.notaZonaDueno`). El front guarda la del
dispositivo sólo si la cuenta no tiene (`PUT /api/avisos/zona`) y después se elige en "Configurar
avisos"; `Fechas.usarZona` fija la de la página. Cambiar de zona borra `aviso_ultimo` para no saltear
un día. Con el cambio de horario de verano, una dosis cada N horas se corre una hora ese día (la cuenta
es de reloj).

**Cada persona tiene su aviso**: con sus preferencias y las dosis de las mascotas que ve (propias y que
cuida). La marca de "ya avisada" también es de cada una: `medicaciones.notificado` es la del **dueño** y
`avisos_cuidador` la de cada cuidador, que guarda *qué* dosis se avisó (`claveDosis`), así que no hay que
reiniciarla al reprogramar. Lo decide `faltaAvisar` (`services/avisos.js`, pura). Nunca armar un aviso con las
dosis de una persona y mandárselo a otra: así un hogar de tránsito veía animales ajenos.

El resumen diario lleva también la medicación que se termina (`stockPorAvisar`): una vez al quedar poca y otra al no
alcanzar para la próxima dosis, con la marca de cada persona en `avisos_stock`, que baja sola cuando se repone.

`services/notificaciones.js` corre un cron **cada minuto**: a quien ya pasó su hora y no tiene
`aviso_ultimo` de hoy le manda **un** correo con las dosis activas sin avisarle y
`proxima_fecha` dentro de su anticipación, y las marca junto con `aviso_ultimo`. Si el SMTP
falla no marca nada y reintenta a los 15 min. `services/mailer.js` sólo envía si hay `MAIL_HOST`
**y** `MAIL_USER`; sin eso no se manda **ni se marca** nada (antes se marcaban dosis simuladas y se
perdían los avisos). `POST /api/notificaciones/probar` corre el proceso en el momento para el
usuario logueado. Una sola instancia de pm2: con varias, cada una mandaría los avisos.

La medicación **cada N horas** no entra en ese resumen diario: el mismo cron le manda a cada uno un
correo ("Es hora de la dosis") cuando llega `proxima_fecha` + `proxima_hora`, sin mirar `aviso_hora`
ni `aviso_dias` (sí `aviso_activo` y `aviso_email`), y la marca. Una dosis de hace
más de un día ya no se avisa. La regla es pura y está testeada: `tocaDosisPorHora`
(`services/avisos.js`).

### Frontend (`public/`)
HTML + JS sin build. `public/` se sirve **tal cual y sin sesión**: todo lo que se ponga ahí es
público (por eso el diseño de Stitch vive en `docs/stitch/`: `code.html`, `screen.png` y
`DESIGN.md`, el sistema de diseño "Clinical Precision").

- **Estilos**: Tailwind 3.4.17 servido por la app (`js/tailwind-3.4.17.js`, copia exacta del CDN
  oficial: `cdn.tailwindcss.com` no manda CORS y no admite `integrity`, así que no se carga de un
  servidor ajeno) + `js/tw-config.js`,
  que apunta los tokens de Stitch a variables CSS de `css/tema.css` (canales RGB, para que
  `bg-primary/10` funcione). El **modo oscuro** es `html.dark` cambiando esas variables: no se usan
  clases `dark:`. Un script inline en el `<head>` de cada página aplica el tema antes de pintar
  (`localStorage.tema`, o el del sistema). Íconos: Material Symbols (Google Fonts).
- **Páginas**: `index.html` (login; usa `/api/salud`), `app.html` + `js/app.js` (vistas por hash:
  `#dashboard`, `#mascotas` con el alta guiada, `#medicacion`, `#asistente` y `#admin`, que sólo se
  ve en el menú si `user.rol === 'admin'` y se refresca cada 5 s mientras está abierta) e `historial.html` +
  `js/historial.js` (ficha de una mascota, `?id=N`; la pestaña va en el hash, p. ej. `#carnet`; el botón
  "Compartir" abre el link y el QR) y `compartido.html` + `js/compartido.js` (lo que ve quien abre un
  link compartido, sin cuenta ni carcasa). La
  ficha es el diseño de Stitch conectado a `GET /api/mascotas/:id`: se repinta entera y escucha los
  clics por delegación sobre `#contenido`.
- `js/comun.js` (`window.UI`): `api()`, la carcasa (barra lateral, barra superior, buscador),
  modales, `formularioModal` (con `extra` para HTML propio debajo de los campos), menús, avisos,
  `registrarDosis` y `editorMedicaciones` (lista de varias medicaciones con la próxima dosis en
  vivo; la usan el alta guiada y el alta de una enfermedad o intervención en la ficha). `iniciarPagina()` muestra el estado
  "sin base" si `/api/salud` responde `db: false`.
- `js/graficos.js` (`Graficos.dibujar(contenedor, spec)`) recibe la misma forma de `grafico` que
  devuelve el asistente, agrega la tabla de datos y redibuja al cambiar el tema.
- `services/fechas.js` es UMD y el servidor lo sirve también como `/js/fechas.js`
  (`window.Fechas`): el front calcula la próxima dosis con la misma regla que el servidor. No
  duplicar esa lógica en el front.
- Chart.js va fijo en cdnjs **4.4.1** (la 4.4.4 no existe en cdnjs y da 404), con `integrity`
  (el sha512 oficial de cdnjs) y `crossorigin="anonymous"`: si se cambia la versión, cambiar
  también el hash en `app.html` e `historial.html`, o el navegador no lo ejecuta.
- Con la barra lateral de 256 px, a 1024 px el contenido mide unos 730 px: los diseños de dos
  columnas arrancan en `xl` (1280 px) y las columnas secundarias de tablas anchas van
  `hidden xl:table-cell`.
- **Celular** (`css/tema.css`): debajo de 640 px las tablas con `.tabla-movil` se apilan como
  tarjetas y cada `<td>` muestra su `data-etiqueta` como rótulo (sin el atributo no hay rótulo; la
  celda de botones lleva `.acciones`). Ahí las celdas `hidden sm:table-cell` **sí** se ven, porque
  `.tabla-movil td` gana en especificidad. Toda tabla nueva sigue ese patrón. Los campos van a
  16 px en celular (con menos, iOS hace zoom al enfocarlos y desarma la vista) y con
  `pointer: coarse` los botones, pestañas y sugerencias miden al menos 40 px. Los gráficos van en
  `.grafico-marco`, que nunca deja al lienzo más ancho que su tarjeta.
- **Red local**: el servidor escucha en todas las interfaces. `lib/red.js` lista las IPv4 (consola
  al arrancar y `GET /api/red`, con sesión, que devuelve un QR en SVG para el botón "Abrir en el
  celular"). Google OAuth sólo vuelve a `BASE_URL`. `/api/salud` informa `mismoEquipo`
  (`esEstaPC` en `lib/red.js`: loopback o una IP propia): si el login se abre con otro origen
  **desde la misma PC** (p. ej. `http://192.168.x.x:3000`), el botón de Google apunta a
  `BASE_URL/auth/google`; desde otro dispositivo no se ofrece. Sin `ALLOW_DEV_LOGIN` no hay forma
  de entrar desde otro dispositivo, así que "Abrir en el celular" se oculta. El login demo (`ALLOW_DEV_LOGIN`) queda abierto a cualquiera de la
  red local: es un riesgo conocido, avisado en la pantalla del QR y en el README.

El HTML de Stitch trae datos inventados que el sistema no registra (microchip, raza, tutor y
teléfono, lote de vacuna, veterinaria, protocolo anestésico): no se muestran.

Requisitos del usuario para la UI: **sin emojis en ningún lado** (pantallas, respuestas del
asistente, mails, consola), **modo oscuro** conmutable, todo en español **y en inglés**: cada texto
nuevo para la persona lleva su traducción en `services/idiomas.js`.

Gráficos: las marcas de datos van en azul (`#2a78d6` claro / `#3987e5` oscuro) y lo vencido en
`#d03b3b`. El verde de marca **no** sirve para datos: falla el validador de paletas (croma bajo, y
junto al rojo es indistinguible para daltónicos). Con una sola serie no va leyenda; preferir barras
a tortas.
