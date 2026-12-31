const pool = require('../db/pool');
const { detectar, normalizar } = require('./intenciones');
const { ahoraDe } = require('../lib/zona');
const { diasEntre, edadAnios, describirFrecuencia, alcanceStock } = require('./fechas');
const { traducir, normalizarIdioma, fechaCorta, cantidad, MESES_CORTOS, LOCALES } = require('./idiomas');

// Asistente por reglas: entiende la pregunta (services/intenciones.js), consulta los datos
// del usuario y devuelve { respuesta, grafico? }. El gráfico se dibuja a la derecha del chat.
// grafico = { tipo: 'bar'|'line', titulo, labels, datos, unidad?, horizontal?,
//             negativosCriticos? (valores < 0 = vencidos, en rojo), color?: 'critico' }
// Responde en el idioma del pedido: ctx.t traduce (services/idiomas.js) y ctx.p elige singular o
// plural. "{de}" en un texto es " de Rocky" cuando la pregunta nombra una mascota, o nada.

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

const EJEMPLOS = [
  '¿Cuántas mascotas tengo?',
  '¿Cuánto pesa {n}? (con su evolución de peso)',
  '¿Qué medicación toca pronto?',
  '¿Qué dosis están atrasadas?',
  '¿Cada cuánto toman la medicación?',
  'Vacunas / carnet de vacunación',
  'Próximos antiparasitarios',
  'Dosis aplicadas por mes',
  '¿Qué enfermedades tienen?',
  '¿Quién tiene alergias?',
  '¿Qué medicación hay que comprar?',
  '¿Está castrado {n}?',
  '¿Qué comen? / ¿Qué edad tienen?',
  'Contame de {n} (resumen de la ficha)',
];

