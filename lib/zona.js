// Zona horaria de cada cuenta (usuarios.zona, un nombre IANA como 'Europe/Madrid'). La detecta el
// front la primera vez (services/fechas.js en el navegador) y se cambia en "Configurar avisos".
// NULL o una zona que este Node no conoce = TZ_CRON, así una fila rara nunca frena los avisos.
//
// Las horas de una mascota (hora_aplicacion, proxima_hora) son hora de reloj en la zona de su DUEÑO,
// también cuando la dosis la registra un cuidador que está en otro país.
const config = require('../config');
const { ahoraEn, zonaValida } = require('../services/fechas');

const zonaDe = (usuario) => (usuario && zonaValida(usuario.zona) ? usuario.zona : config.notificaciones.tz);

// Fecha y hora de reloj de un usuario: { fecha: 'YYYY-MM-DD', hora: 'HH:MM' }.
const ahoraDe = (usuario, momento = new Date()) => ahoraEn(zonaDe(usuario), momento);

module.exports = { zonaDe, ahoraDe };
