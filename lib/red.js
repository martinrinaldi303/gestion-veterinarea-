const os = require('os');

// Direcciones IPv4 de esta PC en la red local (para abrir la app desde el celular).
// Incluye adaptadores virtuales (VirtualBox, WSL...): Node no sabe cuál es el "real",
// así que se devuelven todas con el nombre de la interfaz, en el orden del sistema.
function direccionesRed(puerto) {
  const dirs = [];
  for (const [nombre, lista] of Object.entries(os.networkInterfaces())) {
    for (const a of lista || []) {
      const ipv4 = a.family === 'IPv4' || a.family === 4;
      if (ipv4 && !a.internal) dirs.push({ nombre, url: `http://${a.address}:${puerto}` });
    }
  }
  return dirs;
}

// ¿El pedido viene de esta misma PC? Loopback, o una IP propia (por ejemplo, abrir la app con
// http://192.168.x.x:3000 desde la PC). El login lo usa para ofrecer Google aunque no sea localhost.
function esEstaPC(direccion) {
  if (!direccion) return false;
  const ip = String(direccion).replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1') return true;
  return Object.values(os.networkInterfaces()).some((lista) => (lista || []).some((a) => a.address === ip));
}

module.exports = { direccionesRed, esEstaPC };
