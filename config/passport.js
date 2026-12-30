const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const pool = require('../db/pool');
const config = require('./index');
const { normalizarEmail, rolEfectivo, decidirIngreso } = require('../lib/cuentas');

passport.serializeUser((user, done) => done(null, user.id));

// En cada pedido con sesión: si la base está caída, el error va al manejador central (503).
// Si el usuario no existe o está suspendido, la sesión se descarta (queda deslogueado al instante).
passport.deserializeUser(async (id, done) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, email, nombre, foto_url, rol, estado, idioma, zona FROM usuarios WHERE id = ?',
      [id]
    );
    const u = rows[0];
    if (!u || u.estado === 'suspendido') return done(null, false);
    return done(null, {
      id: u.id,
      email: u.email,
      nombre: u.nombre,
      foto_url: u.foto_url,
      rol: rolEfectivo(u, config.cuentas.admins),
      idioma: u.idioma,
      zona: u.zona, // NULL: el front la detecta y la guarda (PUT /api/avisos/zona)
    });
  } catch (e) {
    return done(e);
  }
});

// Sólo se registra la estrategia de Google si hay credenciales configuradas.
if (config.google.clientId && config.google.clientSecret) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: config.google.clientId,
        clientSecret: config.google.clientSecret,
        callbackURL: config.google.callbackUrl,
        // Un valor al azar guardado en la sesión viaja a Google y tiene que volver igual: así nadie
        // puede hacerte entrar a SU cuenta con un link de vuelta armado (login CSRF).
        state: true,
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const correo = profile.emails && profile.emails[0];
          const email = normalizarEmail(correo && correo.value);
          if (!email || (correo && correo.verified === false)) {
            return done(null, false, { message: 'auth' });
          }

          // Se busca por ID de Google o por correo (una cuenta que agregó un admin todavía no tiene ID).
          const [filas] = await pool.query(
            `SELECT id, email, estado FROM usuarios WHERE google_id = ? OR email = ?
             ORDER BY google_id = ? DESC LIMIT 1`,
            [profile.id, email, profile.id]
          );
          const existente = filas[0] || null;
          const decision = decidirIngreso(existente, email, config.cuentas);
          if (!decision.ok) return done(null, false, { message: decision.motivo });

          const nombre = profile.displayName || email;
          const foto = profile.photos && profile.photos[0] && profile.photos[0].value;
          if (existente) {
            await pool.query(
              'UPDATE usuarios SET google_id = ?, nombre = ?, foto_url = ?, ultimo_ingreso = NOW() WHERE id = ?',
              [profile.id, nombre, foto, existente.id]
            );
            return done(null, { id: existente.id });
          }
          const rol = config.cuentas.admins.includes(email) ? 'admin' : 'usuario';
          const [r] = await pool.query(
            `INSERT INTO usuarios (google_id, email, nombre, foto_url, rol, ultimo_ingreso)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [profile.id, email, nombre, foto, rol]
          );
          return done(null, { id: r.insertId });
        } catch (e) {
          return done(e);
        }
      }
    )
  );
}

module.exports = passport;
