const pool = require('../db/pool');
const { detectar, normalizar } = require('./intenciones');
const { hoyISO, diasEntre, edadAnios, describirFrecuencia } = require('./fechas');

// Asistente por reglas: entiende la pregunta (services/intenciones.js), consulta los datos
// del usuario y devuelve { respuesta, grafico? }. El gráfico se dibuja a la derecha del chat.
// grafico = { tipo: 'bar'|'line', titulo, labels, datos, unidad?, horizontal?,
//             negativosCriticos? (valores < 0 = vencidos, en rojo), color?: 'critico' }

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const TIPO_LEGIBLE = {
  antiparasitario: 'antiparasitario',
  vacuna: 'vacuna',
  tratamiento: 'tratamiento',
  otro: 'otro',
  castracion: 'castración',
  cirugia: 'cirugía',
  activa: 'activa',
  tratada: 'tratada',
  cronica: 'crónica',
};
const DIAS_POR_UNIDAD = { dias: 1, semanas: 7, meses: 30, anios: 365 };

// ---------- formato ----------
function fecha(iso) {
  if (!iso) return 'sin fecha';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
function relativo(dias) {
  if (dias == null) return '';
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  if (dias === -1) return 'ayer';
  return dias > 0 ? `en ${dias} días` : `hace ${-dias} días`;
}
function kg(n) {
  return `${Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 })} kg`;
}
function etiquetaMes(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MESES[m - 1]} ${String(y).slice(2)}`;
}
function plural(n, sing, plur) {
  return `${n} ${n === 1 ? sing : plur}`;
}
const de = (ctx) => (ctx.mascota ? ` de ${ctx.mascota.nombre}` : '');
const quien = (ctx, r) => (ctx.mascota ? '' : `${r.mascota}: `);
const vivas = (ctx) => ctx.mascotas.filter((m) => m.activo && !m.fecha_deceso);

// ---------- consultas ----------
function filtro(ctx, alias = 'm') {
  return ctx.mascota ? { sql: ` AND ${alias}.id = ?`, params: [ctx.mascota.id] } : { sql: '', params: [] };
}

async function medicaciones(ctx, { tipo, futuras, atrasadas } = {}) {
  const f = filtro(ctx);
  const params = [ctx.uid, ...f.params];
  let extra = '';
  if (tipo) {
    extra += ' AND md.tipo = ?';
    params.push(tipo);
  }
  if (futuras) extra += ' AND md.proxima_fecha >= CURDATE()';
  if (atrasadas) extra += ' AND md.proxima_fecha < CURDATE()';
  const [rows] = await pool.query(
    `SELECT md.*, m.nombre AS mascota FROM medicaciones md
     JOIN mascotas m ON m.id = md.mascota_id
     WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL AND md.activo = 1
       ${f.sql}${extra}
     ORDER BY md.proxima_fecha IS NULL, md.proxima_fecha, md.proxima_hora, m.nombre LIMIT 40`,
    params
  );
  return rows.map((r) => ({
    ...r,
    dias: r.proxima_fecha ? diasEntre(ctx.hoy, r.proxima_fecha) : null,
    frecuencia: describirFrecuencia(r.frecuencia_valor, r.frecuencia_unidad),
  }));
}

function lineaDosis(ctx, r) {
  const cuando = r.proxima_fecha
    ? `${fecha(r.proxima_fecha)}${r.proxima_hora ? ` a las ${r.proxima_hora}` : ''} (${relativo(r.dias)})`
    : 'sin próxima fecha';
  return `- ${quien(ctx, r)}${r.nombre} [${TIPO_LEGIBLE[r.tipo] || r.tipo}]: ${cuando}${
    r.frecuencia ? `, ${r.frecuencia}` : ''
  }`;
}

function graficoDias(ctx, filas, titulo) {
  const conFecha = filas.filter((r) => r.dias != null);
  if (!conFecha.length) return undefined;
  return {
    tipo: 'bar',
    horizontal: true,
    titulo,
    unidad: 'días',
    negativosCriticos: true,
    labels: conFecha.map((r) => `${quien(ctx, r)}${r.nombre}`),
    datos: conFecha.map((r) => r.dias),
  };
}

// ---------- intenciones ----------
const HANDLERS = {
  ayuda(ctx) {
    const ejemplo = vivas(ctx)[0];
    const n = ejemplo ? ejemplo.nombre : 'Firulais';
    return {
      respuesta:
        'Puedo responder sobre lo que tenés registrado. Por ejemplo:\n' +
        '- ¿Cuántas mascotas tengo?\n' +
        `- ¿Cuánto pesa ${n}? (con su evolución de peso)\n` +
        '- ¿Qué medicación toca pronto?\n' +
        '- ¿Qué dosis están atrasadas?\n' +
        '- ¿Cada cuánto toman la medicación?\n' +
        '- Vacunas / carnet de vacunación\n' +
        '- Próximos antiparasitarios\n' +
        '- Dosis aplicadas por mes\n' +
        '- ¿Qué enfermedades tienen?\n' +
        `- ¿Está castrado ${n}?\n` +
        '- ¿Qué comen? / ¿Qué edad tienen?\n' +
        `- Contame de ${n} (resumen de la ficha)`,
    };
  },

  async proximas(ctx) {
    const futuras = await medicaciones(ctx, { futuras: true });
    const atrasadas = await medicaciones(ctx, { atrasadas: true });
    if (!futuras.length && !atrasadas.length) {
      return {
        respuesta: `No hay dosis programadas${de(ctx)}. Cargá la próxima fecha o la frecuencia en cada medicación y se calcula sola.`,
      };
    }
    let texto = futuras.length
      ? `Próximas dosis${de(ctx)}:\n${futuras.slice(0, 12).map((r) => lineaDosis(ctx, r)).join('\n')}`
      : `No hay dosis futuras programadas${de(ctx)}.`;
    if (atrasadas.length) {
      texto += `\n\nAtención: ${plural(atrasadas.length, 'dosis está atrasada', 'dosis están atrasadas')}. Preguntame "¿qué dosis están atrasadas?" para verlas.`;
    }
    return { respuesta: texto, grafico: graficoDias(ctx, futuras.slice(0, 12), 'Días hasta la próxima dosis') };
  },

  async atrasadas(ctx) {
    const filas = await medicaciones(ctx, { atrasadas: true });
    if (!filas.length) return { respuesta: `No hay dosis atrasadas${de(ctx)}. Todo al día.` };
    const texto = filas
      .map((r) => `- ${quien(ctx, r)}${r.nombre}: vencía el ${fecha(r.proxima_fecha)} (${relativo(r.dias)})`)
      .join('\n');
    return {
      respuesta: `Dosis atrasadas${de(ctx)}:\n${texto}\n\nCuando la apliques, usá "Registrar dosis" en la ficha y se reprograma la próxima.`,
      grafico: {
        tipo: 'bar',
        horizontal: true,
        titulo: 'Días de atraso',
        unidad: 'días',
        color: 'critico',
        labels: filas.map((r) => `${quien(ctx, r)}${r.nombre}`),
        datos: filas.map((r) => -r.dias),
      },
    };
  },

  async frecuencia(ctx) {
    const filas = await medicaciones(ctx);
    if (!filas.length) return { respuesta: `No hay medicaciones registradas${de(ctx)}.` };
    const texto = filas
      .map(
        (r) =>
          `- ${quien(ctx, r)}${r.nombre}: ${r.frecuencia || 'sin frecuencia cargada'}${
            r.dosis ? ` (dosis: ${r.dosis})` : ''
          }`
      )
      .join('\n');
    const conFrecuencia = filas.filter((r) => r.frecuencia);
    return {
      respuesta: `Frecuencia de cada medicación${de(ctx)}:\n${texto}`,
      grafico: conFrecuencia.length
        ? {
            tipo: 'bar',
            horizontal: true,
            titulo: 'Intervalo entre dosis (días aprox.)',
            unidad: 'días',
            labels: conFrecuencia.map((r) => `${quien(ctx, r)}${r.nombre}`),
            datos: conFrecuencia.map((r) => r.frecuencia_valor * DIAS_POR_UNIDAD[r.frecuencia_unidad]),
          }
        : undefined,
    };
  },

  async historial(ctx) {
    const f = filtro(ctx);
    const hoy = new Date();
    const meses = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
      meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const [porMes] = await pool.query(
      `SELECT DATE_FORMAT(d.fecha, '%Y-%m') AS mes, COUNT(*) AS c
       FROM dosis_aplicadas d
       JOIN medicaciones md ON md.id = d.medicacion_id
       JOIN mascotas m ON m.id = md.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND md.activo = 1 ${f.sql} AND d.fecha >= ?
       GROUP BY mes`,
      [ctx.uid, ...f.params, `${meses[0]}-01`]
    );
    const [ultimas] = await pool.query(
      `SELECT d.fecha, md.nombre, m.nombre AS mascota
       FROM dosis_aplicadas d
       JOIN medicaciones md ON md.id = d.medicacion_id
       JOIN mascotas m ON m.id = md.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND md.activo = 1 ${f.sql}
       ORDER BY d.fecha DESC, d.id DESC LIMIT 6`,
      [ctx.uid, ...f.params]
    );
    const mapa = new Map(porMes.map((r) => [r.mes, r.c]));
    const total = porMes.reduce((a, r) => a + r.c, 0);
    if (!ultimas.length) return { respuesta: `Todavía no hay dosis aplicadas registradas${de(ctx)}.` };
    return {
      respuesta:
        `En los últimos 12 meses se aplicaron ${plural(total, 'dosis', 'dosis')}${de(ctx)}.\n` +
        `Últimas aplicaciones:\n${ultimas.map((r) => `- ${fecha(r.fecha)}: ${quien(ctx, r)}${r.nombre}`).join('\n')}`,
      grafico: {
        tipo: 'bar',
        titulo: 'Dosis aplicadas por mes',
        unidad: 'dosis',
        labels: meses.map(etiquetaMes),
        datos: meses.map((m) => mapa.get(m) || 0),
      },
    };
  },

  async vacunas(ctx) {
    const filas = await medicaciones(ctx, { tipo: 'vacuna' });
    let carnets = '';
    if (ctx.mascota) {
      const [[c]] = await pool.query(
        'SELECT COUNT(*) AS c FROM carnets WHERE mascota_id = ? AND activo = 1',
        [ctx.mascota.id]
      );
      carnets = c.c
        ? `\n\nTiene ${plural(c.c, 'carnet escaneado', 'carnets escaneados')} en su ficha.`
        : '\n\nTodavía no subiste el carnet de vacunación escaneado.';
    }
    if (!filas.length) {
      return { respuesta: `No hay vacunas registradas${de(ctx)}. Cargalas desde la ficha, en "Carnet de vacunación".${carnets}` };
    }
    const texto = filas
      .map((r) => {
        let estado = 'sin próxima fecha';
        if (r.dias != null) {
          estado = r.dias < 0 ? `VENCIDA (${relativo(r.dias)})` : `vence ${fecha(r.proxima_fecha)} (${relativo(r.dias)})`;
        }
        return `- ${quien(ctx, r)}${r.nombre}: aplicada ${fecha(r.fecha_aplicacion)}, ${estado}`;
      })
      .join('\n');
    return {
      respuesta: `Vacunas${de(ctx)}:\n${texto}${carnets}`,
      grafico: graficoDias(ctx, filas, 'Días hasta el vencimiento (negativo = vencida)'),
    };
  },

  async antiparasitarios(ctx) {
    const filas = await medicaciones(ctx, { tipo: 'antiparasitario' });
    if (!filas.length) return { respuesta: `No hay antiparasitarios registrados${de(ctx)}.` };
    return {
      respuesta: `Antiparasitarios${de(ctx)}:\n${filas.map((r) => lineaDosis(ctx, r)).join('\n')}`,
      grafico: graficoDias(ctx, filas, 'Días hasta el próximo antiparasitario'),
    };
  },

  async peso(ctx) {
    if (ctx.mascota) {
      const [pesos] = await pool.query(
        'SELECT fecha, peso_kg FROM pesos WHERE mascota_id = ? AND activo = 1 ORDER BY fecha, id',
        [ctx.mascota.id]
      );
      if (!pesos.length) return { respuesta: `No hay pesos registrados para ${ctx.mascota.nombre}.` };
      const ultimo = pesos[pesos.length - 1];
      let texto = `${ctx.mascota.nombre} pesa ${kg(ultimo.peso_kg)} (registrado el ${fecha(ultimo.fecha)}).`;
      if (pesos.length > 1) {
        const delta = ultimo.peso_kg - pesos[0].peso_kg;
        texto +=
          Math.abs(delta) < 0.005
            ? `\nSe mantiene igual desde el ${fecha(pesos[0].fecha)}.`
            : `\nDesde el ${fecha(pesos[0].fecha)} ${delta > 0 ? 'subió' : 'bajó'} ${kg(Math.abs(delta))}.`;
      }
      return {
        respuesta: texto,
        grafico:
          pesos.length > 1
            ? {
                tipo: 'line',
                titulo: `Evolución de peso de ${ctx.mascota.nombre}`,
                unidad: 'kg',
                labels: pesos.map((p) => fecha(p.fecha)),
                datos: pesos.map((p) => p.peso_kg),
              }
            : undefined,
      };
    }
    const conPeso = vivas(ctx)
      .filter((m) => m.peso_kg != null)
      .sort((a, b) => b.peso_kg - a.peso_kg);
    if (!conPeso.length) return { respuesta: 'No hay pesos cargados todavía.' };
    return {
      respuesta: `Peso actual:\n${conPeso.map((m) => `- ${m.nombre}: ${kg(m.peso_kg)}`).join('\n')}`,
      grafico: {
        tipo: 'bar',
        titulo: 'Peso actual por mascota',
        unidad: 'kg',
        labels: conPeso.map((m) => m.nombre),
        datos: conPeso.map((m) => m.peso_kg),
      },
    };
  },

  async enfermedades(ctx) {
    const f = filtro(ctx);
    const [filas] = await pool.query(
      `SELECT e.nombre, e.estado, e.fecha_diagnostico, m.nombre AS mascota,
         (SELECT GROUP_CONCAT(md.nombre ORDER BY md.nombre SEPARATOR ', ') FROM medicaciones md
           WHERE md.enfermedad_id = e.id AND md.mascota_id = e.mascota_id AND md.activo = 1) AS medicacion
       FROM enfermedades e JOIN mascotas m ON m.id = e.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND e.activo = 1 ${f.sql}
       ORDER BY e.estado = 'tratada', e.fecha_diagnostico DESC`,
      [ctx.uid, ...f.params]
    );
    if (!filas.length) return { respuesta: `No hay enfermedades registradas${de(ctx)}.` };
    const texto = filas
      .map(
        (r) =>
          `- ${quien(ctx, r)}${r.nombre} (${TIPO_LEGIBLE[r.estado] || r.estado}${
            r.fecha_diagnostico ? `, desde ${fecha(r.fecha_diagnostico)}` : ''
          })${r.medicacion ? `. Medicación: ${r.medicacion}` : ''}`
      )
      .join('\n');
    let grafico;
    if (!ctx.mascota) {
      const cuenta = {};
      filas.forEach((r) => (cuenta[r.mascota] = (cuenta[r.mascota] || 0) + 1));
      grafico = {
        tipo: 'bar',
        titulo: 'Enfermedades registradas por mascota',
        unidad: 'enfermedades',
        labels: Object.keys(cuenta),
        datos: Object.values(cuenta),
      };
    }
    return { respuesta: `Enfermedades${de(ctx)}:\n${texto}`, grafico };
  },

  async intervenciones(ctx) {
    const f = filtro(ctx);
    const [filas] = await pool.query(
      `SELECT i.nombre, i.tipo, i.fecha, m.nombre AS mascota
       FROM intervenciones i JOIN mascotas m ON m.id = i.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND i.activo = 1 ${f.sql}
       ORDER BY i.fecha IS NULL, i.fecha DESC`,
      [ctx.uid, ...f.params]
    );
    // Pregunta de sí/no: "¿está castrado X?"
    if (ctx.mascota && /\b(castra|esteriliz)/.test(ctx.q)) {
      const c = filas.find((r) => r.tipo === 'castracion');
      return {
        respuesta: c
          ? `Sí, ${ctx.mascota.nombre} tiene registrada la castración${c.fecha ? ` el ${fecha(c.fecha)}` : ' (sin fecha)'}.`
          : `No hay ninguna castración registrada para ${ctx.mascota.nombre}.`,
      };
    }
    if (!filas.length) return { respuesta: `No hay intervenciones registradas${de(ctx)}.` };
    const texto = filas
      .map((r) => `- ${quien(ctx, r)}${r.nombre} [${TIPO_LEGIBLE[r.tipo] || r.tipo}], ${fecha(r.fecha)}`)
      .join('\n');
    let grafico;
    if (!ctx.mascota) {
      const cuenta = {};
      filas.forEach((r) => {
        const t = TIPO_LEGIBLE[r.tipo] || r.tipo;
        cuenta[t] = (cuenta[t] || 0) + 1;
      });
      grafico = {
        tipo: 'bar',
        horizontal: true,
        titulo: 'Intervenciones por tipo',
        unidad: 'intervenciones',
        labels: Object.keys(cuenta),
        datos: Object.values(cuenta),
      };
    }
    return { respuesta: `Intervenciones${de(ctx)}:\n${texto}`, grafico };
  },

  alimento(ctx) {
    const lista = ctx.mascota ? [ctx.mascota] : vivas(ctx);
    const con = lista.filter((m) => m.tipo_alimento);
    if (!con.length) return { respuesta: `No hay alimento cargado${de(ctx)}.` };
    return { respuesta: `Alimentación:\n${con.map((m) => `- ${m.nombre}: ${m.tipo_alimento}`).join('\n')}` };
  },

  edad(ctx) {
    const lista = (ctx.mascota ? [ctx.mascota] : vivas(ctx)).filter((m) => m.fecha_nacimiento);
    if (!lista.length) return { respuesta: `No hay fecha de nacimiento cargada${de(ctx)}.` };
    const filas = lista
      .map((m) => ({ ...m, edad: edadAnios(m.fecha_nacimiento, ctx.hoy) }))
      .sort((a, b) => b.edad - a.edad);
    if (ctx.mascota) {
      const m = filas[0];
      return { respuesta: `${m.nombre} tiene ${plural(m.edad, 'año', 'años')} (nació el ${fecha(m.fecha_nacimiento)}).` };
    }
    return {
      respuesta: `Edades:\n${filas.map((m) => `- ${m.nombre}: ${plural(m.edad, 'año', 'años')} (nació el ${fecha(m.fecha_nacimiento)})`).join('\n')}`,
      grafico: {
        tipo: 'bar',
        titulo: 'Edad por mascota',
        unidad: 'años',
        labels: filas.map((m) => m.nombre),
        datos: filas.map((m) => m.edad),
      },
    };
  },

  bajas(ctx) {
    const lista = ctx.mascotas.filter((m) => !m.activo || m.fecha_deceso);
    if (!lista.length) return { respuesta: 'No hay mascotas dadas de baja.' };
    return {
      respuesta: `Mascotas dadas de baja:\n${lista
        .map((m) => `- ${m.nombre} (${m.tipo_animal}): ${m.fecha_deceso ? `falleció el ${fecha(m.fecha_deceso)}` : 'baja manual'}`)
        .join('\n')}`,
    };
  },

  async ficha(ctx) {
    const m = ctx.mascota;
    const lineas = [`${m.nombre}: ${m.tipo_animal}${m.fecha_nacimiento ? `, ${plural(edadAnios(m.fecha_nacimiento, ctx.hoy), 'año', 'años')}` : ''}.`];
    if (m.fecha_deceso) lineas.push(`Dada de baja por deceso el ${fecha(m.fecha_deceso)}.`);
    else if (!m.activo) lineas.push('Está dada de baja.');
    if (m.peso_kg != null) lineas.push(`Peso: ${kg(m.peso_kg)}.`);
    if (m.tipo_alimento) lineas.push(`Alimento: ${m.tipo_alimento}.`);

    const meds = await medicaciones(ctx);
    const [enf] = await pool.query(
      "SELECT nombre FROM enfermedades WHERE mascota_id = ? AND activo = 1 AND estado <> 'tratada'",
      [m.id]
    );
    const [ints] = await pool.query(
      'SELECT nombre, fecha FROM intervenciones WHERE mascota_id = ? AND activo = 1 ORDER BY fecha DESC',
      [m.id]
    );
    const [pesos] = await pool.query(
      'SELECT fecha, peso_kg FROM pesos WHERE mascota_id = ? AND activo = 1 ORDER BY fecha, id',
      [m.id]
    );

    lineas.push(
      meds.length
        ? `Medicaciones (${meds.length}):\n${meds.slice(0, 5).map((r) => lineaDosis(ctx, r)).join('\n')}`
        : 'Sin medicaciones activas.'
    );
    lineas.push(enf.length ? `Enfermedades activas: ${enf.map((e) => e.nombre).join(', ')}.` : 'Sin enfermedades activas.');
    lineas.push(
      ints.length
        ? `Intervenciones: ${ints.map((i) => `${i.nombre} (${fecha(i.fecha)})`).join(', ')}.`
        : 'Sin intervenciones registradas.'
    );

    const grafico =
      pesos.length > 1
        ? {
            tipo: 'line',
            titulo: `Evolución de peso de ${m.nombre}`,
            unidad: 'kg',
            labels: pesos.map((p) => fecha(p.fecha)),
            datos: pesos.map((p) => p.peso_kg),
          }
        : graficoDias(ctx, meds, `Días hasta las próximas dosis de ${m.nombre}`);
    return { respuesta: lineas.join('\n'), grafico };
  },

  async resumen(ctx, entendida = true) {
    const lista = vivas(ctx);
    const prefijo = entendida
      ? ''
      : 'No terminé de entender la pregunta, así que te dejo un resumen. Escribí "ayuda" para ver ejemplos.\n\n';
    if (!lista.length) {
      return { respuesta: `${prefijo}Todavía no tenés mascotas cargadas. Dalas de alta desde "Mascotas".` };
    }
    const porTipo = {};
    lista.forEach((m) => (porTipo[m.tipo_animal] = (porTipo[m.tipo_animal] || 0) + 1));
    const [[c]] = await pool.query(
      `SELECT
         SUM(md.proxima_fecha BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)) AS semana,
         SUM(md.proxima_fecha < CURDATE()) AS atrasadas
       FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL AND md.activo = 1`,
      [ctx.uid]
    );
    const semana = Number(c.semana || 0);
    const atrasadas = Number(c.atrasadas || 0);
    return {
      respuesta:
        `${prefijo}Tenés ${plural(lista.length, 'mascota activa', 'mascotas activas')}: ${lista
          .map((m) => `${m.nombre} (${m.tipo_animal})`)
          .join(', ')}.\n` +
        `Dosis en los próximos 7 días: ${semana}. Atrasadas: ${atrasadas}.`,
      grafico: {
        tipo: 'bar',
        horizontal: true,
        titulo: 'Mascotas por tipo de animal',
        unidad: 'mascotas',
        labels: Object.keys(porTipo),
        datos: Object.values(porTipo),
      },
    };
  },
};

async function responder(usuarioId, pregunta) {
  const [mascotas] = await pool.query(
    `SELECT id, nombre, tipo_animal, peso_kg, fecha_nacimiento, fecha_deceso, tipo_alimento, activo
     FROM mascotas m WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) ORDER BY nombre`,
    [usuarioId]
  );
  const { intencion, mascota, entendida } = detectar(pregunta, mascotas);
  const ctx = { uid: usuarioId, mascota, mascotas, q: normalizar(pregunta), hoy: hoyISO() };
  const salida = await HANDLERS[intencion](ctx, entendida);
  return { intencion, mascota_id: mascota ? mascota.id : null, ...salida };
}

module.exports = { responder };
