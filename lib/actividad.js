// "Usuarios en línea": última actividad de cada usuario, en memoria (se pierde al reiniciar,
// igual que las sesiones). En línea = hizo algún pedido en los últimos VENTANA_MINUTOS.
// El front manda un latido cada 2 minutos mientras la pestaña está visible (js/comun.js).
const VENTANA_MINUTOS = 5;
const ultima = new Map(); // usuarioId -> timestamp

function registrar(req, res, next) {
  if (req.user) ultima.set(req.user.id, Date.now());
  next();
}

function olvidar(usuarioId) {
  ultima.delete(usuarioId);
}

function enLinea(ahora = Date.now()) {
  const ids = new Set();
  for (const [id, t] of ultima) {
    if (ahora - t <= VENTANA_MINUTOS * 60 * 1000) ids.add(id);
    else ultima.delete(id);
  }
  return ids;
}

module.exports = { registrar, olvidar, enLinea, VENTANA_MINUTOS };
