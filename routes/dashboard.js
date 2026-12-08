const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const config = require('../config');
const { ahoraEn } = require('../services/avisos');

const router = express.Router();
router.use(requireAuth);

// Mascotas vivas y activas del usuario (alias m)
const VIVAS = 'm.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL';

// Los últimos 12 meses como 'YYYY-MM', del más viejo al actual.
function ultimosMeses(n = 12, hoy = new Date()) {
  const meses = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return meses;
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const uid = req.user.id;
    const q = (sql, params) => pool.query(sql, params).then(([r]) => r);
    const meses = ultimosMeses();
    const ahora = ahoraEn(config.notificaciones.tz); // para las dosis cada N horas de hoy

    const [kpis, porTipo, medicacionesPorTipo, dosis, pesos, enfermedades, agenda] =
      await Promise.all([
        q(
          `SELECT
             (SELECT COUNT(*) FROM mascotas m WHERE ${VIVAS}) AS mascotas,
             (SELECT COUNT(*) FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
               WHERE ${VIVAS} AND md.activo = 1
                 AND md.proxima_fecha BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)) AS proximas7,
             (SELECT COUNT(*) FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
               WHERE ${VIVAS} AND md.activo = 1 AND (md.proxima_fecha < CURDATE()
                 OR (md.proxima_fecha = ? AND md.proxima_hora IS NOT NULL AND md.proxima_hora <= ?))) AS atrasadas,
             (SELECT COUNT(*) FROM enfermedades e JOIN mascotas m ON m.id = e.mascota_id
               WHERE ${VIVAS} AND e.activo = 1 AND e.estado <> 'tratada') AS enfermedades`,
          [uid, uid, uid, ahora.fecha, ahora.hora, uid]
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
                  md.frecuencia_valor, md.frecuencia_unidad,
                  m.id AS mascota_id, m.nombre AS mascota,
                  DATEDIFF(md.proxima_fecha, CURDATE()) AS dias
           FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
           WHERE ${VIVAS} AND md.activo = 1 AND md.proxima_fecha IS NOT NULL
             AND md.proxima_fecha <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
           ORDER BY md.proxima_fecha, md.proxima_hora, m.nombre LIMIT 50`,
          [uid]
        ),
      ]);

    // Meses sin dosis = 0 (la serie siempre tiene 12 puntos)
    const porMes = new Map(dosis.map((r) => [r.mes, r.valor]));
    res.json({
      kpis: kpis[0],
      porTipo,
      medicacionesPorTipo,
      dosisPorMes: meses.map((mes) => ({ etiqueta: mes, valor: porMes.get(mes) || 0 })),
      pesos,
      enfermedadesPorEstado: enfermedades,
      agenda,
    });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
