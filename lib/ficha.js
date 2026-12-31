// Todo lo que cuelga de una mascota, como lo muestra su ficha. Lo usan la ficha del dueño
// (GET /api/mascotas/:id) y el link para compartir (routes/compartir.js).
async function datosFicha(db, mascotaId) {
  const q = (sql) => db.query(sql, [mascotaId]).then(([r]) => r);
  const [medicaciones, enfermedades, intervenciones, pesos, carnets, aplicaciones, entregas] = await Promise.all([
    q(`SELECT * FROM medicaciones WHERE mascota_id = ? AND activo = 1
       ORDER BY proxima_fecha IS NULL, proxima_fecha, proxima_hora, nombre`),
    q(`SELECT * FROM enfermedades WHERE mascota_id = ? AND activo = 1
       ORDER BY estado = 'tratada', fecha_diagnostico DESC`),
    q(`SELECT * FROM intervenciones WHERE mascota_id = ? AND activo = 1
       ORDER BY fecha IS NULL, fecha DESC`),
    q(`SELECT id, fecha, peso_kg FROM pesos WHERE mascota_id = ? AND activo = 1
       ORDER BY fecha, id`),
    q(`SELECT id, nombre_original, mime, tamano, creado_en FROM carnets
       WHERE mascota_id = ? AND activo = 1 ORDER BY id DESC`),
    // registrada_por: el nombre de quien la anotó (no sale por los links compartidos, lib/compartir.js)
    q(`SELECT d.id, d.fecha, d.hora, d.medicacion_id, md.nombre, md.tipo, COALESCE(u.nombre, u.email) AS registrada_por
       FROM dosis_aplicadas d JOIN medicaciones md ON md.id = d.medicacion_id
       LEFT JOIN usuarios u ON u.id = d.usuario_id
       WHERE md.mascota_id = ? AND md.activo = 1
       ORDER BY d.fecha DESC, d.hora DESC, d.id DESC`),
    // La última vez que se cargó stock de cada medicación (tampoco sale por los links compartidos).
    q(`SELECT s.medicacion_id, s.tipo, s.cantidad, s.queda, s.fecha, COALESCE(u.nombre, u.email) AS registrada_por
       FROM stock_movimientos s
       JOIN (SELECT MAX(s2.id) AS id FROM stock_movimientos s2
             JOIN medicaciones md ON md.id = s2.medicacion_id
             WHERE md.mascota_id = ? AND md.activo = 1 GROUP BY s2.medicacion_id) ult ON ult.id = s.id
       LEFT JOIN usuarios u ON u.id = s.usuario_id`),
  ]);
  return { medicaciones, enfermedades, intervenciones, pesos, carnets, aplicaciones, entregas };
}

module.exports = { datosFicha };
