# Cambios

## 1.3.0 (7/12/2026)

### Novedades

- **Familia**: el dueño de una mascota suma a otras personas por correo (botón "Familia" en la
  ficha). Ven la ficha, cargan datos y registran dosis; sólo el dueño la da de baja, registra el
  deceso, la comparte por link y suma o quita gente. Un cuidador se puede salir solo. A quien se
  suma le llega un correo de invitación.
- **App instalable y notificaciones push**: Mi Fauna se instala en el celular o la PC ("Instalar
  la app" en el menú) y manda notificaciones junto con los correos de aviso, al dueño y a su
  familia ("Avisos en este dispositivo" en Recordatorios).
- **Primer uso**: quien no tiene mascotas ve una bienvenida en 3 pasos, y a los 2 días le llega
  un único correo recordándole cargarla.
- **Manual de uso** (`/ayuda.html`) y página de **privacidad** (`/privacidad.html`), enlazados
  desde el login y el menú.
- **Las sesiones se guardan en MySQL**: un deploy o un reinicio ya no desloguea a nadie.

### Base de datos

Tablas nuevas `sesiones`, `cuidadores` y `push_suscripciones`, la vista `acceso_mascotas` y la
columna `usuarios.recordatorio_alta`. Se crean solas al arrancar, sin tocar datos existentes
(probado sobre una copia del esquema de producción con datos).

### Para el deploy

- Dependencia nueva: `web-push` (la instala `npm ci`).
- `.env` del servidor: agregar `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (ya están en
  `deploy/.env.produccion`). Sin ellas todo anda menos las notificaciones push.
- Este deploy todavía desloguea a todos (las sesiones viejas estaban en memoria); los siguientes ya no.

## 1.2.1 (15/11/2026)

### Seguridad

- **Siempre por https.** Quien entra por `http://` pasa a `https://`, la cookie de sesión sale
  marcada como Secure (nunca viaja sin cifrar) y el navegador recuerda ir por https (HSTS).
- **Nadie puede meter la app dentro de otra página** (iframe) para hacerte tocar botones sin
  querer, y van las cabeceras `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- **Ingreso con Google con `state`**: nadie puede hacerte entrar a su cuenta con un link armado.
- **Pedidos de otros sitios rechazados**: crear, editar o borrar sólo se acepta desde la misma app
  (antes, otro subdominio de miiaia.com contaba como "el mismo sitio").
- **Scripts externos verificados**: Tailwind se sirve desde la app (copia exacta de la 3.4.17) y
  Chart.js lleva su hash de integridad: si alguien los cambiara, el navegador no los ejecuta.
- El título de un link compartido ya no se desarma con nombres que tienen `$`.

### Para el deploy

- Sin dependencias nuevas, sin cambios en la base y sin variables de entorno nuevas.
- Al subirlo se cierran las sesiones (como en cada deploy).

## 1.2.0 (15/11/2026)

### Novedades

- **Compartir por link y QR** el carnet de vacunación o la ficha completa de una mascota, desde el
  botón "Compartir" de la ficha (o "Compartir carnet").
  - Se abre sin cuenta y es de sólo lectura. Siempre muestra lo último cargado.
  - Se manda por WhatsApp o se copia el link, y el QR se descarga en PNG para imprimir.
  - "Dejar de compartir" corta el link y el QR al instante. El dueño ve cuántas veces lo abrieron.
  - La página compartida invita a probar Mi Fauna.
- **Pantalla de entrada para celular**: dice qué es la app y muestra el botón de Google sin
  scrollear. La marca visible pasa a ser Mi Fauna, y el link compartido muestra vista previa con
  imagen.

### Base de datos

Tabla nueva `compartidos`. Se crea sola al arrancar (`db/schema.sql`), sin tocar datos existentes.

### Para el deploy

- Sin dependencias nuevas (`qrcode` ya estaba).
- Si el `.env` del servidor tiene `MAIL_FROM` con "Gestión Veterinaria", cambiarlo a "Mi Fauna".
- Los links usan `BASE_URL`: en el servidor tiene que ser `https://mifauna.miiaia.com`.

## 1.1.0 (15/11/2026)

### Novedades

- **Varias medicaciones por enfermedad o intervención.** En la ficha, cada enfermedad e
  intervención muestra su medicación (registrar dosis, editar, eliminar) y tiene "Agregar
  medicación". "Agregar diagnóstico" y "Agregar intervención" cargan varias de una vez.
- **Alta guiada en 5 pasos**, con uno nuevo de Enfermedades. Cada intervención y cada enfermedad
  puede llevar su medicación.
- El formulario de medicación tiene "Asociada a". "Medicación y vacunas" y el asistente dicen para
  qué enfermedad es cada una.
- **Frecuencia cada N horas** (por ejemplo, cada 5 horas).
- **La próxima dosis se cuenta siempre desde la última aplicación** (fecha y, si es cada N horas,
  hora), nunca desde el día en que se carga el dato. "Última aplicación" arranca vacía, con un
  botón "Ahora".
- **Aviso por correo a la hora de cada dosis** para la medicación cada N horas. No entra en el
  resumen diario.
- "Registrar dosis" pide la hora en las de cada N horas. Estados "Hoy 07:10" y "Atrasada 3 h".
- Editar una medicación sin cambiar la próxima dosis ya no vuelve a mandar su aviso.
- `npm test` funciona con Node 22.

### Base de datos

Se migra sola al arrancar (`db/migraciones.js`). Columnas nuevas, todas aceptan NULL:

- `medicaciones`: `enfermedad_id`, `intervencion_id`, `hora_aplicacion`, `proxima_hora`
- `dosis_aplicadas`: `hora`

No cambia ningún dato existente. La 1.0.0 funciona igual con la base ya migrada: para volver
atrás alcanza con subir la versión anterior, sin tocar la base. Mientras tanto, la 1.0.0 no
reprograma las medicaciones cada N horas: al registrarles una dosis quedan sin próxima fecha
hasta volver a la 1.1.0 y editarlas.

### Para el deploy

- Sin dependencias nuevas.
- Reinicia el proceso: desloguea a todos.
- Los avisos a la hora de cada dosis necesitan `MAIL_HOST` y `MAIL_USER` en el `.env` del
  servidor, igual que los diarios.
