const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const port = Number(process.env.PORT || 3000);
const baseUrl = process.env.BASE_URL || `http://localhost:${port}`;

const config = {
  port,
  baseUrl,
  allowDevLogin: process.env.ALLOW_DEV_LOGIN === 'true',
  session: {
    secret: process.env.SESSION_SECRET || 'secreto-de-desarrollo-cambiame',
  },
  db: {
    // 127.0.0.1 en vez de "localhost": evita que Node pruebe IPv6 (::1) primero.
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'gestion_veterinaria',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    callbackUrl: process.env.GOOGLE_CALLBACK_URL || `${baseUrl}/auth/google/callback`,
  },
  mail: {
    host: process.env.MAIL_HOST || '',
    port: Number(process.env.MAIL_PORT || 587),
    secure: process.env.MAIL_SECURE === 'true',
    user: process.env.MAIL_USER || '',
    pass: process.env.MAIL_PASS || '',
    from: process.env.MAIL_FROM || 'Gestión Veterinaria <no-responder@local>',
  },
  notificaciones: {
    diasAnticipacion: Number(process.env.NOTIF_DIAS_ANTICIPACION || 1),
    horaEnvio: process.env.NOTIF_HORA || '08:00',
    tz: process.env.TZ_CRON || 'America/Argentina/Buenos_Aires',
  },
  cuentas: {
    // Correos que siempre son admin (no se les puede quitar el rol desde el panel).
    admins: String(process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    // false: sólo entran con Google las cuentas que un admin agregó antes.
    registroAbierto: process.env.REGISTRO_ABIERTO !== 'false',
  },
  uploads: {
    // Fotos y carnets. Nunca se sirven como estáticos: pasan por /api con control de dueño.
    dir: process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'),
    maxMb: Number(process.env.MAX_UPLOAD_MB || 5),
  },
};

// El mail se considera configurado si hay servidor SMTP y usuario.
config.mail.configurado = Boolean(config.mail.host && config.mail.user);

module.exports = config;
