const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { ahoraDe, zonaDe } = require('../lib/zona');
const { alcanceStock } = require('../services/fechas');

const router = express.Router();
router.use(requireAuth);

// Mascotas vivas y activas del usuario (alias m)
const VIVAS = 'm.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL';

// Los últimos 12 meses como 'YYYY-MM', del más viejo al actual (hoy: 'YYYY-MM-DD').
function ultimosMeses(hoy, n = 12) {
  const [anio, mes] = hoy.split('-').map(Number);
  const meses = [];
  for (let i = n - 1; i >= 0; i--) {
    meses.push(new Date(Date.UTC(anio, mes - 1 - i, 1)).toISOString().slice(0, 7));
  }
  return meses;
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const uid = req.user.id;
    const q = (sql, params) => pool.query(sql, params).then(([r]) => r);
    // Hoy y ahora en la zona de quien mira (nunca CURDATE(): es la fecha del servidor de la base).
    const ahora = ahoraDe(req.user);
    const hoy = ahora.fecha;
    const meses = ultimosMeses(hoy);

    const [kpis, porTipo, medicacionesPorTipo, dosis, pesos, enfermedades, agenda, conStock] =
      await Promise.all([
        q(
          `SELECT
             (SELECT COUNT(*) FROM mascotas m WHERE ${VIVAS}) AS mascotas,
             (SELECT COUNT(*) FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
               WHERE ${VIVAS} AND md.activo = 1
                 AND md.proxima_fecha BETWEEN ? AND DATE_ADD(?, INTERVAL 7 DAY)) AS proximas7,
             (SELECT COUNT(*) FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
               WHERE ${VIVAS} AND md.activo = 1 AND (md.proxima_fecha < ?
                 OR (md.proxima_fecha = ? AND md.proxima_hora IS NOT NULL AND md.proxima_hora <= ?))) AS atrasadas,
             (SELECT COUNT(*) FROM enfermedades e JOIN mascotas m ON m.id = e.mascota_id
               WHERE ${VIVAS} AND e.activo = 1 AND e.estado <> 'tratada') AS enfermedades`,
          [uid, uid, hoy, hoy, uid, hoy, hoy, ahora.hora, uid]
        ),
        q(
          `SELECT m.tipo_animal AS etiqueta, COUNT(*) AS valor FROM mascotas m
           WHERE ${VIVAS} GROUP BY m.tipo_animal ORDER BY valor DESC, etiqueta`,
          [uid]
        ),
        q(
          `SELECT md.tipo AS etiqueta, COUNT(*) AS valor
           FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
           WHERE ${VIVAS} AND md.activo = 1 GROUP BY md.tipo ORDER BY valor DESC`,
          [uid]
        ),
        q(
          `SELECT DATE_FORMAT(d.fecha, '%Y-%m') AS mes, COUNT(*) AS valor
           FROM dosis_aplicadas d
           JOIN medicaciones md ON md.id = d.medicacion_id
           JOIN mascotas m ON m.id = md.mascota_id
           WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND md.activo = 1 AND d.fecha >= ?
           GROUP BY mes`,
          [uid, `${meses[0]}-01`]
        ),
        q(
          `SELECT m.nombre AS etiqueta, m.peso_kg AS valor FROM mascotas m
           WHERE ${VIVAS} AND m.peso_kg IS NOT NULL ORDER BY valor DESC`,
          [uid]
        ),
        q(
          `SELECT e.estado AS etiqueta, COUNT(*) AS valor
           FROM enfermedades e JOIN mascotas m ON m.id = e.mascota_id
           WHERE ${VIVAS} AND e.activo = 1 GROUP BY e.estado`,
          [uid]
        ),
        q(
          `SELECT md.id, md.nombre, md.tipo, md.dosis, md.proxima_fecha, md.proxima_hora,
                  md.frecuencia_valor, md.frecuencia_unidad, md.stock, md.stock_unidad, md.stock_por_dosis,
                  m.id AS mascota_id, m.nombre AS mascota, m.alergias,
                  DATEDIFF(md.proxima_fecha, ?) AS dias, u.zona
           FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
           JOIN usuarios u ON u.id = m.usuario_id
           WHERE ${VIVAS} AND md.activo = 1 AND md.proxima_fecha IS NOT NULL
             AND md.proxima_fecha <= DATE_ADD(?, INTERVAL 30 DAY)
           ORDER BY md.proxima_fecha, md.proxima_hora, m.nombre LIMIT 50`,
          [hoy, uid, hoy]
        ),
        q(
          `SELECT md.id, md.nombre, md.tipo, md.dosis, md.proxima_fecha, md.proxima_hora, md.frecuencia_valor, md.frecuencia_unidad,
                  md.stock, md.stock_unidad, md.stock_por_dosis, md.stock_aviso_dias,
                  m.id AS mascota_id, m.nombre AS mascota, u.zona
           FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
           JOIN usuarios u ON u.id = m.usuario_id
           WHERE ${VIVAS} AND md.activo = 1 AND md.stock IS NOT NULL`,
          [uid]
        ),
      ]);

    // Lo que hay que pedir, de todas las mascotas juntas: primero lo que se necesita antes.
    const porPedir = conStock
      .map((md) => ({ ...md, zona: zonaDe(md), alcance: alcanceStock(md, ahoraDe(md)) }))
      .filter((md) => md.alcance.nivel > 0)
      .sort((a, b) => b.alcance.nivel - a.alcance.nivel || (a.alcance.dias ?? 0) - (b.alcance.dias ?? 0) || a.mascota.localeCompare(b.mascota));

    // Meses sin dosis = 0 (la serie siempre tiene 12 puntos)
    const porMes = new Map(dosis.map((r) => [r.mes, r.valor]));
    res.json({
      kpis: kpis[0],
      porTipo,
      medicacionesPorTipo,
      dosisPorMes: meses.map((mes) => ({ etiqueta: mes, valor: porMes.get(mes) || 0 })),
      pesos,
      enfermedadesPorEstado: enfermedades,
      porPedir,
      agenda: agenda.map((a) => ({ ...a, zona: zonaDe(a) })), // las horas son las del dueño
    });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
