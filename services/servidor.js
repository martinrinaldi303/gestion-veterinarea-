const os = require('os');
const fs = require('fs');
const path = require('path');
const pool = require('../db/pool');
const config = require('../config');

// ---- CPU del sistema: uso entre dos lecturas de os.cpus(), cada 3 segundos ----
function tiemposCpu() {
  let ocupado = 0;
  let total = 0;
  for (const c of os.cpus()) {
    const t = c.times;
    const suma = t.user + t.nice + t.sys + t.idle + t.irq;
    total += suma;
    ocupado += suma - t.idle;
  }
  return { ocupado, total };
}

let lecturaAnterior = tiemposCpu();
let cpuPorcentaje = null; // null hasta la primera medición
const muestreo = setInterval(() => {
  const ahora = tiemposCpu();
  const delta = ahora.total - lecturaAnterior.total;
  if (delta > 0) cpuPorcentaje = Math.round(((ahora.ocupado - lecturaAnterior.ocupado) / delta) * 1000) / 10;
  lecturaAnterior = ahora;
}, 3000);
muestreo.unref(); // no mantiene vivo el proceso (tests, scripts)

const redondear = (n) => Math.round(n * 10) / 10;

// Disco donde está instalada la app.
async function disco() {
  try {
    const s = await fs.promises.statfs(path.join(__dirname, '..'));
    const total = s.blocks * s.bsize;
    const libre = s.bavail * s.bsize;
    return { total, libre, usado: total - libre, porcentaje: redondear(((total - libre) / total) * 100) };
  } catch (e) {
    return null;
  }
}

async function archivosSubidos() {
  let bytes = 0;
  let cantidad = 0;
  try {
    for (const f of await fs.promises.readdir(config.uploads.dir, { withFileTypes: true })) {
      if (!f.isFile()) continue;
      bytes += (await fs.promises.stat(path.join(config.uploads.dir, f.name))).size;
      cantidad += 1;
    }
  } catch (e) { /* la carpeta todavía no existe */ }
  return { cantidad, bytes };
}

async function base() {
  const [[v]] = await pool.query('SELECT VERSION() AS version');
  const [[t]] = await pool.query(
    `SELECT COALESCE(SUM(data_length + index_length), 0) AS bytes
     FROM information_schema.TABLES WHERE table_schema = DATABASE()`
  );
  return { version: v.version, bytes: Number(t.bytes) };
}

// Foto del estado del servidor para el panel de administración.
async function recursos() {
  const total = os.totalmem();
  const libre = os.freemem();
  const cpus = os.cpus();
  const proc = process.memoryUsage();
  const [disk, subidas, db] = await Promise.all([disco(), archivosSubidos(), base()]);
  return {
    cpu: {
      porcentaje: cpuPorcentaje,
      nucleos: cpus.length,
      modelo: cpus[0] ? cpus[0].model.replace(/\s+/g, ' ').trim() : '',
    },
    memoria: { total, usada: total - libre, porcentaje: redondear(((total - libre) / total) * 100) },
    disco: disk,
    tiempo: { app: Math.floor(process.uptime()), sistema: Math.floor(os.uptime()) },
    proceso: { memoria: proc.rss, node: process.version },
    sistema: { plataforma: `${os.type()} ${os.release()}`, arquitectura: os.arch() },
    base: db,
    subidas,
  };
}

module.exports = { recursos };