// ---------- formato ----------
const legible = (ctx, v) => (TIPO_LEGIBLE[v] ? ctx.t(TIPO_LEGIBLE[v]) : v);
const animal = (ctx, tipo) => ctx.t(tipo); // "Perro" -> "Dog"; un tipo escrito a mano queda igual
function fecha(ctx, iso) {
  return iso ? fechaCorta(ctx.idioma, iso) : ctx.t('sin fecha');
}
function relativo(ctx, dias) {
  if (dias == null) return '';
  if (dias === 0) return ctx.t('hoy');
  if (dias === 1) return ctx.t('mañana');
  if (dias === -1) return ctx.t('ayer');
  return dias > 0 ? ctx.t('en {n} días', { n: dias }) : ctx.t('hace {n} días', { n: -dias });
}
function kg(ctx, n) {
  return `${Number(n).toLocaleString(LOCALES[ctx.idioma], { maximumFractionDigits: 2 })} kg`;
}
function etiquetaMes(ctx, ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MESES_CORTOS[ctx.idioma][m - 1]} ${String(y).slice(2)}`;
}
const de = (ctx) => ({ de: ctx.mascota ? ` ${ctx.t('de {nombre}', { nombre: ctx.mascota.nombre })}` : '' });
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
  if (futuras || atrasadas) {
    extra += futuras ? ' AND md.proxima_fecha >= ?' : ' AND md.proxima_fecha < ?';
    params.push(ctx.hoy);
  }
  const [rows] = await pool.query(
    `SELECT md.*, m.nombre AS mascota, u.zona FROM medicaciones md
     JOIN mascotas m ON m.id = md.mascota_id
     JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL AND md.activo = 1
       ${f.sql}${extra}
     ORDER BY md.proxima_fecha IS NULL, md.proxima_fecha, md.proxima_hora, m.nombre LIMIT 40`,
    params
  );
  return rows.map((r) => ({
    ...r,
    dias: r.proxima_fecha ? diasEntre(ctx.hoy, r.proxima_fecha) : null,
    frecuencia: describirFrecuencia(r.frecuencia_valor, r.frecuencia_unidad, ctx.idioma),
  }));
}

function lineaDosis(ctx, r) {
  const { t } = ctx;
  const cuando = r.proxima_fecha
    ? `${fecha(ctx, r.proxima_fecha)}${r.proxima_hora ? ` ${t('a las {hora}', { hora: r.proxima_hora })}` : ''} (${relativo(ctx, r.dias)})`
    : t('sin próxima fecha');
  return `- ${quien(ctx, r)}${r.nombre} [${legible(ctx, r.tipo)}]: ${cuando}${r.frecuencia ? `, ${r.frecuencia}` : ''}`;
}

function graficoDias(ctx, filas, titulo) {
  const conFecha = filas.filter((r) => r.dias != null);
  if (!conFecha.length) return undefined;
  return {
    tipo: 'bar',
    horizontal: true,
    titulo,
    unidad: ctx.t('días'),
    negativosCriticos: true,
    labels: conFecha.map((r) => `${quien(ctx, r)}${r.nombre}`),
    datos: conFecha.map((r) => r.dias),
  };
}

// ---------- intenciones ----------
const HANDLERS = {
  ayuda(ctx) {
    const { t } = ctx;
    const ejemplo = vivas(ctx)[0];
    const n = ejemplo ? ejemplo.nombre : t('Firulais');
    return {
      respuesta: `${t('Puedo responder sobre lo que tenés registrado. Por ejemplo:')}\n${EJEMPLOS.map((e) => `- ${t(e, { n })}`).join('\n')}`,
    };
  },

  async proximas(ctx) {
    const { t, p } = ctx;
    const futuras = await medicaciones(ctx, { futuras: true });
    const atrasadas = await medicaciones(ctx, { atrasadas: true });
    if (!futuras.length && !atrasadas.length) {
      return {
        respuesta: t('No hay dosis programadas{de}. Cargá la próxima fecha o la frecuencia en cada medicación y se calcula sola.', de(ctx)),
      };
    }
    let texto = futuras.length
      ? `${t('Próximas dosis{de}:', de(ctx))}\n${futuras.slice(0, 12).map((r) => lineaDosis(ctx, r)).join('\n')}`
      : t('No hay dosis futuras programadas{de}.', de(ctx));
    if (atrasadas.length) {
      texto += `\n\n${p(atrasadas.length, 'Atención: {n} dosis está atrasada.', 'Atención: {n} dosis están atrasadas.')} ${t(
        'Preguntame "¿qué dosis están atrasadas?" para verlas.'
      )}`;
    }
    return { respuesta: texto, grafico: graficoDias(ctx, futuras.slice(0, 12), t('Días hasta la próxima dosis')) };
  },

  async atrasadas(ctx) {
    const { t } = ctx;
    const filas = await medicaciones(ctx, { atrasadas: true });
    if (!filas.length) return { respuesta: t('No hay dosis atrasadas{de}. Todo al día.', de(ctx)) };
    const texto = filas
      .map((r) => `- ${quien(ctx, r)}${r.nombre}: ${t('vencía el {fecha}', { fecha: fecha(ctx, r.proxima_fecha) })} (${relativo(ctx, r.dias)})`)
      .join('\n');
    return {
      respuesta: `${t('Dosis atrasadas{de}:', de(ctx))}\n${texto}\n\n${t(
        'Cuando la apliques, usá "Registrar dosis" en la ficha y se reprograma la próxima.'
      )}`,
      grafico: {
        tipo: 'bar',
        horizontal: true,
        titulo: t('Días de atraso'),
        unidad: t('días'),
        color: 'critico',
        labels: filas.map((r) => `${quien(ctx, r)}${r.nombre}`),
        datos: filas.map((r) => -r.dias),
      },
    };
  },

  async frecuencia(ctx) {
    const { t } = ctx;
    const filas = await medicaciones(ctx);
    if (!filas.length) return { respuesta: t('No hay medicaciones registradas{de}.', de(ctx)) };
    const texto = filas
      .map(
        (r) =>
          `- ${quien(ctx, r)}${r.nombre}: ${r.frecuencia || t('sin frecuencia cargada')}${
            r.dosis ? ` (${t('dosis: {dosis}', { dosis: r.dosis })})` : ''
          }`
      )
      .join('\n');
    const conFrecuencia = filas.filter((r) => r.frecuencia);
    return {
      respuesta: `${t('Frecuencia de cada medicación{de}:', de(ctx))}\n${texto}`,
      grafico: conFrecuencia.length
        ? {
            tipo: 'bar',
            horizontal: true,
            titulo: t('Intervalo entre dosis (días aprox.)'),
            unidad: t('días'),
            labels: conFrecuencia.map((r) => `${quien(ctx, r)}${r.nombre}`),
            datos: conFrecuencia.map((r) => r.frecuencia_valor * DIAS_POR_UNIDAD[r.frecuencia_unidad]),
          }
        : undefined,
    };
  },

  async historial(ctx) {
    const { t, p } = ctx;
    const f = filtro(ctx);
    const [anio, mes] = ctx.hoy.split('-').map(Number);
    const meses = [];
    for (let i = 11; i >= 0; i--) {
      meses.push(new Date(Date.UTC(anio, mes - 1 - i, 1)).toISOString().slice(0, 7));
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
      `SELECT d.fecha, md.nombre, m.nombre AS mascota, COALESCE(u.nombre, u.email) AS registrada_por
       FROM dosis_aplicadas d
       LEFT JOIN usuarios u ON u.id = d.usuario_id
       JOIN medicaciones md ON md.id = d.medicacion_id
       JOIN mascotas m ON m.id = md.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND md.activo = 1 ${f.sql}
       ORDER BY d.fecha DESC, d.id DESC LIMIT 6`,
      [ctx.uid, ...f.params]
    );
    const mapa = new Map(porMes.map((r) => [r.mes, r.c]));
    const total = porMes.reduce((a, r) => a + r.c, 0);
    if (!ultimas.length) return { respuesta: t('Todavía no hay dosis aplicadas registradas{de}.', de(ctx)) };
    return {
      respuesta:
        `${p(total, 'En los últimos 12 meses se aplicó {n} dosis{de}.', 'En los últimos 12 meses se aplicaron {n} dosis{de}.', de(ctx))}\n` +
        `${t('Últimas aplicaciones:')}\n${ultimas
          .map((r) => `- ${fecha(ctx, r.fecha)}: ${quien(ctx, r)}${r.nombre}${r.registrada_por ? ` (${t('la registró {nombre}', { nombre: r.registrada_por })})` : ''}`)
          .join('\n')}`,
      grafico: {
        tipo: 'bar',
        titulo: t('Dosis aplicadas por mes'),
        unidad: t('dosis'),
        labels: meses.map((m) => etiquetaMes(ctx, m)),
        datos: meses.map((m) => mapa.get(m) || 0),
      },
    };
  },

  async vacunas(ctx) {
    const { t, p } = ctx;
    const filas = await medicaciones(ctx, { tipo: 'vacuna' });
    let carnets = '';
    if (ctx.mascota) {
      const [[c]] = await pool.query(
        'SELECT COUNT(*) AS c FROM carnets WHERE mascota_id = ? AND activo = 1',
        [ctx.mascota.id]
      );
      carnets = c.c
        ? `\n\n${p(c.c, 'Tiene {n} carnet escaneado en su ficha.', 'Tiene {n} carnets escaneados en su ficha.')}`
        : `\n\n${t('Todavía no subiste el carnet de vacunación escaneado.')}`;
    }
    if (!filas.length) {
      return { respuesta: `${t('No hay vacunas registradas{de}. Cargalas desde la ficha, en "Carnet de vacunación".', de(ctx))}${carnets}` };
    }
    const texto = filas
      .map((r) => {
        let estado = t('sin próxima fecha');
        if (r.dias != null) {
          const cuando = relativo(ctx, r.dias);
          estado = r.dias < 0
            ? t('VENCIDA ({cuando})', { cuando })
            : t('vence {fecha} ({cuando})', { fecha: fecha(ctx, r.proxima_fecha), cuando });
        }
        return `- ${quien(ctx, r)}${r.nombre}: ${t('aplicada {fecha}', { fecha: fecha(ctx, r.fecha_aplicacion) })}, ${estado}`;
      })
      .join('\n');
    return {
      respuesta: `${t('Vacunas{de}:', de(ctx))}\n${texto}${carnets}`,
      grafico: graficoDias(ctx, filas, t('Días hasta el vencimiento (negativo = vencida)')),
    };
  },

  async antiparasitarios(ctx) {
    const { t } = ctx;
    const filas = await medicaciones(ctx, { tipo: 'antiparasitario' });
    if (!filas.length) return { respuesta: t('No hay antiparasitarios registrados{de}.', de(ctx)) };
    return {
      respuesta: `${t('Antiparasitarios{de}:', de(ctx))}\n${filas.map((r) => lineaDosis(ctx, r)).join('\n')}`,
      grafico: graficoDias(ctx, filas, t('Días hasta el próximo antiparasitario')),
    };
  },

  async peso(ctx) {
    const { t } = ctx;
    if (ctx.mascota) {
      const nombre = ctx.mascota.nombre;
      const [pesos] = await pool.query(
        'SELECT fecha, peso_kg FROM pesos WHERE mascota_id = ? AND activo = 1 ORDER BY fecha, id',
        [ctx.mascota.id]
      );
      if (!pesos.length) return { respuesta: t('No hay pesos registrados para {nombre}.', { nombre }) };
      const ultimo = pesos[pesos.length - 1];
      let texto = t('{nombre} pesa {peso} (registrado el {fecha}).', { nombre, peso: kg(ctx, ultimo.peso_kg), fecha: fecha(ctx, ultimo.fecha) });
      if (pesos.length > 1) {
        const delta = ultimo.peso_kg - pesos[0].peso_kg;
        const desde = { fecha: fecha(ctx, pesos[0].fecha), peso: kg(ctx, Math.abs(delta)) };
        texto += `\n${
          Math.abs(delta) < 0.005
            ? t('Se mantiene igual desde el {fecha}.', desde)
            : delta > 0
              ? t('Desde el {fecha} subió {peso}.', desde)
              : t('Desde el {fecha} bajó {peso}.', desde)
        }`;
      }
      return {
        respuesta: texto,
        grafico:
          pesos.length > 1
            ? {
                tipo: 'line',
                titulo: t('Evolución de peso de {nombre}', { nombre }),
                unidad: 'kg',
                labels: pesos.map((x) => fecha(ctx, x.fecha)),
                datos: pesos.map((x) => x.peso_kg),
              }
            : undefined,
      };
    }
    const conPeso = vivas(ctx)
      .filter((m) => m.peso_kg != null)
      .sort((a, b) => b.peso_kg - a.peso_kg);
    if (!conPeso.length) return { respuesta: t('No hay pesos cargados todavía.') };
    return {
      respuesta: `${t('Peso actual:')}\n${conPeso.map((m) => `- ${m.nombre}: ${kg(ctx, m.peso_kg)}`).join('\n')}`,
      grafico: {
        tipo: 'bar',
        titulo: t('Peso actual por mascota'),
        unidad: 'kg',
        labels: conPeso.map((m) => m.nombre),
        datos: conPeso.map((m) => m.peso_kg),
      },
    };
  },

  async enfermedades(ctx) {
    const { t } = ctx;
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
    if (!filas.length) return { respuesta: t('No hay enfermedades registradas{de}.', de(ctx)) };
    const texto = filas
      .map(
        (r) =>
          `- ${quien(ctx, r)}${r.nombre} (${legible(ctx, r.estado)}${
            r.fecha_diagnostico ? `, ${t('desde {fecha}', { fecha: fecha(ctx, r.fecha_diagnostico) })}` : ''
          })${r.medicacion ? `. ${t('Medicación: {lista}', { lista: r.medicacion })}` : ''}`
      )
      .join('\n');
    let grafico;
    if (!ctx.mascota) {
      const cuenta = {};
      filas.forEach((r) => (cuenta[r.mascota] = (cuenta[r.mascota] || 0) + 1));
      grafico = {
        tipo: 'bar',
        titulo: t('Enfermedades registradas por mascota'),
        unidad: t('enfermedades'),
        labels: Object.keys(cuenta),
        datos: Object.values(cuenta),
      };
    }
    return { respuesta: `${t('Enfermedades{de}:', de(ctx))}\n${texto}`, grafico };
  },

  async intervenciones(ctx) {
    const { t } = ctx;
    const f = filtro(ctx);
    const [filas] = await pool.query(
      `SELECT i.nombre, i.tipo, i.fecha, m.nombre AS mascota
       FROM intervenciones i JOIN mascotas m ON m.id = i.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND i.activo = 1 ${f.sql}
       ORDER BY i.fecha IS NULL, i.fecha DESC`,
      [ctx.uid, ...f.params]
    );
    // Pregunta de sí/no: "¿está castrado X?" / "is X neutered?"
    if (ctx.mascota && /\b(castra|esteriliz|sterili|neuter|spay)/.test(ctx.q)) {
      const c = filas.find((r) => r.tipo === 'castracion');
      const nombre = ctx.mascota.nombre;
      let respuesta = t('No hay ninguna castración registrada para {nombre}.', { nombre });
      if (c) {
        respuesta = c.fecha
          ? t('Sí, {nombre} tiene registrada la castración el {fecha}.', { nombre, fecha: fecha(ctx, c.fecha) })
          : t('Sí, {nombre} tiene registrada la castración (sin fecha).', { nombre });
      }
      return { respuesta };
    }
    if (!filas.length) return { respuesta: t('No hay intervenciones registradas{de}.', de(ctx)) };
    const texto = filas
      .map((r) => `- ${quien(ctx, r)}${r.nombre} [${legible(ctx, r.tipo)}], ${fecha(ctx, r.fecha)}`)
      .join('\n');
    let grafico;
    if (!ctx.mascota) {
      const cuenta = {};
      filas.forEach((r) => {
        const tipo = legible(ctx, r.tipo);
        cuenta[tipo] = (cuenta[tipo] || 0) + 1;
      });
      grafico = {
        tipo: 'bar',
        horizontal: true,
        titulo: t('Intervenciones por tipo'),
        unidad: t('intervenciones'),
        labels: Object.keys(cuenta),
        datos: Object.values(cuenta),
      };
    }
    return { respuesta: `${t('Intervenciones{de}:', de(ctx))}\n${texto}`, grafico };
  },

  // Cuánto queda de cada medicación con stock cargado; primero lo que hay que conseguir antes.
  async stock(ctx) {
    const { t } = ctx;
    const filas = (await medicaciones(ctx))
      .filter((r) => r.stock != null)
      .map((r) => ({ ...r, alcance: alcanceStock(r, ahoraDe(r)) }))
      .sort((a, b) => b.alcance.nivel - a.alcance.nivel || (a.alcance.dias ?? 1e6) - (b.alcance.dias ?? 1e6));
    if (!filas.length) {
      return { respuesta: t('No se está llevando la cuenta de ninguna medicación{de}. En la ficha, en cada medicación, tocá "Controlar stock".', de(ctx)) };
    }
    const linea = (r) => {
      const queda = cantidad(ctx.idioma, r.stock, r.stock_unidad);
      const alcanza = r.alcance.hasta
        ? t('alcanza hasta el {fecha}', { fecha: fecha(ctx, r.alcance.hasta.fecha) })
        : r.alcance.dosis === 0 ? t('no alcanza para la próxima dosis') : '';
      return `- ${quien(ctx, r)}${r.nombre}: ${[queda, alcanza].filter(Boolean).join(', ')}`;
    };
    const pedir = filas.filter((r) => r.alcance.nivel > 0);
    const resto = filas.filter((r) => r.alcance.nivel === 0);
    const partes = [];
    partes.push(pedir.length ? `${t('Hay que conseguir más{de}:', de(ctx))}\n${pedir.map(linea).join('\n')}` : t('Por ahora no hace falta conseguir medicación{de}.', de(ctx)));
    if (resto.length) partes.push(`${t('De esto todavía hay:')}\n${resto.map(linea).join('\n')}`);
    return { respuesta: partes.join('\n\n') };
  },

  // El campo "Alergias" de cada mascota, más las que se hayan cargado como enfermedad ("Alergia al
  // polen"). Que no haya nada cargado no quiere decir que no tenga: se aclara siempre.
  async alergias(ctx) {
    const { t } = ctx;
    const lista = ctx.mascota ? [ctx.mascota] : vivas(ctx);
    const f = filtro(ctx);
    const [enf] = await pool.query(
      `SELECT e.nombre, e.mascota_id FROM enfermedades e JOIN mascotas m ON m.id = e.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND e.activo = 1
         AND (e.nombre LIKE '%alerg%' OR e.nombre LIKE '%allerg%') ${f.sql}
       ORDER BY e.nombre`,
      [ctx.uid, ...f.params]
    );
    const filas = lista
      .map((m) => ({ nombre: m.nombre, tiene: [m.alergias, ...enf.filter((e) => e.mascota_id === m.id).map((e) => e.nombre)].filter(Boolean) }))
      .filter((x) => x.tiene.length);
    if (!filas.length) {
      return { respuesta: t('No hay alergias cargadas{de}. Si tiene alguna, agregala en su ficha, en "Editar".', de(ctx)) };
    }
    return { respuesta: `${t('Alergias:')}\n${filas.map((x) => `- ${x.nombre}: ${x.tiene.join(', ')}`).join('\n')}` };
  },

  alimento(ctx) {
    const { t } = ctx;
    const lista = ctx.mascota ? [ctx.mascota] : vivas(ctx);
    const con = lista.filter((m) => m.tipo_alimento);
    if (!con.length) return { respuesta: t('No hay alimento cargado{de}.', de(ctx)) };
    return { respuesta: `${t('Alimentación:')}\n${con.map((m) => `- ${m.nombre}: ${m.tipo_alimento}`).join('\n')}` };
  },

  edad(ctx) {
    const { t, p } = ctx;
    const lista = (ctx.mascota ? [ctx.mascota] : vivas(ctx)).filter((m) => m.fecha_nacimiento);
    if (!lista.length) return { respuesta: t('No hay fecha de nacimiento cargada{de}.', de(ctx)) };
    const filas = lista
      .map((m) => ({ ...m, edad: edadAnios(m.fecha_nacimiento, ctx.hoy) }))
      .sort((a, b) => b.edad - a.edad);
    if (ctx.mascota) {
      const m = filas[0];
      const vars = { nombre: m.nombre, fecha: fecha(ctx, m.fecha_nacimiento) };
      return { respuesta: p(m.edad, '{nombre} tiene {n} año (nació el {fecha}).', '{nombre} tiene {n} años (nació el {fecha}).', vars) };
    }
    return {
      respuesta: `${t('Edades:')}\n${filas
        .map((m) => `- ${m.nombre}: ${p(m.edad, '{n} año (nació el {fecha})', '{n} años (nació el {fecha})', { fecha: fecha(ctx, m.fecha_nacimiento) })}`)
        .join('\n')}`,
      grafico: {
        tipo: 'bar',
        titulo: t('Edad por mascota'),
        unidad: t('años'),
        labels: filas.map((m) => m.nombre),
        datos: filas.map((m) => m.edad),
      },
    };
  },

  bajas(ctx) {
    const { t } = ctx;
    const lista = ctx.mascotas.filter((m) => !m.activo || m.fecha_deceso);
    if (!lista.length) return { respuesta: t('No hay mascotas dadas de baja.') };
    return {
      respuesta: `${t('Mascotas dadas de baja:')}\n${lista
        .map(
          (m) =>
            `- ${m.nombre} (${animal(ctx, m.tipo_animal)}): ${
              m.fecha_deceso ? t('falleció el {fecha}', { fecha: fecha(ctx, m.fecha_deceso) }) : t('baja manual')
            }`
        )
        .join('\n')}`,
    };
  },

  async ficha(ctx) {
    const { t, p } = ctx;
    const m = ctx.mascota;
    const lineas = [
      `${m.nombre}: ${animal(ctx, m.tipo_animal)}${
        m.fecha_nacimiento ? `, ${p(edadAnios(m.fecha_nacimiento, ctx.hoy), '{n} año', '{n} años')}` : ''
      }.`,
    ];
    if (m.fecha_deceso) lineas.push(t('Dada de baja por deceso el {fecha}.', { fecha: fecha(ctx, m.fecha_deceso) }));
    else if (!m.activo) lineas.push(t('Está dada de baja.'));
    if (m.peso_kg != null) lineas.push(t('Peso: {peso}.', { peso: kg(ctx, m.peso_kg) }));
    if (m.tipo_alimento) lineas.push(t('Alimento: {alimento}.', { alimento: m.tipo_alimento }));
    if (m.alergias) lineas.push(t('Alergias: {lista}.', { lista: m.alergias }));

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
        ? `${t('Medicaciones ({n}):', { n: meds.length })}\n${meds.slice(0, 5).map((r) => lineaDosis(ctx, r)).join('\n')}`
        : t('Sin medicaciones activas.')
    );
    lineas.push(
      enf.length ? t('Enfermedades activas: {lista}.', { lista: enf.map((e) => e.nombre).join(', ') }) : t('Sin enfermedades activas.')
    );
    lineas.push(
      ints.length
        ? t('Intervenciones: {lista}.', { lista: ints.map((i) => `${i.nombre} (${fecha(ctx, i.fecha)})`).join(', ') })
        : t('Sin intervenciones registradas.')
    );

    const grafico =
      pesos.length > 1
        ? {
            tipo: 'line',
            titulo: t('Evolución de peso de {nombre}', { nombre: m.nombre }),
            unidad: 'kg',
            labels: pesos.map((x) => fecha(ctx, x.fecha)),
            datos: pesos.map((x) => x.peso_kg),
          }
        : graficoDias(ctx, meds, t('Días hasta las próximas dosis de {nombre}', { nombre: m.nombre }));
    return { respuesta: lineas.join('\n'), grafico };
  },

  async resumen(ctx, entendida = true) {
    const { t, p } = ctx;
    const lista = vivas(ctx);
    const prefijo = entendida
      ? ''
      : `${t('No terminé de entender la pregunta, así que te dejo un resumen. Escribí "ayuda" para ver ejemplos.')}\n\n`;
    if (!lista.length) {
      return { respuesta: `${prefijo}${t('Todavía no tenés mascotas cargadas. Dalas de alta desde "Mascotas".')}` };
    }
    const porTipo = {};
    lista.forEach((m) => {
      const tipo = animal(ctx, m.tipo_animal);
      porTipo[tipo] = (porTipo[tipo] || 0) + 1;
    });
    const [[c]] = await pool.query(
      `SELECT
         SUM(md.proxima_fecha BETWEEN ? AND DATE_ADD(?, INTERVAL 7 DAY)) AS semana,
         SUM(md.proxima_fecha < ?) AS atrasadas
       FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL AND md.activo = 1`,
      [ctx.hoy, ctx.hoy, ctx.hoy, ctx.uid]
    );
    const semana = Number(c.semana || 0);
    const atrasadas = Number(c.atrasadas || 0);
    const nombres = lista.map((m) => `${m.nombre} (${animal(ctx, m.tipo_animal)})`).join(', ');
    return {
      respuesta:
        `${prefijo}${p(lista.length, 'Tenés {n} mascota activa: {lista}.', 'Tenés {n} mascotas activas: {lista}.', { lista: nombres })}\n` +
        t('Dosis en los próximos 7 días: {semana}. Atrasadas: {atrasadas}.', { semana, atrasadas }),
      grafico: {
        tipo: 'bar',
        horizontal: true,
        titulo: t('Mascotas por tipo de animal'),
        unidad: t('mascotas'),
        labels: Object.keys(porTipo),
        datos: Object.values(porTipo),
      },
    };
  },
};

// idioma: 'es' | 'en' (el del pedido, req.idioma). La pregunta se entiende en los dos.
// zona: la de la cuenta (usuarios.zona), para saber qué día es hoy.
async function responder(usuarioId, pregunta, idioma = 'es', zona = null) {
  const [mascotas] = await pool.query(
    `SELECT id, nombre, tipo_animal, peso_kg, fecha_nacimiento, fecha_deceso, tipo_alimento, alergias, activo
     FROM mascotas m WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) ORDER BY nombre`,
    [usuarioId]
  );
  const { intencion, mascota, entendida } = detectar(pregunta, mascotas);
  const lengua = normalizarIdioma(idioma) || 'es';
  const t = (texto, vars) => traducir(lengua, texto, vars);
  const p = (n, uno, varios, vars) => t(n === 1 ? uno : varios, { ...vars, n });
  const ctx = { uid: usuarioId, mascota, mascotas, q: normalizar(pregunta), hoy: ahoraDe({ zona }).fecha, idioma: lengua, t, p };
  const salida = await HANDLERS[intencion](ctx, entendida);
  return { intencion, mascota_id: mascota ? mascota.id : null, ...salida };
}

module.exports = { responder };
