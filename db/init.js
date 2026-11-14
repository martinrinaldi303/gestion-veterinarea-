const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config');
const { migrar } = require('./migraciones');
const { explicarError } = require('./errores');

function leerSchema() {
  return fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
}

function conectar(conBase) {
  return mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: conBase ? config.db.database : undefined,
    multipleStatements: true,
    dateStrings: true,
  });
}

// Crea la base (si no existe), las tablas y aplica migraciones. Uso: npm run init-db
async function initDb() {
  const conn = await conectar(false);
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.changeUser({ database: config.db.database });
    await conn.query(leerSchema());
    await migrar(conn);
  } finally {
    await conn.end();
  }
  console.log(`Base "${config.db.database}" lista con todas las tablas.`);
}

// Asegura tablas + migraciones (la base ya debe existir). Se llama en cada arranque.
async function ensureSchema() {
  const conn = await conectar(true);
  try {
    await conn.query(leerSchema());
    await migrar(conn);
  } finally {
    await conn.end();
  }
}

module.exports = { initDb, ensureSchema };

// Permite correrlo directo: node db/init.js
if (require.main === module) {
  initDb()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(`\nError al inicializar la base (${e.code || 'error'}):`);
      console.error(`  ${explicarError(e)}\n`);
      process.exit(1);
    });
}
