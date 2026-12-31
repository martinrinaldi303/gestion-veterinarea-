// Utilidades compartidas por app.html e historial.html (window.UI):
// API, tema claro/oscuro, formato, íconos, modales, menús, avisos y la carcasa
// (barra lateral + barra superior). Necesita /js/fechas.js (window.Fechas) cargado antes.
(function () {
  'use strict';

  const Estado = { usuario: null, salud: null, mascotas: null };
  // Idioma de la página y t() (services/idiomas.js, cargado antes como /js/idiomas.js).
  const { idioma, t } = Idiomas;

  // ---------------------------------------------------------------- formato
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

  const fecha = (iso) => Idiomas.fechaCorta(idioma, iso);
  const fechaLarga = (iso) => Idiomas.fechaLarga(idioma, iso);

  // zona: la del dueño de la mascota (viene en cada medicación); sin ella, la de la página.
  function diasHasta(iso, zona) {
    return iso ? Fechas.diasEntre(Fechas.hoyISO(undefined, zona), String(iso).slice(0, 10)) : null;
  }

  function relativo(d) {
    if (d == null) return '';
    if (d === 0) return t('hoy');
    if (d === 1) return t('mañana');
    if (d === -1) return t('ayer');
    return d > 0 ? t('en {n} días', { n: d }) : t('hace {n} días', { n: -d });
  }

  function edadTexto(nac) {
    if (!nac) return null;
    const hoy = Fechas.hoyISO();
    const anios = Fechas.edadAnios(nac, hoy);
    if (anios == null) return null;
    if (anios >= 1) return anios === 1 ? t('1 año') : t('{n} años', { n: anios });
    const [ny, nm, nd] = nac.split('-').map(Number);
    const [hy, hm, hd] = hoy.split('-').map(Number);
    const meses = Math.max((hy - ny) * 12 + (hm - nm) - (hd < nd ? 1 : 0), 0);
    return meses === 1 ? t('1 mes') : t('{n} meses', { n: meses });
  }

  const numero = (n) => Idiomas.numero(idioma, n);
  // Cantidad con su palabra: plural(3, '{n} registro', '{n} registros') -> '3 registros' (o 'records').
  const plural = (n, uno, varios) => t(n === 1 ? uno : varios, { n });
  const kg = (n) => (n == null ? '—' : `${numero(n)} kg`);

  const TIPOS = {
    antiparasitario: 'Antiparasitario', vacuna: 'Vacuna', tratamiento: 'Tratamiento', otro: 'Otro',
    castracion: 'Castración', cirugia: 'Cirugía', activa: 'Activa', tratada: 'Tratada', cronica: 'Crónica',
  };
  const tipoLegible = (tipo) => (TIPOS[tipo] ? t(TIPOS[tipo]) : tipo);

  const ICONO_TIPO = {
    antiparasitario: 'pest_control', vacuna: 'vaccines', tratamiento: 'medication',
    otro: 'medication_liquid', castracion: 'content_cut', cirugia: 'surgical',
  };

  function normalizar(t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  }

  // ---------------------------------------------------------------- piezas de HTML
  function icono(nombre, clase = '', tam) {
    const estilo = tam ? ` style="font-size:${tam}px"` : '';
    return `<span translate="no" class="material-symbols-outlined ${clase}"${estilo} aria-hidden="true">${nombre}</span>`;
  }

  function insignia(texto, clase = 'neutra', ic) {
    return `<span class="insignia insignia-${clase}">${ic ? icono(ic) : ''}${esc(texto)}</span>`;
  }

  // Estado de una próxima dosis: siempre ícono + texto (nunca sólo color).
  const minutosDe = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

  // hora: la de la próxima dosis si es cada N horas (con la hora de esta PC se ve si ya pasó y
  // por cuánto: "Atrasada 3 h" aunque haya sido ayer a la noche).
  function estadoDosis(proxima, hora, zona) {
    const d = diasHasta(proxima, zona);
    if (d == null) return { clase: 'neutra', texto: t('Sin próxima fecha'), icono: 'remove', dias: null, atrasada: false };
    if (hora && (d === 0 || d === -1)) {
      const tarde = minutosDe(Fechas.horaActual(undefined, zona)) - (minutosDe(hora) + d * 1440);
      if (tarde < 0) return { clase: 'aviso', texto: t('Hoy {hora}', { hora }), icono: 'schedule', dias: d, atrasada: false };
      if (tarde < 1440) {
        const texto = tarde < 60 ? t('Atrasada {n} min', { n: tarde }) : t('Atrasada {n} h', { n: Math.floor(tarde / 60) });
        return { clase: 'critico', texto, icono: 'error', dias: d, atrasada: true };
      }
    }
    if (hora && d === 1) return { clase: 'aviso', texto: t('Mañana {hora}', { hora }), icono: 'schedule', dias: d, atrasada: false };
    if (d < 0) return { clase: 'critico', texto: d === -1 ? t('Atrasada 1 día') : t('Atrasada {n} días', { n: -d }), icono: 'error', dias: d, atrasada: true };
    if (d === 0) return { clase: 'aviso', texto: t('Hoy'), icono: 'schedule', dias: d, atrasada: false };
    if (d <= 7) return { clase: 'aviso', texto: d === 1 ? t('Mañana') : t('En {n} días', { n: d }), icono: 'schedule', dias: d, atrasada: false };
    return { clase: 'ok', texto: t('En {n} días', { n: d }), icono: 'event_upcoming', dias: d, atrasada: false };
  }
  const insigniaDosis = (proxima, hora, zona) => {
    const e = estadoDosis(proxima, hora, zona);
    return insignia(e.texto, e.clase, e.icono);
  };

  // '15/11/2026' o '15/11/2026 13:00' (la hora sólo la tienen las medicaciones cada N horas).
  const fechaYHora = (iso, hora) => (iso ? `${fecha(iso)}${hora ? ` ${hora}` : ''}` : '—');

  function avatarMascota(m, clases = 'w-12 h-12') {
    if (m.foto_url) {
      return `<img src="${esc(m.foto_url)}" alt="${esc(t('Foto de {nombre}', { nombre: m.nombre }))}" loading="lazy" class="${clases} rounded-xl object-cover shrink-0 bg-surface-container-high">`;
    }
    return `<div class="${clases} rounded-xl shrink-0 grid place-items-center bg-primary/10 text-primary" aria-hidden="true">${icono('pets')}</div>`;
  }

  function cargando(texto = t('Cargando...')) {
    return `<div class="flex items-center justify-center gap-2 py-16 text-on-surface-variant text-body-md">${icono('progress_activity', 'girando')}${esc(texto)}</div>`;
  }

  function estadoVacio({ icono: ic = 'inbox', titulo, texto = '', accion = '' }) {
    return `<div class="flex flex-col items-center text-center gap-2 py-10 px-4">
      <div class="w-12 h-12 rounded-xl grid place-items-center bg-surface-container-high text-on-surface-variant">${icono(ic, '', 24)}</div>
      <p class="text-headline-md mt-1">${esc(titulo)}</p>
      ${texto ? `<p class="text-body-md text-on-surface-variant max-w-md">${texto}</p>` : ''}
      ${accion ? `<div class="mt-3 flex flex-wrap justify-center gap-2">${accion}</div>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- API
  class ErrorApi extends Error {
    constructor(mensaje, status, datos) {
      super(mensaje);
      this.status = status;
      this.datos = datos || {};
    }
  }

  async function api(url, { metodo = 'GET', cuerpo, archivo } = {}) {
    const opciones = { method: metodo, headers: { 'X-Idioma': idioma }, credentials: 'same-origin' };
    if (archivo) {
      const fd = new FormData();
      fd.append('archivo', archivo);
      opciones.body = fd;
    } else if (cuerpo !== undefined) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }
    let r;
    try {
      r = await fetch(url, opciones);
    } catch (e) {
      throw new ErrorApi(t('No se pudo conectar con el servidor. Verificá que esté corriendo.'), 0);
    }
    if (r.status === 401) {
      location.href = '/';
      throw new ErrorApi(t('La sesión venció.'), 401);
    }
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = datos.detalle ? `${datos.error} ${datos.detalle}` : datos.error || t('Error del servidor.');
      throw new ErrorApi(msg, r.status, datos);
    }
    return datos;
  }

  // ---------------------------------------------------------------- tema
  const esOscuro = () => document.documentElement.classList.contains('dark');

  function ponerTema(oscuro, guardar = true) {
    document.documentElement.classList.toggle('dark', oscuro);
    if (guardar) {
      try {
        localStorage.setItem('tema', oscuro ? 'oscuro' : 'claro');
      } catch (e) { /* almacenamiento bloqueado: sólo dura esta visita */ }
    }
    pintarBotonTema();
    window.dispatchEvent(new CustomEvent('tema-cambiado'));
  }

  function pintarBotonTema() {
    // Color de la barra del navegador en el celular, según el tema.
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = esOscuro() ? '#161d1b' : '#ffffff';
    document.querySelectorAll('[data-tema]').forEach((b) => {
      const oscuro = esOscuro();
      b.innerHTML = icono(oscuro ? 'light_mode' : 'dark_mode');
      b.setAttribute('aria-label', oscuro ? t('Cambiar a modo claro') : t('Cambiar a modo oscuro'));
      b.title = b.getAttribute('aria-label');
    });
  }

  // Si el usuario nunca eligió, el tema sigue al del sistema operativo.
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    let elegido = null;
    try {
      elegido = localStorage.getItem('tema');
    } catch (err) { /* sin almacenamiento */ }
    if (!elegido) ponerTema(e.matches, false);
  });

  function activarBotonesTema(raiz = document) {
    raiz.querySelectorAll('[data-tema]').forEach((b) => {
      b.addEventListener('click', () => ponerTema(!esOscuro()));
    });
    pintarBotonTema();
  }

  // ---------------------------------------------------------------- avisos flotantes
  function avisar(texto, tipo = 'ok') {
    let capa = document.getElementById('capa-avisos');
    if (!capa) {
      capa = document.createElement('div');
      capa.id = 'capa-avisos';
      capa.className = 'fixed bottom-4 right-4 left-4 sm:left-auto z-[70] flex flex-col items-end gap-2 no-imprimir';
      capa.setAttribute('aria-live', 'polite');
      document.body.appendChild(capa);
    }
    const el = document.createElement('div');
    el.className = 'aviso-flotante';
    const ic = { ok: 'check_circle', error: 'error', info: 'info' }[tipo] || 'info';
    el.innerHTML = `${icono(ic, '', 18)}<span>${esc(texto)}</span>`;
    capa.appendChild(el);
    setTimeout(() => el.remove(), tipo === 'error' ? 7000 : 4500);
  }

  // ---------------------------------------------------------------- modales
  function abrirModal({ titulo, subtitulo = '', cuerpo, ancho = false, alCerrar }) {
    const fondo = document.createElement('div');
    fondo.className = 'modal-fondo';
    fondo.innerHTML = `
      <div class="modal-caja ${ancho ? 'ancho' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-titulo">
        <div class="flex items-start justify-between gap-3 px-5 pt-5">
          <div class="min-w-0">
            <h2 id="modal-titulo" class="text-headline-md">${esc(titulo)}</h2>
            ${subtitulo ? `<p class="text-body-md text-on-surface-variant mt-1">${subtitulo}</p>` : ''}
          </div>
          <button type="button" class="btn btn-fantasma btn-sm btn-icono" data-cerrar aria-label="${t('Cerrar')}">${icono('close')}</button>
        </div>
        <div class="px-5 pb-5 pt-4" data-cuerpo>${cuerpo}</div>
      </div>`;
    const anterior = document.activeElement;
    document.body.appendChild(fondo);
    document.body.style.overflow = 'hidden';

    let cerrado = false;
    function cerrar() {
      if (cerrado) return;
      cerrado = true;
      fondo.remove();
      document.removeEventListener('keydown', tecla);
      if (!document.querySelector('.modal-fondo')) document.body.style.overflow = '';
      if (anterior && anterior.focus) anterior.focus();
      if (alCerrar) alCerrar();
    }
    function tecla(e) {
      const modales = document.querySelectorAll('.modal-fondo');
      if (e.key === 'Escape' && modales[modales.length - 1] === fondo) cerrar();
    }
    fondo.addEventListener('mousedown', (e) => {
      if (e.target === fondo) cerrar();
    });
    fondo.querySelector('[data-cerrar]').addEventListener('click', cerrar);
    document.addEventListener('keydown', tecla);
    setTimeout(() => {
      const f = fondo.querySelector('[data-cuerpo] input:not([type=hidden]), [data-cuerpo] select, [data-cuerpo] textarea');
      if (f) f.focus();
    }, 30);
    return { fondo, cuerpo: fondo.querySelector('[data-cuerpo]'), cerrar };
  }

  function confirmar({ titulo, texto, aceptar = t('Confirmar'), peligro = false }) {
    return new Promise((resolve) => {
      const m = abrirModal({
        titulo,
        cuerpo: `<p class="text-body-md text-on-surface-variant">${texto}</p>
          <div class="flex justify-end gap-2 mt-6">
            <button type="button" class="btn btn-secundario" data-no>${t('Cancelar')}</button>
            <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-si>${esc(aceptar)}</button>
          </div>`,
        alCerrar: () => resolve(false),
      });
      m.cuerpo.querySelector('[data-no]').addEventListener('click', m.cerrar);
      const si = m.cuerpo.querySelector('[data-si]');
      si.addEventListener('click', () => {
        resolve(true);
        m.cerrar();
      });
      si.focus();
    });
  }

  // campos: [{ nombre, etiqueta, tipo: text|date|number|select|textarea, requerido, opciones: [[valor, texto]],
  //            ayuda, ancho: 'completo', attrs, placeholder }]
  function htmlCampo(c, valor) {
    const id = `f-${c.nombre}`;
    const v = valor == null ? '' : valor;
    const req = c.requerido ? 'required' : '';
    let control;
    if (c.tipo === 'select') {
      control = `<select id="${id}" name="${c.nombre}" class="entrada" ${req} ${c.attrs || ''}>${c.opciones
        .map(([val, txt]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(txt)}</option>`)
        .join('')}</select>`;
    } else if (c.tipo === 'textarea') {
      control = `<textarea id="${id}" name="${c.nombre}" class="entrada" ${req} placeholder="${esc(c.placeholder || '')}" ${c.attrs || ''}>${esc(v)}</textarea>`;
    } else {
      control = `<input id="${id}" name="${c.nombre}" type="${c.tipo || 'text'}" class="entrada" value="${esc(v)}" ${req} placeholder="${esc(c.placeholder || '')}" ${c.attrs || ''}>`;
    }
    return `<div class="campo ${c.ancho === 'completo' ? 'sm:col-span-2' : ''}">
      <label for="${id}">${esc(c.etiqueta)}${c.requerido ? ' <span class="text-error">*</span>' : ''}</label>
      ${control}
      ${c.ayuda ? `<p class="ayuda" data-ayuda="${c.nombre}">${c.ayuda}</p>` : ''}
    </div>`;
  }

  function mostrarErrorForm(form, texto) {
    const el = form.querySelector('[data-error]');
    el.className = 'flex items-start gap-2 rounded-lg px-3 py-2 text-body-md bg-error/10 text-error';
    el.innerHTML = `${icono('error', '', 18)}<span>${esc(texto)}</span>`;
    el.scrollIntoView({ block: 'nearest' });
  }

  // extra: HTML que va debajo de los campos (p. ej. el contenedor de editorMedicaciones,
  // que se arma en alMontar). Sus controles no entran en `datos`.
  function formularioModal({ titulo, subtitulo, campos, valores = {}, enviar = t('Guardar'), alEnviar, alMontar, alCerrar, ancho, extra = '' }) {
    const m = abrirModal({
      titulo,
      subtitulo,
      ancho,
      alCerrar,
      cuerpo: `<form novalidate class="flex flex-col gap-4">
        <div data-error hidden></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${campos.map((c) => htmlCampo(c, valores[c.nombre])).join('')}</div>
        ${extra}
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" class="btn btn-secundario" data-cancelar>${t('Cancelar')}</button>
          <button type="submit" class="btn btn-primario">${esc(enviar)}</button>
        </div>
      </form>`,
    });
    const form = m.cuerpo.querySelector('form');
    form.querySelector('[data-cancelar]').addEventListener('click', m.cerrar);
    if (alMontar) alMontar(form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const faltan = campos.filter((c) => c.requerido && !String(form.elements[c.nombre].value).trim());
      if (faltan.length) {
        mostrarErrorForm(form, t('Completá: {campos}.', { campos: faltan.map((c) => c.etiqueta).join(', ') }));
        form.elements[faltan[0].nombre].focus();
        return;
      }
      const datos = {};
      campos.forEach((c) => (datos[c.nombre] = form.elements[c.nombre].value));
      const boton = form.querySelector('[type=submit]');
      boton.disabled = true;
      try {
        await alEnviar(datos, form);
        m.cerrar();
      } catch (err) {
        mostrarErrorForm(form, err.message);
      } finally {
        boton.disabled = false;
      }
    });
    return m;
  }

  // ---------------------------------------------------------------- varias medicaciones
  // Editor de una lista de medicaciones: el alta guiada y el alta de una enfermedad o una
  // intervención con todo lo que se le indicó. `lista` es el estado y se modifica en el lugar.
  // Al escribir no se repinta (no se pierde el foco); al agregar o quitar se repinta sólo `cont`.
  const OPC_TIPO_MED = [['antiparasitario', t('Antiparasitario')], ['vacuna', t('Vacuna')], ['tratamiento', t('Tratamiento')], ['otro', t('Otro')]];
  const OPC_UNIDAD_MED = [['horas', t('horas')], ['dias', t('días')], ['semanas', t('semanas')], ['meses', t('meses')], ['anios', t('años')]];
  let editoresMed = 0;

  // Próxima dosis calculada con la misma regla que el servidor (services/fechas.js): desde la
  // última aplicación (y su hora, si es cada N horas).
  // Un solo <span> de texto: el contenedor es flex y si no cada pedazo queda en su columna.
  function textoProximaDosis(md) {
    const p = Fechas.proximaDosis(md.fecha_aplicacion, md.hora_aplicacion, md.frecuencia_valor, md.frecuencia_unidad);
    if (p) {
      const d = Fechas.diasEntre(Fechas.hoyISO(), p.fecha);
      const vars = { fecha: `<strong class="num">${fechaYHora(p.fecha, p.hora)}</strong>`, cuando: relativo(d) };
      return `${icono('event', '', 16)}<span>${p.hora
        ? t('Próxima dosis: {fecha} ({cuando}). Te avisamos por correo a esa hora.', vars)
        : t('Próxima dosis: {fecha} ({cuando}). Te avisamos por correo.', vars)}</span>`;
    }
    if (md.frecuencia_valor && Fechas.esPorHoras(md.frecuencia_unidad)) {
      return `${icono('info', '', 16)}<span>${t('Completá la fecha y la hora de la última aplicación: la próxima dosis se cuenta desde ahí.')}</span>`;
    }
    if (md.frecuencia_valor) return `${icono('info', '', 16)}<span>${t('Completá la fecha de la última aplicación para calcular la próxima dosis.')}</span>`;
    return `${icono('info', '', 16)}<span>${t('Sin frecuencia: no se programa la próxima dosis.')}</span>`;
  }

  // opciones: nueva (valores iniciales de cada una), agregar (texto del botón; null = sin botón),
  // vacio (texto sin ninguna), placeholder (del nombre), anidado (dentro de otro panel).
  function editorMedicaciones(cont, lista, opciones = {}) {
    const { nueva = {}, agregar = t('Agregar medicación'), vacio = '', placeholder = t('Ej.: Bravecto, Nobivac'), anidado = false } = opciones;
    const uid = `med${++editoresMed}`;

    function item(md, i) {
      const campo = (c, v) =>
        htmlCampo({ ...c, nombre: `${uid}-${c.nombre}-${i}`, attrs: `data-i="${i}" data-campo="${c.nombre}" ${c.attrs || ''}` }, v);
      return `<div class="${anidado ? 'rounded-lg border border-borde bg-surface-container-lowest' : 'panel-suave'} p-3 sm:p-4 flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <span class="etiqueta">${t('Medicación {n}', { n: i + 1 })}</span>
          <button type="button" class="btn btn-fantasma btn-sm btn-icono" data-quitar-md="${i}" aria-label="${t('Quitar medicación {n}', { n: i + 1 })}">${icono('delete')}</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${campo({ nombre: 'tipo', etiqueta: t('Tipo'), tipo: 'select', opciones: OPC_TIPO_MED }, md.tipo)}
          ${campo({ nombre: 'nombre', etiqueta: t('Nombre'), requerido: true, placeholder, attrs: 'maxlength="160"' }, md.nombre)}
          ${campo({ nombre: 'dosis', etiqueta: t('Dosis'), placeholder: t('Ej.: 1 comprimido, 5 gotas'), attrs: 'maxlength="120"' }, md.dosis)}
          <div class="campo">
            <label for="${uid}-frec-${i}">${t('Cada cuánto')}</label>
            <div class="flex gap-2">
              <input id="${uid}-frec-${i}" type="number" min="1" max="999" step="1" inputmode="numeric" class="entrada w-24" value="${esc(md.frecuencia_valor)}" data-i="${i}" data-campo="frecuencia_valor" aria-label="${t('Cantidad')}">
              <select class="entrada flex-1" data-i="${i}" data-campo="frecuencia_unidad" aria-label="${t('Unidad')}">${OPC_UNIDAD_MED.map(([v, txt]) => `<option value="${v}" ${v === md.frecuencia_unidad ? 'selected' : ''}>${txt}</option>`).join('')}</select>
            </div>
          </div>
          <div class="campo">
            <div class="flex items-center justify-between gap-2">
              <label for="${uid}-ult-${i}" class="rotulo">${t('Última aplicación')} <span class="text-error">*</span></label>
              <button type="button" class="btn btn-fantasma btn-sm -my-1" data-ahora-md="${i}" title="${t('Poner la fecha y la hora de ahora')}">${icono('schedule', '', 16)}${t('Ahora')}</button>
            </div>
            <div class="flex gap-2">
              <input id="${uid}-ult-${i}" type="date" class="entrada flex-1 min-w-0" value="${esc(md.fecha_aplicacion)}" max="${Fechas.hoyISO()}" required data-i="${i}" data-campo="fecha_aplicacion">
              <div class="w-[8.75rem] shrink-0" data-hora-de="${i}" ${Fechas.esPorHoras(md.frecuencia_unidad) ? '' : 'hidden'}>
                <input type="time" class="entrada" value="${esc(md.hora_aplicacion)}" data-i="${i}" data-campo="hora_aplicacion" aria-label="${t('Hora de la última aplicación')}">
              </div>
            </div>
          </div>
          <p class="sm:self-end flex items-start gap-1.5 text-body-sm text-on-surface-variant pb-2" data-prox="${i}">${textoProximaDosis(md)}</p>
        </div>
      </div>`;
    }

    function pintar() {
      const cuerpo = lista.length
        ? lista.map(item).join('')
        : vacio
          ? `<p class="text-body-md text-on-surface-variant">${vacio}</p>`
          : '';
      cont.innerHTML = `<div class="flex flex-col gap-3">${cuerpo}${
        agregar ? `<div><button type="button" class="btn btn-secundario btn-sm" data-agregar-md>${icono('add')}${esc(agregar)}</button></div>` : ''
      }</div>`;
    }

    // Agrega una (con los valores de una plantilla, si vienen) y deja el nombre listo para escribir.
    function sumar(valores = {}) {
      // Sin fecha por defecto: el reloj de la próxima dosis cuenta desde la última aplicación real,
      // no desde el día en que se carga (para hoy está el botón "Ahora").
      lista.push({ tipo: 'tratamiento', nombre: '', dosis: '', frecuencia_valor: '', frecuencia_unidad: 'dias', fecha_aplicacion: '', hora_aplicacion: '', ...nueva, ...valores });
      pintar();
      const nombre = cont.querySelector(`[data-i="${lista.length - 1}"][data-campo="nombre"]`);
      if (nombre) {
        nombre.focus();
        nombre.select();
      }
    }

    function actualizar(e) {
      const el = e.target.closest('[data-campo]');
      if (!el || !cont.contains(el)) return;
      const i = Number(el.dataset.i);
      lista[i][el.dataset.campo] = el.value;
      if (el.dataset.campo === 'frecuencia_unidad') {
        cont.querySelector(`[data-hora-de="${i}"]`).hidden = !Fechas.esPorHoras(el.value);
      }
      const prox = cont.querySelector(`[data-prox="${i}"]`);
      if (prox) prox.innerHTML = textoProximaDosis(lista[i]);
    }
    cont.addEventListener('input', actualizar);
    cont.addEventListener('change', actualizar);
    cont.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !cont.contains(b)) return;
      if (b.dataset.quitarMd !== undefined) {
        lista.splice(Number(b.dataset.quitarMd), 1);
        pintar();
      } else if ('agregarMd' in b.dataset) sumar();
      else if (b.dataset.ahoraMd !== undefined) {
        const i = Number(b.dataset.ahoraMd);
        const valores = { fecha_aplicacion: Fechas.hoyISO(), hora_aplicacion: Fechas.horaActual() };
        Object.entries(valores).forEach(([campo, v]) => {
          lista[i][campo] = v;
          cont.querySelector(`[data-i="${i}"][data-campo="${campo}"]`).value = v;
        });
        cont.querySelector(`[data-prox="${i}"]`).innerHTML = textoProximaDosis(lista[i]);
      }
    });

    pintar();
    return { sumar, pintar };
  }

  // Mensaje del primer problema de la lista (o null). prefijo: "Medicación" o
  // "Enfermedad 1, medicación", para que salga "Enfermedad 1, medicación 2: falta el nombre."
  // prefijo ya traducido: t('Medicación') o t('Enfermedad {n}, medicación', { n }).
  function validarMedicaciones(lista, prefijo = t('Medicación')) {
    for (let i = 0; i < lista.length; i++) {
      const md = lista[i];
      const p = `${prefijo} ${i + 1}`;
      if (!String(md.nombre || '').trim()) return t('{p}: falta el nombre.', { p });
      if (!md.fecha_aplicacion) return t('{p}: falta la última aplicación.', { p });
      if (md.frecuencia_valor && Fechas.esPorHoras(md.frecuencia_unidad) && !md.hora_aplicacion) {
        return t('{p}: falta la hora de la última aplicación (la próxima dosis se cuenta desde ahí).', { p });
      }
      if (md.frecuencia_valor && !(Number(md.frecuencia_valor) >= 1 && Number.isInteger(Number(md.frecuencia_valor)))) {
        return t('{p}: "cada cuánto" tiene que ser un número entero.', { p });
      }
    }
    return null;
  }

  // Lo que espera la API: sin cantidad, la unidad va vacía (si no, el servidor la rechaza).
  function medicacionesParaEnviar(lista) {
    return lista.map((md) => ({
      tipo: md.tipo,
      nombre: md.nombre,
      dosis: md.dosis,
      frecuencia_valor: md.frecuencia_valor,
      frecuencia_unidad: md.frecuencia_valor ? md.frecuencia_unidad : '',
      fecha_aplicacion: md.fecha_aplicacion,
      hora_aplicacion: md.frecuencia_valor && Fechas.esPorHoras(md.frecuencia_unidad) ? md.hora_aplicacion : '',
    }));
  }

  // ---------------------------------------------------------------- menús desplegables
  function cerrarMenus() {
    document.querySelectorAll('.menu-flotante[data-menu]').forEach((menu) => {
      document.removeEventListener('mousedown', menu._fuera);
      document.removeEventListener('keydown', menu._tecla);
      if (menu._boton) menu._boton.setAttribute('aria-expanded', 'false');
      menu.remove();
    });
  }

  // opciones: [{ texto, icono, accion, peligro }] o '-' para un separador
  // traducible: false marca el menú para que el traductor de Chrome no lo toque (el de idiomas: si no,
  // "English" se traduce a "Español" y las dos opciones dicen lo mismo).
  function abrirMenu(boton, opciones, { traducible = true } = {}) {
    const yaAbierto = boton.getAttribute('aria-expanded') === 'true';
    cerrarMenus();
    if (yaAbierto) return;
    const menu = document.createElement('div');
    menu.className = 'menu-flotante';
    menu.dataset.menu = '';
    menu.setAttribute('role', 'menu');
    if (!traducible) menu.setAttribute('translate', 'no');
    menu.innerHTML = opciones
      .map((o, i) =>
        o === '-'
          ? '<div class="my-1 h-px bg-borde" role="separator"></div>'
          : `<button type="button" role="menuitem" class="menu-opcion ${o.peligro ? 'peligro' : ''}" data-i="${i}">${icono(o.icono)}${esc(o.texto)}</button>`
      )
      .join('');
    document.body.appendChild(menu);
    const r = boton.getBoundingClientRect();
    const izquierda = Math.max(8, Math.min(r.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8));
    menu.style.left = `${izquierda + window.scrollX}px`;
    // Si no entra debajo del botón (cerca del borde inferior), se abre hacia arriba.
    const alto = menu.offsetHeight;
    const arriba = r.bottom + 6 + alto > window.innerHeight - 8 && r.top - 6 - alto > 8;
    menu.style.top = `${(arriba ? r.top - 6 - alto : r.bottom + 6) + window.scrollY}px`;
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      cerrarMenus();
      opciones[b.dataset.i].accion();
    });
    menu._boton = boton;
    menu._fuera = (e) => {
      if (!menu.contains(e.target) && !boton.contains(e.target)) cerrarMenus();
    };
    menu._tecla = (e) => {
      if (e.key === 'Escape') {
        cerrarMenus();
        boton.focus();
      }
    };
    boton.setAttribute('aria-expanded', 'true');
    setTimeout(() => document.addEventListener('mousedown', menu._fuera), 0);
    document.addEventListener('keydown', menu._tecla);
    const primero = menu.querySelector('button');
    if (primero) primero.focus();
  }

  // ---------------------------------------------------------------- carcasa
  const NAV = [
    { id: 'dashboard', texto: t('Dashboard'), icono: 'dashboard', href: '/app.html#dashboard' },
    { id: 'mascotas', texto: t('Mascotas'), icono: 'pets', href: '/app.html#mascotas' },
    { id: 'historial', texto: t('Historial sanitario'), icono: 'vital_signs', href: null },
    { id: 'medicacion', texto: t('Medicación y vacunas'), icono: 'vaccines', href: '/app.html#medicacion' },
    { id: 'asistente', texto: t('Asistente'), icono: 'forum', href: '/app.html#asistente' },
    // Se muestra sólo si la cuenta es admin (pintarUsuario). El servidor igual lo valida.
    { id: 'admin', texto: t('Administración'), icono: 'admin_panel_settings', href: '/app.html#admin', soloAdmin: true },
  ];

  function recordarMascota(id) {
    try {
      localStorage.setItem('ultimaMascota', String(id));
    } catch (e) { /* sin almacenamiento */ }
  }

  function hrefHistorial() {
    let id = null;
    try {
      id = localStorage.getItem('ultimaMascota');
    } catch (e) { /* sin almacenamiento */ }
    return id ? `/historial.html?id=${encodeURIComponent(id)}` : '/app.html#mascotas';
  }

  function marcarNav(activo) {
    document.querySelectorAll('[data-nav]').forEach((a) => {
      if (a.dataset.nav === activo) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
      if (a.dataset.nav === 'historial') a.href = hrefHistorial();
    });
  }

  function montarCarcasa(activo) {
    const lateral = document.getElementById('carcasa-lateral');
    lateral.innerHTML = `
      <div data-velo class="fixed inset-0 z-40 bg-black/40 lg:hidden no-imprimir" hidden></div>
      <aside data-panel class="fixed inset-y-0 left-0 z-50 w-64 -translate-x-full lg:translate-x-0 transition-transform duration-200 bg-surface-container-lowest border-r border-borde flex flex-col justify-between no-imprimir" aria-label="${t('Navegación')}">
        <div class="flex flex-col min-h-0">
          <a href="/app.html#dashboard" class="h-16 px-4 flex items-center gap-2.5 border-b border-borde no-underline shrink-0">
            <span class="w-8 h-8 rounded-lg bg-primary text-on-primary grid place-items-center">${icono('pets', '', 18)}</span>
            <span class="flex flex-col leading-none">
              <span class="text-headline-md">Mi Fauna</span>
              <span class="etiqueta mt-1">${t('Salud de tus mascotas')}</span>
            </span>
          </a>
          <nav class="p-3 flex flex-col gap-1 overflow-y-auto">
            <p class="etiqueta px-3 pt-1 pb-2">${t('Mis mascotas')}</p>
            ${NAV.map((n) => `<a class="nav-item foco" data-nav="${n.id}" href="${n.href || hrefHistorial()}" ${n.soloAdmin ? 'hidden' : ''}>${icono(n.icono)}<span>${n.texto}</span></a>`).join('')}
            <div class="mt-2 pt-2 border-t border-borde hidden md:block">
              <button type="button" class="nav-item foco w-full" data-abrir-celular>${icono('smartphone')}<span>${t('Abrir en el celular')}</span></button>
            </div>
            <div class="mt-2 pt-2 border-t border-borde" data-bloque-instalar hidden>
              <button type="button" class="nav-item foco w-full" data-instalar-app>${icono('install_mobile')}<span>${t('Instalar la app')}</span></button>
            </div>
            <a class="nav-item foco" href="/ayuda.html">${icono('help')}<span>${t('Cómo se usa')}</span></a>
          </nav>
        </div>
        <div class="m-3 p-3 rounded-xl bg-surface-container-low flex flex-col gap-2" data-estado-mail></div>
      </aside>`;

    const superior = document.getElementById('carcasa-superior');
    superior.innerHTML = `
      <div class="h-16 px-4 sm:px-6 lg:px-8 flex items-center gap-3 bg-surface-container-lowest/90 backdrop-blur border-b border-borde no-imprimir">
        <button type="button" class="btn btn-fantasma btn-icono lg:hidden" data-abrir-nav aria-label="${t('Abrir menú')}">${icono('menu')}</button>
        <div class="relative flex-1 min-w-0 max-w-md" data-buscador>
          <span translate="no" class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none" aria-hidden="true">search</span>
          <input type="search" class="entrada bg-surface-container-low" style="padding-left:2.5rem" placeholder="${t('Buscar mascota...')}" aria-label="${t('Buscar mascota')}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="resultados-busqueda">
          <div id="resultados-busqueda" class="menu-flotante left-0 right-0 top-full mt-1.5" role="listbox" hidden></div>
        </div>
        <div class="flex items-center gap-1 sm:gap-2 ml-auto">
          <button type="button" class="btn btn-secundario hidden md:inline-flex" data-notificar title="${t('Revisar ahora qué dosis vencen y mandar los avisos')}">${icono('outgoing_mail')}<span>${t('Notificar')}</span></button>
          ${botonIdioma()}
          <button type="button" class="btn btn-fantasma btn-icono" data-tema></button>
          <div class="h-6 w-px bg-borde mx-1 hidden sm:block"></div>
          <div class="flex items-center gap-2 min-w-0" data-usuario></div>
          <button type="button" class="btn btn-fantasma btn-icono" data-salir aria-label="${t('Cerrar sesión')}" title="${t('Cerrar sesión')}">${icono('logout')}</button>
        </div>
      </div>`;

    // Menú lateral en celular
    const panel = lateral.querySelector('[data-panel]');
    const velo = lateral.querySelector('[data-velo]');
    const abrirNav = (abrir) => {
      panel.classList.toggle('-translate-x-full', !abrir);
      velo.hidden = !abrir;
    };
    superior.querySelector('[data-abrir-nav]').addEventListener('click', () => abrirNav(true));
    velo.addEventListener('click', () => abrirNav(false));
    panel.addEventListener('click', (e) => {
      if (e.target.closest('a')) abrirNav(false);
    });
    lateral.querySelector('[data-abrir-celular]').addEventListener('click', abrirEnCelular);
    lateral.querySelector('[data-instalar-app]').addEventListener('click', instalarApp);
    mostrarInstalar();

    superior.querySelector('[data-salir]').addEventListener('click', async () => {
      await fetch('/auth/logout', { method: 'POST' }).catch(() => {});
      location.href = '/';
    });
    superior.querySelector('[data-notificar]').addEventListener('click', notificarAhora);
    activarBotonesTema(superior);
    activarBotonesIdioma(superior);
    activarBuscador(superior.querySelector('[data-buscador]'));
    marcarNav(activo);
  }

  function pintarUsuario(u) {
    const cont = document.querySelector('[data-usuario]');
    if (!cont || !u) return;
    const nombre = u.nombre || u.email;
    const iniciales = nombre.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    const avatar = u.foto_url
      ? `<img src="${esc(u.foto_url)}" alt="" class="w-8 h-8 rounded-full object-cover ring-2 ring-primary-fixed" referrerpolicy="no-referrer">`
      : `<span class="w-8 h-8 rounded-full grid place-items-center bg-primary/10 text-primary text-label-md" aria-hidden="true">${esc(iniciales)}</span>`;
    const admin = u.rol === 'admin';
    cont.innerHTML = `<div class="text-right hidden xl:flex flex-col min-w-0">
        <span class="text-label-md truncate">${esc(nombre)}</span>
        <span class="text-body-sm text-on-surface-variant truncate">${esc(u.email)}</span>
      </div>${admin ? `<span class="hidden sm:inline-flex">${insignia('Admin', 'info', 'shield_person')}</span>` : ''}${avatar}`;
    document.querySelectorAll('[data-nav="admin"]').forEach((a) => (a.hidden = !admin));
  }

  // Latido: mientras la pestaña está visible, cada 2 minutos avisa que la persona sigue en línea
  // (el panel de administración cuenta como "en línea" a quien tuvo actividad en los últimos 5).
  function iniciarLatido() {
    const latir = () => {
      if (document.visibilityState === 'visible') fetch('/auth/me', { credentials: 'same-origin' }).catch(() => {});
    };
    setInterval(latir, 2 * 60 * 1000);
    document.addEventListener('visibilitychange', latir);
  }

  // ---------------------------------------------------------------- idioma
  // Botón de idioma (barra superior de la app, login, link compartido y manual): abre un menú
  // con los idiomas; al elegir uno se guarda y la página se recarga en ese idioma.
  function botonIdioma(clases = 'btn btn-fantasma btn-sm') {
    return `<button type="button" class="${clases}" data-idioma translate="no" aria-label="${t('Idioma')}" title="${t('Idioma')}" aria-haspopup="menu" aria-expanded="false">${icono('translate', '', 20)}<span class="text-label-md">${idioma.toUpperCase()}</span></button>`;
  }

  // Un <button data-idioma> vacío del HTML (login, ayuda) se completa acá con el ícono y el idioma.
  function activarBotonesIdioma(raiz = document) {
    raiz.querySelectorAll('[data-idioma]').forEach((b) => {
      if (!b.innerHTML.trim()) {
        b.innerHTML = `${icono('translate', '', 20)}<span class="text-label-md">${idioma.toUpperCase()}</span>`;
        b.setAttribute('aria-label', t('Idioma'));
        b.title = t('Idioma');
        b.setAttribute('aria-haspopup', 'menu');
        b.setAttribute('aria-expanded', 'false');
      }
      b.setAttribute('translate', 'no');
      b.addEventListener('click', () =>
        abrirMenu(
          b,
          Idiomas.IDIOMAS.map((i) => ({
            texto: Idiomas.NOMBRES[i],
            icono: i === idioma ? 'check' : 'language',
            accion: () => (i === idioma ? null : Idiomas.cambiar(i)),
          })),
          { traducible: false }
        )
      );
    });
  }

  // La cuenta guarda el idioma (para los correos y las notificaciones). En un dispositivo donde
  // nunca se eligió, se usa el de la cuenta; donde sí se eligió, la cuenta pasa a ese. El idioma
  // que se detectó solo (el del navegador) nunca se guarda en la cuenta: sólo una elección.
  function sincronizarIdioma(u) {
    if (!u) return;
    if (!Idiomas.elegido) {
      if (u.idioma && u.idioma !== idioma) {
        try {
          localStorage.setItem('idioma', u.idioma);
          location.reload();
        } catch (e) { /* sin almacenamiento: queda el del navegador */ }
      }
      return;
    }
    if (u.idioma !== idioma) {
      api('/api/idioma', { metodo: 'PUT', cuerpo: { idioma } }).catch(() => {});
    }
  }

  // ---------------------------------------------------------------- zona horaria
  // La zona de la cuenta (usuarios.zona) decide qué es "hoy" y "ahora" en la app y a qué hora salen
  // los avisos. La primera vez se guarda la de este dispositivo; después sólo cambia si la persona
  // la elige en "Configurar avisos" (abrir la app de viaje no corre las dosis).
  const zonaDelDispositivo = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  async function sincronizarZona(u) {
    if (!u.zona) {
      try {
        u.zona = (await api('/api/avisos/zona', { metodo: 'PUT', cuerpo: { zona: zonaDelDispositivo() } })).zona;
      } catch (e) { /* el servidor no la conoce: sigue con la hora del dispositivo */ }
    }
    Fechas.usarZona(u.zona);
  }

  // 'America/Argentina/Buenos_Aires' -> 'Buenos Aires'
  const ciudadDe = (zona) => zona.split('/').pop().replace(/_/g, ' ');

  // Todas las zonas, por ciudad, con la guardada y la de este dispositivo primero.
  function opcionesZona(guardada) {
    const texto = (z) => {
      const region = z.split('/').slice(0, -1).join('/').replace(/_/g, ' ');
      let desfase = '';
      try {
        const parte = new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'shortOffset' }).formatToParts().find((p) => p.type === 'timeZoneName');
        desfase = ` (${parte.value.replace('GMT', 'UTC')})`;
      } catch (e) { /* navegador viejo: sin el desfasaje */ }
      return `${ciudadDe(z)}${region ? `, ${region}` : ''}${desfase}`;
    };
    const todas = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
    const primeras = [...new Set([guardada, zonaDelDispositivo()])].filter(Fechas.zonaValida);
    const resto = todas.filter((z) => !primeras.includes(z)).sort((a, b) => ciudadDe(a).localeCompare(ciudadDe(b)));
    return [...primeras, ...resto].map((z) => [z, texto(z)]);
  }

  // Aviso para quien cuida la mascota de alguien que está en otra zona: qué hora hay que anotar.
  // Compara los relojes y no los nombres (Buenos Aires tiene dos nombres para la misma hora).
  function notaZonaDueno(zona) {
    const mia = Estado.usuario && Estado.usuario.zona;
    if (!Fechas.zonaValida(zona) || !Fechas.zonaValida(mia)) return '';
    const alla = Fechas.ahoraEn(zona);
    const aca = Fechas.ahoraEn(mia);
    if (alla.fecha === aca.fecha && alla.hora === aca.hora) return '';
    return t('Anotá la hora de {ciudad}, la zona de su dueño: ahí ahora son las {hora}.', { ciudad: esc(ciudadDe(zona)), hora: alla.hora });
  }

  // Alergias de la mascota, para que estén a la vista justo al dar o cargar un remedio. '' si no hay.
  // Son <span> para poder ir en el subtítulo de un modal (un <p>).
  function notaAlergias(alergias) {
    if (!alergias) return '';
    return `<span class="flex items-start gap-2 mt-2 px-3 py-2 rounded-lg bg-error/10 text-error text-body-sm font-medium">${icono('warning', 'mt-px', 18)}<span class="min-w-0 break-words">${t('Alergias: {lista}', { lista: esc(alergias) })}</span></span>`;
  }

  // ---------------------------------------------------------------- avisos por correo
  const anticipacion = (dias) => (dias === 0 ? t('el mismo día') : dias === 1 ? t('1 día antes') : t('{n} días antes', { n: dias }));
  const TEXTO_DIAS = { 0: t('El mismo día'), 1: t('1 día antes'), 2: t('{n} días antes', { n: 2 }), 3: t('{n} días antes', { n: 3 }), 7: t('Una semana antes') };

  // Recuadro "Recordatorios" de la barra lateral: muestra la configuración de ESTE usuario.
  // Lo que falta del servidor (la cuenta de envío) se le explica distinto al admin que al resto.
  function pintarEstadoMail() {
    const cont = document.querySelector('[data-estado-mail]');
    if (!cont) return;
    const a = Estado.avisos;
    if (!a) {
      cont.innerHTML = `<span class="flex items-center gap-1.5 text-label-md">${icono('mark_email_read', 'text-primary', 18)}${t('Recordatorios')}</span>`;
      return;
    }
    const admin = Estado.usuario && Estado.usuario.rol === 'admin';
    let estado = insignia(t('Activos'), 'ok');
    if (!a.activo) estado = insignia(t('Apagados'), 'neutra');
    else if (!a.envioActivo) estado = insignia(t('Sin enviar'), 'aviso');
    let pendiente = '';
    if (a.activo && !a.envioActivo) {
      pendiente = admin
        ? `<p class="text-body-sm text-aviso">${t('Falta la cuenta de envío del servidor (MAIL_USER y MAIL_PASS en el .env). Las dosis quedan pendientes hasta configurarla.')}</p>`
        : `<p class="text-body-sm text-on-surface-variant">${t('El servidor todavía no envía correos. Tu configuración queda guardada.')}</p>`;
    }
    cont.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="flex items-center gap-1.5 text-label-md">${icono('mark_email_read', 'text-primary', 18)}${t('Recordatorios')}</span>
        ${estado}
      </div>
      <p class="text-body-sm text-on-surface-variant">${
        a.activo
          ? t('Te avisamos a {correo} a las {hora} hs, {cuando}.', {
            correo: `<span class="text-on-surface font-medium break-all">${esc(a.destino)}</span>`,
            hora: esc(a.hora),
            cuando: anticipacion(a.dias),
          })
          : t('No recibís avisos por correo.')
      }</p>
      ${pendiente}
      <button type="button" class="btn btn-secundario btn-sm" data-config-avisos>${icono('tune')}${t('Configurar avisos')}</button>
      ${pushDisponible() ? `<button type="button" class="btn btn-secundario btn-sm" data-avisos-push>${icono('notifications_active')}${t('Avisos en este dispositivo')}</button>` : ''}
      <button type="button" class="btn btn-secundario btn-sm md:hidden" data-notificar-lateral>${icono('outgoing_mail')}${t('Revisar avisos ahora')}</button>`;
    cont.querySelector('[data-config-avisos]').addEventListener('click', abrirConfigAvisos);
    const botonPush = cont.querySelector('[data-avisos-push]');
    if (botonPush) botonPush.addEventListener('click', abrirAvisosPush);
    // En pantallas chicas el botón "Notificar" de la barra superior no entra: va acá.
    cont.querySelector('[data-notificar-lateral]').addEventListener('click', notificarAhora);
  }

  async function cargarAvisos() {
    Estado.avisos = await api('/api/avisos');
    pintarEstadoMail();
    window.dispatchEvent(new CustomEvent('avisos-cambiados'));
    return Estado.avisos;
  }

  // Ventana "Configurar avisos": correo, hora y anticipación (más un correo de prueba).
  async function abrirConfigAvisos() {
    let a;
    try {
      a = await cargarAvisos();
    } catch (e) {
      avisar(e.message, 'error');
      return;
    }
    const leer = (form) => ({
      activo: form.elements.activo.value === '1',
      email: form.elements.email.value.trim(),
      hora: form.elements.hora.value,
      dias: Number(form.elements.dias.value),
      zona: form.elements.zona.value,
    });
    const ayudaZona = (zona) => t('Los avisos y las horas de las dosis usan esta zona. Ahí ahora son las {hora}.', { hora: Fechas.ahoraEn(zona).hora });
    formularioModal({
      titulo: t('Configurar avisos'),
      subtitulo: t('Te mandamos un correo antes de cada dosis, a la dirección y hora que elijas. Vale para tus mascotas y para las que cuidás.'),
      campos: [
        { nombre: 'activo', etiqueta: t('Avisos por correo'), tipo: 'select', ancho: 'completo', opciones: [['1', t('Sí, mandame avisos')], ['0', t('No, no quiero avisos')]] },
        {
          nombre: 'email',
          etiqueta: t('Correo donde recibirlos'),
          tipo: 'email',
          ancho: 'completo',
          placeholder: a.emailCuenta,
          attrs: 'autocomplete="email" maxlength="255"',
          ayuda: t('Si lo dejás vacío, llegan a {correo}.', { correo: esc(a.emailCuenta) }),
        },
        { nombre: 'hora', etiqueta: t('Hora del aviso'), tipo: 'time', requerido: true, attrs: 'step="300"', ayuda: t('La medicación cada tantas horas avisa aparte, a la hora de cada dosis.') },
        { nombre: 'dias', etiqueta: t('Anticipación'), tipo: 'select', opciones: a.opcionesDias.map((d) => [String(d), TEXTO_DIAS[d] || t('{n} días antes', { n: d })]) },
        { nombre: 'zona', etiqueta: t('Zona horaria'), tipo: 'select', ancho: 'completo', opciones: opcionesZona(a.zona), ayuda: ayudaZona(a.zona) },
      ],
      valores: { activo: a.activo ? '1' : '0', email: a.email, hora: a.hora, dias: String(a.dias), zona: a.zona },
      enviar: t('Guardar'),
      alMontar(form) {
        // Con los avisos apagados, el resto de los campos no aplica.
        const sincronizar = () => {
          const apagado = form.elements.activo.value === '0';
          ['email', 'hora', 'dias'].forEach((n) => (form.elements[n].disabled = apagado));
        };
        form.elements.activo.addEventListener('change', sincronizar);
        sincronizar();
        form.elements.zona.addEventListener('change', () => {
          form.querySelector('[data-ayuda="zona"]').textContent = ayudaZona(form.elements.zona.value);
        });
        // Botón de prueba: guarda lo que está en pantalla y manda un correo de muestra.
        const fila = form.querySelector('[data-cancelar]').parentElement;
        fila.classList.add('flex-wrap'); // en celular los tres botones no entran en una fila
        fila.insertAdjacentHTML(
          'afterbegin',
          `<button type="button" class="btn btn-fantasma mr-auto" data-prueba>${icono('send')}${t('Mandarme una prueba')}</button>`
        );
        form.querySelector('[data-prueba]').addEventListener('click', async (e) => {
          const boton = e.currentTarget;
          if (form.elements.activo.value === '0') return avisar(t('Activá los avisos para mandarte una prueba.'), 'info');
          if (!form.elements.hora.value) return avisar(t('Elegí la hora del aviso.'), 'info');
          boton.disabled = true;
          try {
            await api('/api/avisos', { metodo: 'PUT', cuerpo: leer(form) });
            const r = await api('/api/avisos/prueba', { metodo: 'POST' });
            avisar(
              r.simulado
                ? t('Guardado. El servidor todavía no envía correos, así que la prueba no salió.')
                : t('Te mandamos un correo de prueba a {correo}.', { correo: r.destino }),
              r.simulado ? 'info' : 'ok'
            );
            await cargarAvisos();
          } catch (err) {
            avisar(err.message, 'error');
          } finally {
            boton.disabled = false;
          }
        });
      },
      alEnviar: async (_, form) => {
        const nuevo = await api('/api/avisos', { metodo: 'PUT', cuerpo: leer(form) });
        // Otra zona puede ser otro día: se recarga para que todas las fechas de la pantalla cambien.
        if (nuevo.zona !== Estado.usuario.zona) return location.reload();
        await cargarAvisos();
        avisar(t('Avisos guardados.'));
      },
    });
  }

  async function notificarAhora() {
    try {
      const r = await api('/api/notificaciones/probar', { metodo: 'POST' });
      if (r.apagados) avisar(t('Tenés los avisos por correo apagados. Activalos en "Configurar avisos".'), 'info');
      else if (!r.avisos) avisar(t('No hay dosis por vencer para avisar ahora.'), 'info');
      else if (r.simulado) avisar(t('Tenés {n} dosis por vencer, pero el servidor todavía no envía correos.', { n: r.avisos }), 'info');
      else avisar(t('Te mandamos {n} aviso(s) a {correo}.', { n: r.avisos, correo: r.destino }));
    } catch (e) {
      avisar(e.message, 'error');
    }
  }

  // "Abrir en el celular": direcciones de esta PC en la red, con su código QR.
  async function abrirEnCelular() {
    const m = abrirModal({
      titulo: t('Abrir en el celular'),
      subtitulo: t('Escaneá el código con la cámara del celular, o escribí la dirección en su navegador.'),
      cuerpo: cargando(t('Buscando las direcciones de esta PC...')),
    });
    let dirs;
    try {
      dirs = (await api('/api/red')).direcciones;
    } catch (e) {
      m.cuerpo.innerHTML = `<p class="text-body-md text-error">${esc(e.message)}</p>`;
      return;
    }
    if (!dirs.length) {
      m.cuerpo.innerHTML = estadoVacio({
        icono: 'wifi_off',
        titulo: t('Esta PC no está conectada a ninguna red'),
        texto: t('Conectala al WiFi o al router y volvé a intentar.'),
      });
      return;
    }
    let elegida = 0;
    const consejo = (ic, texto) => `<li class="flex items-start gap-2">${icono(ic, 'mt-px', 16)}<span>${texto}</span></li>`;
    const pintar = () => {
      const d = dirs[elegida];
      m.cuerpo.innerHTML = `
        ${
          dirs.length > 1
            ? `<div class="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="${t('Red')}">${dirs
                .map((x, i) => `<button type="button" role="tab" class="pestana" aria-selected="${i === elegida}" data-dir="${i}">${esc(x.nombre)}</button>`)
                .join('')}</div>`
            : ''
        }
        <div class="flex flex-col sm:flex-row items-center gap-5">
          <div class="w-44 h-44 shrink-0 rounded-xl bg-white p-2 border border-borde [&>svg]:w-full [&>svg]:h-full" role="img" aria-label="${esc(t('Código QR de {url}', { url: d.url }))}">${d.qr}</div>
          <div class="flex flex-col gap-3 min-w-0 w-full">
            <div><p class="etiqueta">${t('Dirección')}</p><p class="text-headline-md break-all mt-1">${esc(d.url)}</p></div>
            <button type="button" class="btn btn-secundario btn-sm w-fit" data-copiar>${icono('content_copy')}${t('Copiar dirección')}</button>
          </div>
        </div>
        <ul class="mt-5 flex flex-col gap-2 text-body-sm text-on-surface-variant">
          ${consejo('wifi', t('El celular tiene que estar conectado a la misma red que esta PC.'))}
          ${dirs.length > 1 ? consejo('lan', t('Si una dirección no abre, probá con la otra: las de programas como VirtualBox o WSL no sirven.')) : ''}
          ${consejo('shield', t('Si no carga, el Firewall de Windows tiene que permitir a Node.js en redes privadas.'))}
          ${consejo('group', t('Cualquiera conectado a tu misma red puede abrir la app y entrar como demo.'))}
        </ul>`;
      m.cuerpo.querySelectorAll('[data-dir]').forEach((b) =>
        b.addEventListener('click', () => {
          elegida = Number(b.dataset.dir);
          pintar();
        })
      );
      m.cuerpo.querySelector('[data-copiar]').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(d.url);
          avisar(t('Dirección copiada.'));
        } catch (e) {
          avisar(t('No se pudo copiar. La dirección es {url}', { url: d.url }), 'info');
        }
      });
    };
    pintar();
  }

  // Buscador de la barra superior
  function activarBuscador(caja) {
    const input = caja.querySelector('input');
    const lista = caja.querySelector('[role=listbox]');
    let elegido = -1;

    async function mascotas() {
      if (!Estado.mascotas) Estado.mascotas = await api('/api/mascotas?incluirBaja=1');
      return Estado.mascotas;
    }
    function cerrar() {
      lista.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      elegido = -1;
    }
    function marcar() {
      lista.querySelectorAll('a').forEach((a, i) => a.classList.toggle('bg-surface-container-high', i === elegido));
    }
    input.addEventListener('input', async () => {
      const q = normalizar(input.value);
      if (!q) return cerrar();
      let todas;
      try {
        todas = await mascotas();
      } catch (e) {
        return cerrar();
      }
      const hallazgos = todas.filter((m) => normalizar(`${m.nombre} ${m.tipo_animal}`).includes(q)).slice(0, 6);
      lista.innerHTML = hallazgos.length
        ? hallazgos
            .map(
              (m) => `<a role="option" href="/historial.html?id=${m.id}" class="menu-opcion no-underline">
                ${avatarMascota(m, 'w-8 h-8')}
                <span class="min-w-0"><span class="block truncate">${esc(m.nombre)}</span>
                <span class="block text-body-sm text-on-surface-variant">${esc(t(m.tipo_animal))}${!m.activo || m.fecha_deceso ? ` · ${t('de baja')}` : ''}</span></span></a>`
            )
            .join('')
        : `<p class="px-3 py-2 text-body-md text-on-surface-variant">${t('Sin resultados para "{q}".', { q: esc(input.value) })}</p>`;
      lista.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      elegido = -1;
    });
    input.addEventListener('keydown', (e) => {
      const opciones = lista.querySelectorAll('a');
      if (e.key === 'ArrowDown' && opciones.length) {
        e.preventDefault();
        elegido = (elegido + 1) % opciones.length;
        marcar();
      } else if (e.key === 'ArrowUp' && opciones.length) {
        e.preventDefault();
        elegido = (elegido - 1 + opciones.length) % opciones.length;
        marcar();
      } else if (e.key === 'Enter' && opciones.length) {
        e.preventDefault();
        location.href = opciones[Math.max(elegido, 0)].href;
      } else if (e.key === 'Escape') {
        cerrar();
      }
    });
    document.addEventListener('mousedown', (e) => {
      if (!caja.contains(e.target)) cerrar();
    });
  }

  function mostrarSinBase(salud) {
    document.getElementById('contenido').innerHTML = `<div class="tarjeta mt-6">${estadoVacio({
      icono: 'cloud_off',
      titulo: t('No hay conexión con la base de datos'),
      texto: esc(salud.motivo || t('El servidor no puede conectarse a MySQL.')),
      accion: `<button type="button" class="btn btn-primario" onclick="location.reload()">${icono('refresh')}${t('Reintentar')}</button>`,
    })}</div>`;
  }

  // Arranque común: carcasa, estado del sistema y usuario. Devuelve null si no hay base.
  // ---------------------------------------------------------------- app instalable y push
  // El service worker (/sw.js) hace que la app se pueda instalar y recibe las notificaciones.
  const registroSW = 'serviceWorker' in navigator
    ? navigator.serviceWorker.register('/sw.js').catch(() => null)
    : Promise.resolve(null);

  let pedidoInstalar = null; // evento que guarda Chrome para mostrar "Instalar" cuando queramos
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalar = e;
    mostrarInstalar();
  });
  window.addEventListener('appinstalled', () => {
    pedidoInstalar = null;
    mostrarInstalar();
    avisar(t('Listo: Mi Fauna quedó instalada.'));
  });

  function mostrarInstalar() {
    const bloque = document.querySelector('[data-bloque-instalar]');
    if (bloque) bloque.hidden = instalada() || !(pedidoInstalar || esIOS);
  }

  async function instalarApp() {
    if (pedidoInstalar) {
      pedidoInstalar.prompt();
      await pedidoInstalar.userChoice.catch(() => null);
      pedidoInstalar = null;
      mostrarInstalar();
      return;
    }
    // iPhone/iPad: Safari no tiene botón de instalar; se hace desde Compartir.
    abrirModal({
      titulo: t('Instalar Mi Fauna en el iPhone'),
      cuerpo: `<ol class="list-decimal pl-5 flex flex-col gap-2 text-body-md">
        <li>${t('Abrí Mi Fauna en <strong>Safari</strong>.')}</li>
        <li>${t('Tocá el botón <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba).')}</li>
        <li>${t('Elegí <strong>Agregar a inicio</strong> y después <strong>Agregar</strong>.')}</li>
      </ol>
      <p class="text-body-sm text-on-surface-variant mt-3">${t('Queda como una app más. En el iPhone, las notificaciones sólo funcionan abriendo Mi Fauna desde ese ícono.')}</p>`,
    });
  }

  const pushDisponible = () => Boolean(Estado.push && Estado.push.activo) && 'PushManager' in window && 'Notification' in window;

  // La clave pública VAPID viene en base64url; el navegador la pide en bytes.
  function claveEnBytes(base64) {
    const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
    const bin = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  }

  async function suscripcionActual() {
    const reg = await registroSW;
    return reg ? reg.pushManager.getSubscription() : null;
  }

  async function activarPush() {
    const reg = await registroSW;
    if (!reg) throw new Error(t('Este navegador no permite notificaciones.'));
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') throw new Error(t('No diste permiso para las notificaciones. Lo podés cambiar en la configuración del navegador.'));
    const sub = (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveEnBytes(Estado.push.clave) }));
    await api('/api/push/suscribir', { metodo: 'POST', cuerpo: { suscripcion: sub.toJSON() } });
  }

  async function desactivarPush() {
    const sub = await suscripcionActual();
    if (!sub) return;
    await api('/api/push/desuscribir', { metodo: 'POST', cuerpo: { endpoint: sub.endpoint } });
    await sub.unsubscribe().catch(() => {});
  }

  async function abrirAvisosPush() {
    const modal = abrirModal({
      titulo: t('Avisos en este dispositivo'),
      subtitulo: t('Te llega una notificación cuando se acerca una dosis o cuando es la hora de darla, además del correo. Cada persona de tu familia activa los suyos en su dispositivo.'),
      cuerpo: '<div data-panel-push></div>',
    });
    const raiz = modal.cuerpo.querySelector('[data-panel-push]');
    async function pintar() {
      raiz.innerHTML = cargando(t('Revisando...'));
      if (esIOS && !instalada()) {
        raiz.innerHTML = `<p class="text-body-md">${t('En el iPhone, primero instalá Mi Fauna en la pantalla de inicio y abrila desde ese ícono. Ahí vas a poder activar los avisos.')}</p>
          <button type="button" class="btn btn-primario mt-4" data-como>${icono('install_mobile')}${t('Cómo instalarla')}</button>`;
        raiz.querySelector('[data-como]').addEventListener('click', () => { modal.cerrar(); instalarApp(); });
        return;
      }
      const denegado = Notification.permission === 'denied';
      const sub = await suscripcionActual().catch(() => null);
      if (sub && !denegado) {
        raiz.innerHTML = `<p class="flex items-center gap-2 text-body-md">${insignia(t('Activados'), 'ok', 'notifications_active')} ${t('en este dispositivo.')}</p>
          <div class="flex flex-wrap gap-2 mt-4">
            <button type="button" class="btn btn-secundario" data-probar>${icono('send')}${t('Mandarme una prueba')}</button>
            <button type="button" class="btn btn-fantasma" data-apagar>${icono('notifications_off')}${t('Desactivar')}</button>
          </div>`;
        raiz.querySelector('[data-probar]').addEventListener('click', async () => {
          try {
            const r = await api('/api/push/prueba', { metodo: 'POST' });
            avisar(r.enviados ? t('Listo: te mandamos una notificación de prueba.') : t('No se pudo entregar. Probá desactivar y volver a activar.'), r.enviados ? 'ok' : 'error');
          } catch (e) { avisar(e.message, 'error'); }
        });
        raiz.querySelector('[data-apagar]').addEventListener('click', async () => {
          try { await desactivarPush(); avisar(t('Avisos desactivados en este dispositivo.')); pintar(); } catch (e) { avisar(e.message, 'error'); }
        });
        return;
      }
      raiz.innerHTML = denegado
        ? `<p class="text-body-md">${t('Bloqueaste las notificaciones de Mi Fauna en este navegador. Para activarlas, permitilas desde el candado que está al lado de la dirección y volvé a esta ventana.')}</p>`
        : `<p class="text-body-md">${t('El navegador te va a pedir permiso. Podés activarlos en cada celular o computadora que uses.')}</p>
          <button type="button" class="btn btn-primario mt-4" data-activar>${icono('notifications_active')}${t('Activar avisos')}</button>`;
      const activar = raiz.querySelector('[data-activar]');
      if (activar) {
        activar.addEventListener('click', async () => {
          activar.disabled = true;
          try { await activarPush(); avisar(t('Listo: los avisos llegan a este dispositivo.')); pintar(); } catch (e) { avisar(e.message, 'error'); activar.disabled = false; }
        });
      }
    }
    pintar();
  }

  async function iniciarPagina(activo) {
    montarCarcasa(activo);
    let salud;
    try {
      const r = await fetch('/api/salud');
      salud = await r.json();
    } catch (e) {
      salud = { db: false, motivo: t('No se pudo conectar con el servidor.') };
    }
    Estado.salud = salud;
    pintarEstadoMail();
    // Sin "Entrar como demo" no hay forma de entrar desde otro dispositivo (Google sólo vuelve a
    // la PC), así que "Abrir en el celular" llevaría a un login sin opciones: se oculta.
    const celular = document.querySelector('[data-abrir-celular]');
    if (celular && !salud.devLogin) celular.parentElement.hidden = true;
    if (!salud.db) {
      mostrarSinBase(salud);
      return null;
    }
    const { user } = await api('/auth/me');
    Estado.usuario = user;
    sincronizarIdioma(user);
    await sincronizarZona(user);
    pintarUsuario(user);
    iniciarLatido();
    try {
      await cargarAvisos();
    } catch (e) { /* el recuadro de Recordatorios queda sin detalle; la página sigue */ }
    try {
      Estado.push = await api('/api/push');
      pintarEstadoMail();
    } catch (e) { /* sin push: el botón no aparece */ }
    return user;
  }

  // ---------------------------------------------------------------- stock de medicación
  // Cuánto queda y para cuánto alcanza, ya en texto (el cálculo es Fechas.alcanceStock, el mismo del
  // servidor). null si no se lleva la cuenta. med.zona: la del dueño.
  const cantidadMed = (n, unidad) => Idiomas.cantidad(idioma, n, unidad);
  function estadoStock(med) {
    const a = Fechas.alcanceStock(med, { fecha: Fechas.hoyISO(undefined, med.zona), hora: Fechas.horaActual(undefined, med.zona) });
    if (!a) return null;
    const vars = { cantidad: cantidadMed(med.stock, med.stock_unidad) };
    let detalle = '';
    if (a.hasta) detalle = t('Alcanza hasta el {fecha}', { fecha: fechaYHora(a.hasta.fecha, a.hasta.hora) });
    else if (a.dosis === 0) {
      detalle = a.nivel === 0 && a.falta
        ? t('Para la próxima dosis, el {fecha}, hace falta más', { fecha: fecha(a.falta.fecha) })
        : t('No alcanza para la próxima dosis');
    }
    return {
      ...a,
      queda: Number(med.stock) === 1 ? t('Queda {cantidad}', vars) : t('Quedan {cantidad}', vars),
      detalle,
      insignia: a.nivel === 2 ? insignia(t('Hay que conseguir más'), 'critico', 'error') : a.nivel === 1 ? insignia(t('Queda poco'), 'aviso', 'schedule') : '',
    };
  }

  const OPC_UNIDAD_STOCK = [['comprimidos', t('Comprimidos')], ['ml', t('Mililitros (ml)')], ['pipetas', t('Pipetas')], ['sobres', t('Sobres')], ['unidades', t('Unidades')]];

  // Unidad y cantidad por dosis a partir de lo que ya está escrito en "Dosis" ("Medio comprimido",
  // "2 ml"). Es sólo lo que aparece cargado en el formulario: se puede cambiar.
  function sugerirStock(dosis) {
    const s = normalizar(dosis);
    let unidad = 'unidades';
    if (/comprimid|pastill|tablet|capsul|\bpill/.test(s)) unidad = 'comprimidos';
    else if (/\d\s*ml\b|mililitro/.test(s)) unidad = 'ml';
    else if (/pipeta/.test(s)) unidad = 'pipetas';
    else if (/sobre/.test(s)) unidad = 'sobres';
    const entero = s.match(/(\d+(?:[.,]\d+)?)\s*(?:comprimid|pastill|tablet|capsul|pill|ml\b|mililitro|pipeta|sobre)/);
    const yMedio = s.match(/(\d+)\s*y\s*medi[oa]/);
    let n = 1;
    if (yMedio) n = Number(yMedio[1]) + 0.5;
    else if (/\bmedi[oa]\b|1\/2|\bhalf\b/.test(s)) n = 0.5;
    else if (/\bcuarto\b|1\/4/.test(s)) n = 0.25;
    else if (entero) n = Number(entero[1].replace(',', '.')) || 1;
    return { stock_unidad: unidad, stock_por_dosis: n };
  }

  const tituloMed = (med) => `${esc(med.nombre)}${med.mascota ? ` · ${esc(med.mascota)}` : ''}`;

  // Llegó más medicación: se suma a lo que había. Resuelve true si se guardó.
  function sumarEntrega(med) {
    return new Promise((resolve) => {
      formularioModal({
        titulo: t('Sumar entrega'),
        subtitulo: tituloMed(med),
        campos: [{
          nombre: 'cantidad', etiqueta: t('Cuánto entregaron'), tipo: 'number', requerido: true, ancho: 'completo',
          attrs: 'min="0.01" max="99999" step="0.01" inputmode="decimal"',
          ayuda: t('Se suma a lo que ya hay: {cantidad}.', { cantidad: cantidadMed(med.stock || 0, med.stock_unidad) }),
        }],
        enviar: t('Sumar entrega'),
        alCerrar: () => resolve(false),
        alEnviar: async (d) => {
          const r = await api(`/api/medicaciones/${med.id}/stock`, { metodo: 'POST', cuerpo: { accion: 'entrega', cantidad: d.cantidad } });
          avisar(t('Entrega sumada. Ahora hay {cantidad}.', { cantidad: cantidadMed(r.stock, r.stock_unidad) }));
          resolve(true);
        },
      });
    });
  }

  // Empezar a llevar la cuenta de una medicación, o corregirla si lo que hay no coincide.
  function controlarStock(med) {
    const activo = med.stock != null;
    const aviso = med.stock_aviso_dias == null ? Fechas.AVISO_STOCK : med.stock_aviso_dias;
    const dias = [...new Set([3, 5, 7, 10, 15, 30, ...(aviso ? [aviso] : [])])].sort((a, b) => a - b);
    return new Promise((resolve) => {
      const modal = formularioModal({
        titulo: activo ? t('Corregir stock') : t('Controlar stock'),
        subtitulo: `${tituloMed(med)}. ${t('Cada dosis que se registra se descuenta sola.')}`,
        campos: [
          { nombre: 'cantidad', etiqueta: t('Cuánto hay ahora'), tipo: 'number', requerido: true, attrs: 'min="0" max="99999" step="0.01" inputmode="decimal"' },
          { nombre: 'stock_unidad', etiqueta: t('Unidad'), tipo: 'select', opciones: OPC_UNIDAD_STOCK },
          { nombre: 'stock_por_dosis', etiqueta: t('Cuánto se usa en cada dosis'), tipo: 'number', requerido: true, attrs: 'min="0.01" max="9999" step="0.01" inputmode="decimal"', ayuda: t('Medio comprimido es 0,5.') },
          {
            nombre: 'stock_aviso_dias', etiqueta: t('Avisar que queda poco'), tipo: 'select',
            opciones: [...dias.map((n) => [String(n), t('{n} días antes de que falte', { n })]), ['0', t('No avisar')]],
            ayuda: t('Elegí "No avisar" si es un tratamiento corto y no hay que conseguir más.'),
          },
        ],
        valores: activo
          ? { cantidad: med.stock, stock_unidad: med.stock_unidad || 'unidades', stock_por_dosis: med.stock_por_dosis || 1, stock_aviso_dias: String(aviso) }
          : { cantidad: '', ...sugerirStock(med.dosis), stock_aviso_dias: String(aviso) },
        extra: activo ? `<button type="button" class="btn btn-fantasma btn-sm self-start" data-dejar>${icono('close')}${t('Dejar de llevar la cuenta')}</button>` : '',
        alCerrar: () => resolve(false),
        alMontar(form) {
          const dejar = form.querySelector('[data-dejar]');
          if (!dejar) return;
          dejar.addEventListener('click', async () => {
            dejar.disabled = true;
            try {
              await api(`/api/medicaciones/${med.id}/stock`, { metodo: 'POST', cuerpo: { accion: 'dejar' } });
              avisar(t('Listo. Ya no se lleva la cuenta de esta medicación.'));
              resolve(true);
              modal.cerrar();
            } catch (e) {
              avisar(e.message, 'error');
              dejar.disabled = false;
            }
          });
        },
        alEnviar: async (d) => {
          const r = await api(`/api/medicaciones/${med.id}/stock`, { metodo: 'POST', cuerpo: { accion: 'recuento', ...d } });
          avisar(t('Stock guardado: {cantidad}.', { cantidad: cantidadMed(r.stock, r.stock_unidad) }));
          resolve(true);
        },
      });
    });
  }

  // Modal "Registrar dosis" (lo usan el dashboard, la agenda y la ficha). Resuelve true si se registró.
  // med.zona: la del dueño de la mascota; la fecha y la hora que se proponen son las de ahí.
  function registrarDosis(med) {
    return new Promise((resolve) => {
      const hoy = Fechas.hoyISO(undefined, med.zona);
      const nota = notaZonaDueno(med.zona);
      const frec = Fechas.describirFrecuencia(med.frecuencia_valor, med.frecuencia_unidad);
      // Cada N horas: la próxima se cuenta desde la fecha Y la hora de esta aplicación.
      const porHoras = Boolean(frec) && Fechas.esPorHoras(med.frecuencia_unidad);
      const ayuda = porHoras
        ? t('La próxima dosis se cuenta desde esta fecha y hora ({frec}) y te avisamos por correo a esa hora.', { frec })
        : frec
          ? t('La próxima dosis se programa sola ({frec}) y se vuelve a avisar por correo.', { frec })
          : t('Esta medicación no tiene frecuencia cargada, así que la próxima dosis queda sin fecha.');
      formularioModal({
        titulo: t('Registrar dosis aplicada'),
        subtitulo: `${esc(med.nombre)}${med.mascota ? ` · ${esc(med.mascota)}` : ''}${nota ? `. ${nota}` : ''}${notaAlergias(med.alergias)}`,
        campos: [
          {
            nombre: 'fecha',
            etiqueta: t('Fecha en que se aplicó'),
            tipo: 'date',
            requerido: true,
            ancho: porHoras ? '' : 'completo',
            attrs: `max="${hoy}"`,
            ayuda: porHoras ? '' : ayuda,
          },
          ...(porHoras ? [{ nombre: 'hora', etiqueta: t('Hora'), tipo: 'time', requerido: true, ayuda }] : []),
        ],
        valores: { fecha: hoy, hora: Fechas.horaActual(undefined, med.zona) },
        extra: med.stock == null ? '' : `<label class="flex items-start gap-2 text-body-md cursor-pointer"><input type="checkbox" name="descontar" class="casilla mt-0.5" checked>
          <span>${t('Descontar {cantidad} del stock', { cantidad: cantidadMed(med.stock_por_dosis || 1, med.stock_unidad) })} <span class="text-on-surface-variant">(${estadoStock(med).queda.toLowerCase()})</span></span></label>`,
        enviar: t('Registrar dosis'),
        alCerrar: () => resolve(false),
        alEnviar: async (d, form) => {
          if (form.elements.descontar) d.descontar = form.elements.descontar.checked;
          const r = await api(`/api/medicaciones/${med.id}/aplicar`, { metodo: 'POST', cuerpo: d });
          const stock = estadoStock({ ...med, ...r });
          avisar(`${r.proxima_fecha ? t('Dosis registrada. Próxima: {fecha}.', { fecha: fechaYHora(r.proxima_fecha, r.proxima_hora) }) : t('Dosis registrada.')}${stock ? ` ${stock.queda}.` : ''}`);
          resolve(true);
        },
      });
    });
  }

  window.UI = {
    t, idioma, plural, botonIdioma, activarBotonesIdioma,
    Estado, esc, fecha, fechaYHora, fechaLarga, diasHasta, relativo, edadTexto, numero, kg, tipoLegible, ICONO_TIPO,
    normalizar, icono, insignia, estadoDosis, insigniaDosis, avatarMascota, cargando, estadoVacio,
    api, ErrorApi, avisar, abrirModal, confirmar, formularioModal, htmlCampo, abrirMenu, cerrarMenus,
    editorMedicaciones, validarMedicaciones, medicacionesParaEnviar, textoProximaDosis,
    iniciarPagina, marcarNav, recordarMascota, registrarDosis, activarBotonesTema, ponerTema,
    abrirConfigAvisos, notaZonaDueno, notaAlergias, estadoStock, sumarEntrega, controlarStock, cantidadMed,
  };
})();
