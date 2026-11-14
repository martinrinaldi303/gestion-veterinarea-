const mysql = require('mysql2/promise');
const config = require('../config');

// Pool de conexiones. dateStrings:true devuelve las fechas como 'YYYY-MM-DD'
// (evita líos de zona horaria al mandar/leer DATE).
const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
  decimalNumbers: true, // DECIMAL (peso_kg) llega como número, no como texto
  charset: 'utf8mb4',
});

module.exports = pool;
