// Datos de ejemplo para el usuario demo (demo@local.test): mascotas con historial de peso,
// medicación con frecuencia, dosis aplicadas, vacunas (una vencida), intervenciones y
// enfermedades. Las fechas son relativas a hoy. Uso: npm run seed (no repite si ya hay datos).
const pool = require('./pool');
const { hoyISO, sumarFrecuencia } = require('../services/fechas');

const HOY = hoyISO();
function rel(dias) {
  const [y, m, d] = HOY.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

const MASCOTAS = [
  {
    nombre: 'Firulais', tipo_animal: 'Perro', fecha_nacimiento: '2020-05-10',
    tipo_alimento: 'Balanceado adulto razas medianas', alergias: 'Penicilina', notas: 'Muy sociable. Le cuesta tomar comprimidos: dárselos con comida.',
    pesos: [[-150, 11.8], [-120, 12.0], [-90, 12.1], [-60, 12.4], [-30, 12.3], [0, 12.5]],
    medicaciones: [
      { tipo: 'antiparasitario', nombre: 'Bravecto', dosis: '1 comprimido', frecuencia: [3, 'meses'], aplicaciones: [-270, -180, -88] },
      { tipo: 'vacuna', nombre: 'Antirrábica', dosis: '1 dosis', frecuencia: [1, 'anios'], aplicaciones: [-565, -200] },
      { tipo: 'vacuna', nombre: 'Quíntuple', dosis: '1 dosis', frecuencia: [1, 'anios'], aplicaciones: [-380] },
    ],
    intervenciones: [{ tipo: 'castracion', nombre: 'Castración', fecha: -900, notas: 'Sin complicaciones.' }],
    enfermedades: [{ nombre: 'Otitis externa', fecha_diagnostico: -40, estado: 'tratada', notas: 'Gotas óticas 7 días.' }],
  },
  {
    nombre: 'Michi', tipo_animal: 'Gato', fecha_nacimiento: '2021-09-01',
    tipo_alimento: 'Alimento para gatos castrados',
    pesos: [[-120, 4.0], [-60, 4.1], [0, 4.2]],
    medicaciones: [
      { tipo: 'antiparasitario', nombre: 'Pipeta antiparasitaria', dosis: '1 pipeta', frecuencia: [1, 'meses'], aplicaciones: [-175, -145, -115, -85, -55, -25] },
      { tipo: 'vacuna', nombre: 'Triple felina', dosis: '1 dosis', frecuencia: [1, 'anios'], aplicaciones: [-100] },
    ],
    intervenciones: [{ tipo: 'castracion', nombre: 'Castración', fecha: null }],
    enfermedades: [{ nombre: 'Gingivitis', fecha_diagnostico: -300, estado: 'cronica', notas: 'Control dental cada 6 meses.' }],
  },
  {
    nombre: 'Rocky', tipo_animal: 'Perro', fecha_nacimiento: '2016-03-15',
    tipo_alimento: 'Dieta renal de prescripción',
    pesos: [[-180, 29.5], [-120, 28.9], [-60, 28.4], [0, 28.0]],
    medicaciones: [
      { tipo: 'tratamiento', nombre: 'Enalapril 10 mg', dosis: '1 comprimido', frecuencia: [1, 'dias'], aplicaciones: [-3, -2, -1], para: 'Insuficiencia renal' },
      { tipo: 'antiparasitario', nombre: 'Antiparasitario interno', dosis: '1 comprimido', frecuencia: [1, 'meses'], aplicaciones: [-95, -65, -35] },
    ],
    intervenciones: [],
    enfermedades: [{ nombre: 'Insuficiencia renal', fecha_diagnostico: -400, estado: 'cronica', notas: 'Análisis de sangre cada 3 meses.' }],
  },
  {
    nombre: 'Lola', tipo_animal: 'Conejo', fecha_nacimiento: '2023-11-20',
    tipo_alimento: 'Heno y pellets',
    pesos: [[-90, 1.6], [0, 1.8]],
    medicaciones: [
      { tipo: 'vacuna', nombre: 'Mixomatosis', dosis: '1 dosis', frecuencia: [6, 'meses'], aplicaciones: [-20] },
    ],
    intervenciones: [],
    enfermedades: [],
  },
];

async function seed() {
  const email = 'demo@local.test';
  const [u] = await pool.query('SELECT id FROM usuarios WHERE email = ?', [email]);
  const usuarioId = u.length
    ? u[0].id
    : (await pool.query('INSERT INTO usuarios (email, nombre) VALUES (?, ?)', [email, 'Usuario Demo']))[0].insertId;

  const [[{ c }]] = await pool.query('SELECT COUNT(*) AS c FROM mascotas WHERE usuario_id = ?', [usuarioId]);
  if (c > 0) {
    console.log('El usuario demo ya tiene mascotas: no se vuelve a sembrar.');
    return;
  }

  for (const m of MASCOTAS) {
    const ultimoPeso = m.pesos[m.pesos.length - 1][1];
    const [r] = await pool.query(
      `INSERT INTO mascotas (usuario_id, nombre, tipo_animal, peso_kg, fecha_nacimiento, tipo_alimento, alergias, notas)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [usuarioId, m.nombre, m.tipo_animal, ultimoPeso, m.fecha_nacimiento, m.tipo_alimento, m.alergias || null, m.notas || null]
    );
    const mascotaId = r.insertId;

    for (const [dias, kg] of m.pesos) {
      await pool.query('INSERT INTO pesos (mascota_id, fecha, peso_kg) VALUES (?, ?, ?)', [mascotaId, rel(dias), kg]);
    }

    for (const it of m.intervenciones) {
      await pool.query(
        'INSERT INTO intervenciones (mascota_id, tipo, nombre, fecha, notas) VALUES (?, ?, ?, ?, ?)',
        [mascotaId, it.tipo, it.nombre, it.fecha == null ? null : rel(it.fecha), it.notas || null]
      );
    }

    const enfermedadId = {}; // nombre => id, para asociarle su medicación (md.para)
    for (const e of m.enfermedades) {
      const [re] = await pool.query(
        'INSERT INTO enfermedades (mascota_id, nombre, fecha_diagnostico, estado, notas) VALUES (?, ?, ?, ?, ?)',
        [mascotaId, e.nombre, rel(e.fecha_diagnostico), e.estado, e.notas || null]
      );
      enfermedadId[e.nombre] = re.insertId;
    }

    for (const md of m.medicaciones) {
      const ultima = rel(md.aplicaciones[md.aplicaciones.length - 1]);
      const [valor, unidad] = md.frecuencia;
      const [rm] = await pool.query(
        `INSERT INTO medicaciones (mascota_id, enfermedad_id, tipo, nombre, fecha_aplicacion, proxima_fecha, dosis, frecuencia_valor, frecuencia_unidad)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [mascotaId, enfermedadId[md.para] || null, md.tipo, md.nombre, ultima, sumarFrecuencia(ultima, valor, unidad), md.dosis, valor, unidad]
      );
      for (const dias of md.aplicaciones) {
        await pool.query('INSERT INTO dosis_aplicadas (medicacion_id, fecha) VALUES (?, ?)', [rm.insertId, rel(dias)]);
      }
    }
  }
  console.log(`Datos de ejemplo cargados para ${email} (${MASCOTAS.length} mascotas).`);
}

seed()
  .catch((e) => {
    console.error('Error en seed:', e.code || '', e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
