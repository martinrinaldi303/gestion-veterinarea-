// Migraciones idempotentes para bases creadas con versiones anteriores del esquema.
// Corren en cada arranque, DESPUÉS de schema.sql. Cada paso se fija primero si hace falta.
// MySQL 8 no soporta "ADD COLUMN IF NOT EXISTS", por eso se consulta INFORMATION_SCHEMA.

// Columnas agregadas después de la primera versión.
const COLUMNAS = [
  { tabla: 'usuarios', columna: 'rol', definicion: "VARCHAR(20) NOT NULL DEFAULT 'usuario' AFTER foto_url" },
  { tabla: 'usuarios', columna: 'estado', definicion: "VARCHAR(20) NOT NULL DEFAULT 'activo' AFTER rol" },
  { tabla: 'usuarios', columna: 'ultimo_ingreso', definicion: 'DATETIME NULL AFTER estado' },
  { tabla: 'usuarios', columna: 'sin_cargo', definicion: 'TINYINT(1) NOT NULL DEFAULT 0 AFTER estado' },
  { tabla: 'usuarios', columna: 'aviso_activo', definicion: 'TINYINT(1) NOT NULL DEFAULT 1 AFTER ultimo_ingreso' },
  { tabla: 'usuarios', columna: 'aviso_email', definicion: 'VARCHAR(255) NULL AFTER aviso_activo' },
  { tabla: 'usuarios', columna: 'aviso_hora', definicion: 'CHAR(5) NULL AFTER aviso_email' },
  { tabla: 'usuarios', columna: 'aviso_dias', definicion: 'INT NULL AFTER aviso_hora' },
  { tabla: 'usuarios', columna: 'aviso_ultimo', definicion: 'DATE NULL AFTER aviso_dias' },
  { tabla: 'usuarios', columna: 'recordatorio_alta', definicion: 'DATE NULL AFTER aviso_ultimo' },
  { tabla: 'usuarios', columna: 'idioma', definicion: 'CHAR(2) NULL AFTER recordatorio_alta' },
  { tabla: 'usuarios', columna: 'zona', definicion: 'VARCHAR(64) NULL AFTER idioma' },
  { tabla: 'mascotas', columna: 'foto', definicion: 'VARCHAR(255) NULL AFTER tipo_alimento' },
  { tabla: 'medicaciones', columna: 'frecuencia_valor', definicion: 'INT NULL AFTER dosis' },
  { tabla: 'medicaciones', columna: 'frecuencia_unidad', definicion: 'VARCHAR(10) NULL AFTER frecuencia_valor' },
  { tabla: 'medicaciones', columna: 'enfermedad_id', definicion: 'INT NULL AFTER mascota_id' },
  { tabla: 'medicaciones', columna: 'intervencion_id', definicion: 'INT NULL AFTER enfermedad_id' },
  { tabla: 'medicaciones', columna: 'hora_aplicacion', definicion: 'CHAR(5) NULL AFTER fecha_aplicacion' },
  { tabla: 'medicaciones', columna: 'proxima_hora', definicion: 'CHAR(5) NULL AFTER proxima_fecha' },
  { tabla: 'dosis_aplicadas', columna: 'hora', definicion: 'CHAR(5) NULL AFTER fecha' },
  { tabla: 'dosis_aplicadas', columna: 'usuario_id', definicion: 'INT NULL AFTER hora' },
  { tabla: 'medicaciones', columna: 'stock', definicion: 'DECIMAL(9,2) NULL AFTER notas' },
  { tabla: 'medicaciones', columna: 'stock_unidad', definicion: 'VARCHAR(20) NULL AFTER stock' },
  { tabla: 'medicaciones', columna: 'stock_por_dosis', definicion: 'DECIMAL(7,2) NULL AFTER stock_unidad' },
  { tabla: 'medicaciones', columna: 'stock_aviso_dias', definicion: 'INT NULL AFTER stock_por_dosis' },
  { tabla: 'mascotas', columna: 'alergias', definicion: 'VARCHAR(500) NULL AFTER tipo_alimento' },
];

// Columnas que pasaron de NOT NULL a NULL.
const NULLABLES = [{ tabla: 'intervenciones', columna: 'fecha', tipo: 'DATE' }];

async function columna(conn, tabla, col) {
  const [r] = await conn.query(
    `SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tabla, col]
  );
  return r[0] || null;
}

async function migrar(conn) {
  for (const c of COLUMNAS) {
    if (!(await columna(conn, c.tabla, c.columna))) {
      await conn.query(`ALTER TABLE \`${c.tabla}\` ADD COLUMN \`${c.columna}\` ${c.definicion}`);
      console.log(`[migración] ${c.tabla}.${c.columna} agregada`);
    }
  }

  for (const n of NULLABLES) {
    const info = await columna(conn, n.tabla, n.columna);
    if (info && info.IS_NULLABLE === 'NO') {
      await conn.query(`ALTER TABLE \`${n.tabla}\` MODIFY \`${n.columna}\` ${n.tipo} NULL`);
      console.log(`[migración] ${n.tabla}.${n.columna} ahora acepta NULL`);
    }
  }

  // Datos: el peso que ya estaba cargado pasa a ser el primer punto del historial.
  await conn.query(
    `INSERT INTO pesos (mascota_id, fecha, peso_kg)
     SELECT m.id, DATE(m.creado_en), m.peso_kg FROM mascotas m
     WHERE m.peso_kg IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pesos p WHERE p.mascota_id = m.id)`
  );

  // Datos: la última aplicación de cada medicación cuenta como dosis aplicada.
  await conn.query(
    `INSERT INTO dosis_aplicadas (medicacion_id, fecha)
     SELECT md.id, md.fecha_aplicacion FROM medicaciones md
     WHERE NOT EXISTS (SELECT 1 FROM dosis_aplicadas d WHERE d.medicacion_id = md.id)`
  );
}

module.exports = { migrar };
