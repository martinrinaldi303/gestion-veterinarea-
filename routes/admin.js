const express = require('express');
const pool = require('../db/pool');
const config = require('../config');
const { requireAdmin } = require('../middleware/auth');
const { recursos } = require('../services/servidor');
const { enLinea, olvidar, VENTANA_MINUTOS } = require('../lib/actividad');
const { idValido, noEncontrado } = require('../lib/db');
const { errorValidacion } = require('../lib/campos');
const {
  ROLES,
  ESTADOS,
  normalizarEmail,
  esEmailValido,
  esAdminFijo,
  rolEfectivo,
  validarCambio,
} = require('../lib/cuentas');

const router = express.Router();
router.use('/admin', requireAdmin); // todo /api/admin/* es sólo para administradores

const { admins } = config.cuentas;

// Administradores activos hoy: filas con rol efectivo admin + ADMIN_EMAILS que todavía no entraron.
async function contarAdminsActivos() {
  const [filas] = await pool.query("SELECT email, rol FROM usuarios WHERE estado = 'activo'");
  const conFila = new Set(filas.map((f) => normalizarEmail(f.email)));
  const fijosSinFila = admins.filter((e) => !conFila.has(e)).length;
  return filas.filter((f) => rolEfectivo(f, admins) === 'admin').length + fijosSinFila;
}

// Recursos del servidor + resumen de cuentas (el panel lo pide cada pocos segundos)
router.get('/admin/servidor', async (req, res, next) => {
  try {
    const [rec, [[cuentas]], [[mascotas]]] = await Promise.all([
      recursos(),
      pool.query(
        `SELECT COUNT(*) AS total,
                SUM(estado = 'suspendido') AS suspendidas,
                SUM(google_id IS NULL AND ultimo_ingreso IS NULL) AS pendientes,
                SUM(estado = 'activo' AND aviso_activo = 1) AS conAvisos
         FROM usuarios`
      ),
      pool.query('SELECT COUNT(*) AS c FROM mascotas WHERE activo = 1 AND fecha_deceso IS NULL'),
    ]);
    res.json({
      ...rec,
      cuentas: {
        total: Number(cuentas.total || 0),
        suspendidas: Number(cuentas.suspendidas || 0),
        pendientes: Number(cuentas.pendientes || 0),
        admins: await contarAdminsActivos(),
        enLinea: enLinea().size,
        ventanaMinutos: VENTANA_MINUTOS,
        registroAbierto: config.cuentas.registroAbierto,
      },
      mascotas: mascotas.c,
      // Cuenta de envío de los avisos (se configura en el .env del servidor, no desde la app).
      correo: {
        configurado: config.mail.configurado,
        remitente: config.mail.from,
        cuentasConAvisos: Number(cuentas.conAvisos || 0),
      },
    });
  } catch (e) {
    next(e);
  }
});

// Todas las cuentas. El admin ve cuántas mascotas tiene cada una, nunca sus datos.
router.get('/admin/usuarios', async (req, res, next) => {
  try {
    const [filas] = await pool.query(
      `SELECT u.id, u.email, u.nombre, u.foto_url, u.rol, u.estado, u.sin_cargo, u.ultimo_ingreso, u.creado_en,
              (u.google_id IS NOT NULL OR u.ultimo_ingreso IS NOT NULL) AS ingreso,
              (SELECT COUNT(*) FROM mascotas m
                WHERE m.usuario_id = u.id AND m.activo = 1 AND m.fecha_deceso IS NULL) AS mascotas
       FROM usuarios u
       ORDER BY u.estado = 'suspendido', u.ultimo_ingreso IS NULL, u.ultimo_ingreso DESC, u.email`
    );
    const conectados = enLinea();
    res.json(
      filas.map((f) => ({
        id: f.id,
        email: f.email,
        nombre: f.nombre,
        foto_url: f.foto_url,
        rol: rolEfectivo(f, admins),
        adminFijo: esAdminFijo(f.email, admins),
        estado: f.estado,
        sin_cargo: Boolean(f.sin_cargo),
        pendiente: !f.ingreso,
        ultimo_ingreso: f.ultimo_ingreso,
        creado_en: f.creado_en,
        mascotas: f.mascotas,
        enLinea: conectados.has(f.id),
        vos: f.id === req.user.id,
      }))
    );
  } catch (e) {
    next(e);
  }
});

// Agregar una cuenta por correo. Cuando esa persona entre con Google, ya tiene el rol elegido.
router.post('/admin/usuarios', async (req, res, next) => {
  try {
    const email = normalizarEmail(req.body.email);
    const rol = req.body.rol || 'usuario';
    if (!esEmailValido(email)) throw errorValidacion('Escribí un correo válido.');
    if (!ROLES.includes(rol)) throw errorValidacion('Rol no permitido.');
    const [existe] = await pool.query('SELECT id FROM usuarios WHERE email = ?', [email]);
    if (existe.length) {
      throw errorValidacion('Esa cuenta ya existe: cambiale el rol desde la lista.');
    }
    const [r] = await pool.query('INSERT INTO usuarios (email, rol) VALUES (?, ?)', [email, rol]);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    next(e);
  }
});

// Cambiar rol (usuario/admin), estado (activo/suspendido) o la marca de refugio sin cargo. Nada se borra.
router.put('/admin/usuarios/:id', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const [filas] = id ? await pool.query('SELECT id, email, rol, estado FROM usuarios WHERE id = ?', [id]) : [[]];
    const objetivo = filas[0];
    if (!objetivo) throw noEncontrado('Cuenta no encontrada');

    const cambios = {};
    if (req.body.rol !== undefined) {
      if (!ROLES.includes(req.body.rol)) throw errorValidacion('Rol no permitido.');
      cambios.rol = req.body.rol;
    }
    if (req.body.estado !== undefined) {
      if (!ESTADOS.includes(req.body.estado)) throw errorValidacion('Estado no permitido.');
      cambios.estado = req.body.estado;
    }
    if (req.body.sin_cargo !== undefined) {
      if (typeof req.body.sin_cargo !== 'boolean') throw errorValidacion('Valor no permitido.');
      cambios.sin_cargo = req.body.sin_cargo ? 1 : 0;
    }
    if (!Object.keys(cambios).length) throw errorValidacion('No hay cambios.');

    const problema = validarCambio({
      actorId: req.user.id,
      objetivo,
      cambios,
      admins,
      adminsActivos: await contarAdminsActivos(),
    });
    if (problema) throw errorValidacion(problema);

    const cols = Object.keys(cambios);
    await pool.query(
      `UPDATE usuarios SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...cols.map((c) => cambios[c]), id]
    );
    if (cambios.estado === 'suspendido') olvidar(id); // su sesión deja de valer en el próximo pedido
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
