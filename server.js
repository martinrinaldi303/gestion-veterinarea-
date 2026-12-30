const path = require('path');
const express = require('express');
const session = require('express-session');

const config = require('./config');
const passport = require('./config/passport');
const { ensureSchema } = require('./db/init');
const { explicarError } = require('./db/errores');
const { iniciarCron } = require('./services/notificaciones');
const { direccionesRed } = require('./lib/red');

const app = express();
app.disable('x-powered-by');
// Idioma del pedido (lib/idioma.js): req.idioma y req.t, para los mensajes, correos y el asistente.
app.use(require('./lib/idioma').idioma);
// En producción corre detrás de un proxy inverso (nginx + Cloudflare): que respete
// X-Forwarded-* (protocolo e IP real). En local, sin proxy, no cambia nada.
app.set('trust proxy', 1);

// 0) Seguridad, antes que todo (lib/seguridad.js): http -> https detrás de Cloudflare (y cookie
//    Secure + HSTS), cabeceras contra iframes ajenos y sniffing, y POST/PUT/DELETE sólo desde
//    el mismo origen.
const seguridad = require('./lib/seguridad');
app.use(seguridad.forzarHttps(config.baseUrl));
app.use(seguridad.cabeceras);
app.use(seguridad.mismoOrigen);

// 1) Archivos estáticos ANTES de la sesión: el login, el CSS y el JS cargan
//    aunque MySQL esté caído (la sesión consulta la base en cada pedido).
//    Las páginas HTML pasan antes por lib/paginas.js, que versiona sus JS y CSS (?v=...).
app.use(require('./lib/paginas').servirPaginas());
app.use(express.static(path.join(__dirname, 'public')));
app.get('/app', (req, res) => res.redirect('/app.html'));
// La misma lógica de fechas del servidor, para que el front calcule la próxima dosis igual.
app.get('/js/fechas.js', (req, res) => res.sendFile(path.join(__dirname, 'services', 'fechas.js')));
// Los textos en cada idioma: los mismos para el servidor y para el navegador (window.Idiomas).
app.get('/js/idiomas.js', (req, res) => res.sendFile(path.join(__dirname, 'services', 'idiomas.js')));

// 2) Estado del sistema y links compartidos de una mascota (/c/:token y /api/compartido/...),
//    también sin sesión: quien abre un link compartido no tiene cuenta.
app.use('/api', require('./routes/salud'));
const compartir = require('./routes/compartir');
app.use(compartir.publico);

// 3) Sesión + passport (desde acá cada pedido puede tocar la base).
app.use(express.json({ limit: '1mb' }));
app.use(
  session({
    secret: config.session.secret,
    // En MySQL (lib/sesiones.js): un deploy o un reinicio ya no desloguea a nadie.
    store: new (require('./lib/sesiones').AlmacenMysql)(require('./db/pool')),
    resave: false,
    saveUninitialized: false,
    // secure 'auto': Secure cuando el pedido es https (en producción lo decide forzarHttps a
    // partir de CF-Visitor). En local, por http, sale sin Secure y el login sigue andando.
    cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 1000 * 60 * 60 * 24 * 7 },
  })
);
app.use(passport.initialize());
app.use(passport.session());
app.use(require('./lib/actividad').registrar); // "usuarios en línea" del panel de administración

// 4) Rutas
app.use('/auth', require('./routes/auth'));
app.use('/api', require('./routes/mascotas'));
app.use('/api', require('./routes/subrecursos'));
app.use('/api', require('./routes/archivos'));
app.use('/api', require('./routes/dashboard'));
app.use('/api', require('./routes/asistente'));
app.use('/api', require('./routes/notificaciones'));
app.use('/api', require('./routes/avisos')); // preferencias de avisos de cada usuario
app.use('/api', require('./routes/red'));
app.use('/api', require('./routes/cuidadores')); // familia: otras cuentas que cuidan una mascota
app.use('/api', require('./routes/push')); // notificaciones al celular (services/push.js)
app.use('/api', compartir.privado); // el dueño crea y corta sus links
app.use('/api', require('./routes/idioma')); // el idioma elegido, guardado en la cuenta
app.use('/api', require('./routes/admin')); // /api/admin/*: sólo administradores
app.use('/api', (req, res) => res.status(404).json({ error: req.t('Ruta no encontrada') }));

// 5) Errores (base caída -> 503 con explicación, nunca un volcado de stack)
app.use(require('./middleware/errores'));

(async () => {
  if (/^(cambia-esto|secreto-de-desarrollo)/.test(config.session.secret)) {
    console.warn('[seguridad] SESSION_SECRET tiene el valor de ejemplo: poné una clave larga y aleatoria en .env.');
  }
  try {
    await ensureSchema();
    console.log('Base de datos verificada.');
  } catch (e) {
    console.error(`\n[db] No se pudo preparar la base (${e.code || 'error'}):`);
    console.error(`     ${explicarError(e)}`);
    console.error('     La app arranca igual y muestra el aviso en pantalla.\n');
  }
  iniciarCron();
  // HOST=127.0.0.1 en producción: el puerto sólo escucha en loopback y lo expone nginx.
  // Sin HOST (local) escucha en todas las interfaces, para abrir la app desde el celular.
  const host = process.env.HOST || '0.0.0.0';
  app.listen(config.port, host, () => {
    console.log(`Servidor escuchando en el puerto ${config.port}: http://localhost:${config.port}`);
    const red = direccionesRed(config.port);
    if (red.length) {
      console.log('Desde el celular u otra PC conectada a la misma red:');
      red.forEach((d) => console.log(`  ${d.url}  (${d.nombre})`));
    }
  });
})();
