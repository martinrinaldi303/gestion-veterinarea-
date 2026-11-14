const nodemailer = require('nodemailer');
const config = require('../config');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!config.mail.configurado) return null; // falta MAIL_HOST o MAIL_USER
  transporter = nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.secure, // true para 465, false para 587 (STARTTLS)
    auth: { user: config.mail.user, pass: config.mail.pass },
  });
  return transporter;
}

// Envía un mail. Si no hay SMTP configurado, lo simula por consola (no rompe).
async function enviar({ to, subject, html }) {
  const t = getTransporter();
  if (!t) {
    console.log(`[mail:simulado] Para: ${to} | Asunto: ${subject}`);
    return { simulado: true };
  }
  const info = await t.sendMail({ from: config.mail.from, to, subject, html });
  return { messageId: info.messageId };
}

module.exports = { enviar };
