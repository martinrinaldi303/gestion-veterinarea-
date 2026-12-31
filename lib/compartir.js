// Links para compartir la ficha de una mascota: qué se muestra según el alcance. PURO (sin base):
// testeado en tests/compartir.test.js. Lo que no está acá no sale nunca por un link público
// (usuario, ids internos, nombres de archivo en el disco, si ya se mandó el aviso...).
const crypto = require('crypto');
const { traducir } = require('../services/idiomas');

const ALCANCES = {
  carnet: 'Carnet de vacunación',
  ficha: 'Ficha de salud',
};

// 24 bytes al azar = 32 caracteres base64url: imposible de adivinar o recorrer.
const nuevoToken = () => crypto.randomBytes(24).toString('base64url');
const tokenValido = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{32}$/.test(t);

const urlPublica = (base, token) => `${String(base).replace(/\/+$/, '')}/c/${token}`;

// Título del link (pestaña, vista previa de WhatsApp): "Carnet de vacunación de Firulais".
const TITULOS = { carnet: 'Carnet de vacunación de {nombre}', ficha: 'Ficha de salud de {nombre}' };
const tituloCompartido = (alcance, nombre, idioma = 'es') =>
  traducir(idioma, TITULOS[alcance] || TITULOS.carnet, { nombre });

function plan(md) {
  return {
    tipo: md.tipo,
    nombre: md.nombre,
    dosis: md.dosis,
    frecuencia_valor: md.frecuencia_valor,
    frecuencia_unidad: md.frecuencia_unidad,
    fecha_aplicacion: md.fecha_aplicacion,
    hora_aplicacion: md.hora_aplicacion,
    proxima_fecha: md.proxima_fecha,
    proxima_hora: md.proxima_hora,
    notas: md.notas,
  };
}

// f: { mascota, medicaciones, enfermedades, intervenciones, pesos, carnets, aplicaciones }
// (como datosFicha + la fila de la mascota). Devuelve lo que ve quien abre el link.
function armarCompartido(alcance, f, token, idioma = 'es') {
  const m = f.mascota;
  const base = `/api/compartido/${token}`;
  const vacunas = f.medicaciones.filter((md) => md.tipo === 'vacuna');
  const datos = {
    alcance,
    titulo: tituloCompartido(alcance, m.nombre, idioma),
    mascota: {
      nombre: m.nombre,
      tipo_animal: m.tipo_animal,
      fecha_nacimiento: m.fecha_nacimiento,
      fecha_deceso: m.fecha_deceso,
      castrado: f.intervenciones.some((i) => i.tipo === 'castracion'),
      foto_url: m.foto ? `${base}/foto?v=${String(m.foto).slice(0, 8)}` : null,
    },
    vacunas: vacunas.map(plan),
    vacunasAplicadas: f.aplicaciones
      .filter((a) => a.tipo === 'vacuna')
      .map((a) => ({ nombre: a.nombre, fecha: a.fecha, hora: a.hora })),
    carnets: f.carnets.map((c) => ({
      nombre: c.nombre_original || 'Carnet',
      pdf: c.mime === 'application/pdf',
      url: `${base}/carnets/${c.id}`,
    })),
  };
  if (alcance !== 'ficha') return datos;

  const nombreDe = (lista, id) => (id && (lista.find((r) => r.id === id) || {}).nombre) || null;
  Object.assign(datos.mascota, { peso_kg: m.peso_kg, tipo_alimento: m.tipo_alimento, alergias: m.alergias, notas: m.notas });
  datos.medicaciones = f.medicaciones
    .filter((md) => md.tipo !== 'vacuna')
    .map((md) => ({ ...plan(md), para: nombreDe(f.enfermedades, md.enfermedad_id) || nombreDe(f.intervenciones, md.intervencion_id) }));
  datos.enfermedades = f.enfermedades.map((e) => ({ nombre: e.nombre, estado: e.estado, fecha_diagnostico: e.fecha_diagnostico, notas: e.notas }));
  datos.intervenciones = f.intervenciones.map((i) => ({ tipo: i.tipo, nombre: i.nombre, fecha: i.fecha, notas: i.notas }));
  datos.pesos = f.pesos.map((p) => ({ fecha: p.fecha, peso_kg: p.peso_kg }));
  datos.dosisAplicadas = f.aplicaciones
    .filter((a) => a.tipo !== 'vacuna')
    .map((a) => ({ nombre: a.nombre, tipo: a.tipo, fecha: a.fecha, hora: a.hora }));
  return datos;
}

module.exports = { ALCANCES, nuevoToken, tokenValido, urlPublica, tituloCompartido, armarCompartido };
