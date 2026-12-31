// App principal (app.html): vistas por hash -> #dashboard, #mascotas, #medicacion, #asistente,
// #admin (sólo administradores). Las utilidades comunes están en comun.js (window.UI) y los
// gráficos en graficos.js.
(function () {
  'use strict';
  const {
    esc, fecha, fechaYHora, fechaLarga, relativo, edadTexto, kg, numero, tipoLegible, ICONO_TIPO, icono, insignia,
    insigniaDosis, avatarMascota, cargando, estadoVacio, api, avisar, abrirModal, htmlCampo,
    registrarDosis, confirmar, formularioModal, abrirMenu, Estado, t, plural,
  } = UI;

  const contenido = document.getElementById('contenido');
  const MES_CORTO = Idiomas.MESES_CORTOS[UI.idioma];
  const TITULOS = {
    dashboard: t('Dashboard'),
    mascotas: t('Mascotas'),
    medicacion: t('Medicación y vacunas'),
    asistente: t('Asistente'),
    admin: t('Administración'),
  };
  const VISTAS = {
    dashboard: vistaDashboard,
    mascotas: vistaMascotas,
    medicacion: vistaMedicacion,
    asistente: vistaAsistente,
    admin: vistaAdmin,
  };

  // ------------------------------------------------------------ ruteo
  function rutaActual() {
    const [vista, query] = location.hash.slice(1).split('?');
    return { vista: VISTAS[vista] ? vista : 'dashboard', params: new URLSearchParams(query || '') };
  }

  let generacion = 0;
  async function mostrar() {
    const { vista, params } = rutaActual();
    UI.marcarNav(vista);
    document.title = `${TITULOS[vista]} · Mi Fauna`;
    const mia = ++generacion;
    const vigente = () => mia === generacion; // evita pisar una vista más nueva
    contenido.innerHTML = cargando();
    try {
      await VISTAS[vista](params, vigente);
    } catch (e) {
      if (vigente()) {
        contenido.innerHTML = `<div class="tarjeta mt-6">${estadoVacio({
          icono: 'error',
          titulo: t('No se pudo cargar esta pantalla'),
          texto: esc(e.message),
          accion: `<button type="button" class="btn btn-primario" onclick="location.reload()">${icono('refresh')}${t('Reintentar')}</button>`,
        })}</div>`;
      }
    }
  }

  // ------------------------------------------------------------ piezas
  function encabezado(titulo, subtitulo = '', acciones = '') {
    return `<div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
      <div class="min-w-0">
        <h1 class="text-headline-lg">${titulo}</h1>
        ${subtitulo ? `<p class="text-body-md text-on-surface-variant mt-1">${subtitulo}</p>` : ''}
      </div>
      ${acciones ? `<div class="flex flex-wrap gap-2">${acciones}</div>` : ''}
    </div>`;
  }

  function tarjetaGrafico(id, titulo, subtitulo = '') {
    return `<section class="tarjeta flex flex-col min-w-0">
      <div class="tarjeta-cabecera"><div class="min-w-0">
        <h2 class="text-headline-md">${titulo}</h2>
        ${subtitulo ? `<p class="text-body-sm text-on-surface-variant mt-0.5">${subtitulo}</p>` : ''}
      </div></div>
      <div class="p-4 sm:p-5" id="${id}"></div>
    </section>`;
  }

  const etiquetaMes = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return `${MES_CORTO[m - 1]} ${String(y).slice(2)}`;
  };
  const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ============================================================ DASHBOARD
  async function vistaDashboard(params, vigente) {
    const d = await api('/api/dashboard');
    if (!vigente()) return;
    const nombre = esc(((Estado.usuario && Estado.usuario.nombre) || '').split(' ')[0]);
    const k = d.kpis;
    const acciones = `<a href="#asistente" class="btn btn-secundario">${icono('forum')}${t('Preguntar al asistente')}</a>
      <button type="button" class="btn btn-primario" data-alta>${icono('add')}${t('Dar de alta mascota')}</button>`;
    const titulo = nombre ? t('Hola, {nombre}', { nombre }) : t('Hola');
    const hoy = capitalizar(fechaLarga(Fechas.hoyISO()));

    if (!k.mascotas) {
      // Primer uso: qué hacer, en orden, en vez de una pantalla vacía.
      const paso = (n, ic, tit, d) => `<li class="flex gap-3 items-start">
        <span class="w-8 h-8 shrink-0 rounded-full grid place-items-center bg-primary/10 text-primary font-semibold">${n}</span>
        <span class="min-w-0"><span class="flex items-center gap-1.5 font-medium">${icono(ic, 'text-primary', 18)}${tit}</span>
        <span class="block text-body-sm text-on-surface-variant mt-0.5">${d}</span></span></li>`;
      const correo = esc((Estado.usuario && Estado.usuario.email) || '');
      contenido.innerHTML = `${encabezado(titulo, hoy)}
        <section class="tarjeta p-5 sm:p-6 flex flex-col gap-5">
          <div>
            <h2 class="text-headline-md">${t('Bienvenido a Mi Fauna')}</h2>
            <p class="text-body-md text-on-surface-variant mt-1">${t('En tres pasos te queda todo listo para que no se te pase ninguna dosis.')}</p>
          </div>
          <ol class="flex flex-col gap-4">
            ${paso(1, 'pets', t('Dá de alta a tu mascota'), t('Te preguntamos por su medicación, sus vacunas y cada cuánto las toma. Con eso calculamos solas las próximas dosis.'))}
            ${paso(2, 'notifications_active', t('Elegí cómo te avisamos'), t('Por correo a la hora que quieras y, si querés, también con una notificación en el celular.'))}
            ${paso(3, 'group', t('Sumá a tu familia'), t('Si otra persona también la cuida, desde su ficha, en "Familia", la sumás con su correo y ven lo mismo.'))}
          </ol>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-primario" data-alta>${icono('add')}${t('Dar de alta mi primera mascota')}</button>
            <a href="/ayuda.html" class="btn btn-secundario">${icono('help')}${t('Ver cómo se usa')}</a>
          </div>
          <p class="text-body-sm text-on-surface-variant panel-suave px-4 py-3">${t('¿Alguien de tu familia ya la cargó? No la cargues de nuevo: pedile que te sume desde la ficha de la mascota, en <strong>Familia</strong>, con este correo: {correo}.', { correo: `<span class="font-medium text-on-surface break-all">${correo}</span>` })}</p>
        </section>`;
      contenido.querySelectorAll('[data-alta]').forEach((b) => b.addEventListener('click', abrirAlta));
      return;
    }

    contenido.innerHTML = `
      ${encabezado(titulo, hoy, acciones)}
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="${t('Resumen')}">
        ${kpi(t('Mascotas activas'), k.mascotas, 'pets', t('Vivas y sin baja'))}
        ${kpi(t('Dosis en 7 días'), k.proximas7, 'event_upcoming', t('Antiparasitarios, vacunas y más'))}
        ${
          k.atrasadas
            ? kpi(t('Dosis atrasadas'), k.atrasadas, 'error', t('Necesitan atención'), true)
            : kpi(t('Dosis atrasadas'), 0, 'check_circle', t('Todo al día'))
        }
        ${kpi(t('Enfermedades activas'), k.enfermedades, 'stethoscope', t('Activas o crónicas'))}
      </section>

      ${tarjetaPorPedir(d.porPedir)}

      <section class="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 mt-6">
        <div class="tarjeta xl:col-span-7 min-w-0 overflow-hidden">
          <div class="tarjeta-cabecera">
            <div><h2 class="text-headline-md">${t('Próximas dosis')}</h2>
            <p class="text-body-sm text-on-surface-variant mt-0.5">${t('Atrasadas y de los próximos 30 días')}</p></div>
            <a href="#medicacion" class="btn btn-fantasma btn-sm">${t('Ver todas')}${icono('chevron_right')}</a>
          </div>
          ${tablaAgenda(d.agenda)}
        </div>
        <div class="xl:col-span-5 min-w-0">${tarjetaGrafico('g-dosis', t('Dosis aplicadas por mes'), t('Últimos 12 meses'))}</div>
      </section>

      <section class="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4 sm:gap-6 mt-6">
        ${tarjetaGrafico('g-peso', t('Peso actual'), t('Por mascota, en kg'))}
        ${tarjetaGrafico('g-tipo', t('Mascotas por tipo'))}
        ${tarjetaGrafico('g-medtipo', t('Medicación activa'), t('Por tipo'))}
        ${tarjetaGrafico('g-enf', t('Enfermedades'), t('Por estado'))}
      </section>`;

    const serie = (filas, f = (x) => x) => ({ labels: filas.map((r) => f(r.etiqueta)), datos: filas.map((r) => r.valor) });
    Graficos.dibujar(document.getElementById('g-dosis'), {
      tipo: 'bar', titulo: t('Dosis aplicadas por mes'), unidad: t('dosis'), ...serie(d.dosisPorMes, etiquetaMes),
    });
    Graficos.dibujar(document.getElementById('g-peso'), {
      tipo: 'bar', horizontal: true, titulo: t('Peso actual por mascota'), unidad: 'kg', ...serie(d.pesos),
    });
    Graficos.dibujar(document.getElementById('g-tipo'), {
      tipo: 'bar', horizontal: true, titulo: t('Mascotas por tipo'), unidad: t('mascotas'), ...serie(d.porTipo, (x) => t(x)),
    });
    Graficos.dibujar(document.getElementById('g-medtipo'), {
      tipo: 'bar', horizontal: true, titulo: t('Medicación activa por tipo'), unidad: t('activas'),
      ...serie(d.medicacionesPorTipo, tipoLegible),
    });
    Graficos.dibujar(document.getElementById('g-enf'), {
      tipo: 'bar', horizontal: true, titulo: t('Enfermedades por estado'), unidad: t('enfermedades'),
      ...serie(d.enfermedadesPorEstado, tipoLegible),
    });

    contenido.querySelectorAll('[data-alta]').forEach((b) => b.addEventListener('click', abrirAlta));
    contenido.querySelectorAll('[data-aplicar]').forEach((b) =>
      b.addEventListener('click', async () => {
        const a = d.agenda[b.dataset.aplicar];
        if (await registrarDosis(a)) mostrar();
      })
    );
    contenido.querySelectorAll('[data-entrega]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (await UI.sumarEntrega(d.porPedir[b.dataset.entrega])) mostrar();
      })
    );
  }

  function kpi(etiqueta, valor, ic, detalle, critico = false) {
    return `<div class="tarjeta p-4 flex flex-col gap-3 min-w-0">
      <div class="flex items-center justify-between gap-2">
        <span class="etiqueta">${etiqueta}</span>
        <span class="w-8 h-8 rounded-lg grid place-items-center shrink-0 ${critico ? 'bg-error/10 text-error' : 'bg-primary/10 text-primary'}">${icono(ic, '', 18)}</span>
      </div>
      <p class="text-[2rem] leading-none font-semibold">${valor}</p>
      <p class="text-body-sm ${critico ? 'text-error font-medium' : 'text-on-surface-variant'}">${detalle}</p>
    </div>`;
  }

  // Medicación que se termina, de todas las mascotas juntas. Sin nada para conseguir, no aparece.
  function tarjetaPorPedir(lista) {
    if (!lista.length) return '';
    return `<section class="tarjeta overflow-hidden mt-6" data-por-pedir>
      <div class="tarjeta-cabecera"><div class="flex items-center gap-3 min-w-0">${icono('inventory_2', 'text-primary', 22)}
        <div class="min-w-0"><h2 class="text-headline-md">${t('Medicación para conseguir')}</h2>
        <p class="text-body-sm text-on-surface-variant mt-0.5">${t('Queda poca o ya no alcanza para la próxima dosis')}</p></div></div></div>
      <div class="overflow-x-auto"><table class="tabla tabla-movil">
        <thead><tr><th>${t('Mascota')}</th><th>${t('Medicación')}</th><th>${t('Queda')}</th><th>${t('Estado')}</th><th class="der"><span class="sr-only">${t('Acciones')}</span></th></tr></thead>
        <tbody>${lista
          .map((md, i) => {
            const e = UI.estadoStock(md);
            return `<tr>
              <td data-etiqueta="${t('Mascota')}"><a class="font-medium hover:underline" href="/historial.html?id=${md.mascota_id}">${esc(md.mascota)}</a></td>
              <td data-etiqueta="${t('Medicación')}"><span class="break-words min-w-0">${esc(md.nombre)}</span></td>
              <td data-etiqueta="${t('Queda')}"><span><span class="block num">${UI.cantidadMed(md.stock, md.stock_unidad)}</span><span class="block text-body-sm text-on-surface-variant">${e.detalle}</span></span></td>
              <td data-etiqueta="${t('Estado')}">${e.insignia}</td>
              <td class="der acciones"><button type="button" class="btn btn-secundario btn-sm" data-entrega="${i}">${icono('add')}<span>${t('Sumar entrega')}</span></button></td>
            </tr>`;
          })
          .join('')}</tbody></table></div>
    </section>`;
  }

  function tablaAgenda(agenda) {
    if (!agenda.length) {
      return estadoVacio({
        icono: 'event_available',
        titulo: t('Nada para los próximos 30 días'),
        texto: t('Cuando cargues medicación con su frecuencia, las próximas dosis aparecen acá.'),
      });
    }
    // tabla-movil: en celular cada fila se apila como tarjeta (ver css/tema.css).
    return `<div class="overflow-x-auto"><table class="tabla tabla-movil">
      <thead><tr><th>${t('Mascota')}</th><th>${t('Medicación')}</th><th class="hidden sm:table-cell">${t('Fecha')}</th><th>${t('Estado')}</th><th class="der"><span class="sr-only">${t('Acciones')}</span></th></tr></thead>
      <tbody>${agenda
        .map(
          (a, i) => `<tr>
          <td data-etiqueta="${t('Mascota')}"><a class="font-medium hover:underline" href="/historial.html?id=${a.mascota_id}">${esc(a.mascota)}</a></td>
          <td data-etiqueta="${t('Medicación')}"><span class="flex items-center gap-2 min-w-0">${icono(ICONO_TIPO[a.tipo] || 'medication', 'text-on-surface-variant', 18)}
            <span class="min-w-0"><span class="block">${esc(a.nombre)}</span>
            <span class="block text-body-sm text-on-surface-variant">${tipoLegible(a.tipo)}${a.dosis ? ` · ${esc(a.dosis)}` : ''}</span></span></span></td>
          <td data-etiqueta="${t('Fecha')}" class="hidden sm:table-cell num whitespace-nowrap">${fechaYHora(a.proxima_fecha, a.proxima_hora)}</td>
          <td data-etiqueta="${t('Estado')}">${insigniaDosis(a.proxima_fecha, a.proxima_hora, a.zona)}</td>
          <td class="der acciones"><button type="button" class="btn btn-secundario btn-sm" data-aplicar="${i}" title="${t('Registrar dosis aplicada')}">${icono('check')}<span class="sm:hidden md:inline">${t('Registrar')}</span></button></td>
        </tr>`
        )
        .join('')}</tbody></table></div>`;
  }

  // ============================================================ MASCOTAS
  async function vistaMascotas(params, vigente) {
    const conBaja = params.get('bajas') === '1';
    const lista = await api(`/api/mascotas${conBaja ? '?incluirBaja=1' : ''}`);
    if (!vigente()) return;
    const vivas = lista.filter((m) => m.activo && !m.fecha_deceso).length;
    contenido.innerHTML = `
      ${encabezado(
        t('Mascotas'),
        plural(vivas, '{n} mascota activa', '{n} mascotas activas'),
        `<label class="btn btn-fantasma"><input type="checkbox" class="casilla" data-bajas ${conBaja ? 'checked' : ''}>${t('Mostrar dadas de baja')}</label>
         <button type="button" class="btn btn-primario" data-alta>${icono('add')}${t('Dar de alta')}</button>`
      )}
      ${
        lista.length
          ? `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 entrada-escalonada">${lista.map(tarjetaMascota).join('')}</div>`
          : `<div class="tarjeta">${estadoVacio({
              icono: 'pets',
              titulo: conBaja ? t('No hay mascotas registradas') : t('No hay mascotas activas'),
              texto: t('Dá de alta a tu mascota para empezar a registrar su salud.'),
              accion: `<button type="button" class="btn btn-primario" data-alta>${icono('add')}${t('Dar de alta')}</button>`,
            })}</div>`
      }`;
    contenido.querySelector('[data-bajas]').addEventListener('change', (e) => {
      location.hash = e.target.checked ? '#mascotas?bajas=1' : '#mascotas';
    });
    contenido.querySelectorAll('[data-alta]').forEach((b) => b.addEventListener('click', abrirAlta));
  }

  function tarjetaMascota(m) {
    const baja = !m.activo || m.fecha_deceso;
    const estado = m.fecha_deceso
      ? insignia(t('Deceso'), 'neutra', 'local_florist')
      : !m.activo
        ? insignia(t('De baja'), 'neutra', 'archive')
        : '';
    const edad = edadTexto(m.fecha_nacimiento);
    return `<a href="/historial.html?id=${m.id}" class="tarjeta foco p-4 flex flex-col gap-4 no-underline transition-shadow hover:shadow-lg ${baja ? 'opacity-75' : ''}">
      <div class="flex items-start gap-3">
        ${avatarMascota(m, 'w-14 h-14')}
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap"><h2 class="text-headline-md truncate">${esc(m.nombre)}</h2>${estado}</div>
          <p class="text-body-md text-on-surface-variant">${esc(t(m.tipo_animal))}${edad ? ` · ${edad}` : ''}</p>
          ${m.dueno ? `<p class="mt-1">${UI.insignia(t('De {nombre}', { nombre: m.dueno }), 'info', 'group')}</p>` : ''}
        </div>
        ${icono('chevron_right', 'text-outline')}
      </div>
      <dl class="grid grid-cols-3 gap-2 panel-suave p-3">
        <div><dt class="etiqueta">${t('Peso')}</dt><dd class="text-label-md mt-1 num">${kg(m.peso_kg)}</dd></div>
        <div><dt class="etiqueta">${t('Medicación')}</dt><dd class="text-label-md mt-1">${m.cant_medicaciones}</dd></div>
        <div><dt class="etiqueta">${t('Enfermedades')}</dt><dd class="text-label-md mt-1">${m.cant_enfermedades}</dd></div>
      </dl>
      <div class="flex items-center justify-between gap-2 text-body-sm flex-wrap">
        <span class="text-on-surface-variant">${t('Próxima dosis')}</span>
        ${
          m.proxima_dosis && !baja
            ? `<span class="flex items-center gap-2"><span class="num">${fecha(m.proxima_dosis)}</span>${insigniaDosis(m.proxima_dosis)}</span>`
            : '<span class="text-on-surface-variant">' + t('Sin programar') + '</span>'
        }
      </div>
    </a>`;
  }

  // ------------------------------------------------------------ alta guiada
  const TIPOS_ANIMAL = ['Perro', 'Gato', 'Conejo', 'Hurón', 'Hámster', 'Cobayo', 'Ave', 'Tortuga', 'Pez'].map((x) => t(x));
  const OPC_ESTADO_ENF = [['activa', t('Activa')], ['cronica', t('Crónica')], ['tratada', t('Tratada')]];
  const PLANTILLAS_MED = [
    { texto: t('Antiparasitario mensual'), tipo: 'antiparasitario', nombre: t('Antiparasitario'), frecuencia_valor: '1', frecuencia_unidad: 'meses' },
    { texto: t('Pipeta cada 3 meses'), tipo: 'antiparasitario', nombre: t('Pipeta'), frecuencia_valor: '3', frecuencia_unidad: 'meses' },
    { texto: t('Vacuna anual'), tipo: 'vacuna', nombre: t('Vacuna'), frecuencia_valor: '1', frecuencia_unidad: 'anios' },
    { texto: t('Otra medicación'), tipo: 'tratamiento', nombre: '', frecuencia_valor: '', frecuencia_unidad: 'dias' },
  ];
  const PASOS = [t('Datos'), t('Intervenciones'), t('Enfermedades'), t('Medicación'), t('Confirmar')];
  const ULTIMO = PASOS.length - 1;
  // Medicación de una intervención o enfermedad: casi siempre un tratamiento.
  const MED_ASOCIADA = { nueva: { tipo: 'tratamiento' }, anidado: true, placeholder: t('Ej.: Amoxicilina, Meloxicam') };

  function abrirAlta() {
    const st = {
      paso: 0,
      datos: { nombre: '', tipo_animal: '', fecha_nacimiento: '', peso_kg: '', tipo_alimento: '', alergias: '', notas: '' },
      foto: null,
      fotoUrl: null,
      castrado: '',
      fechaCastracion: '',
      intervenciones: [], // { tipo, nombre, fecha, medicaciones: [] }
      enfermedades: [], // { nombre, estado, fecha_diagnostico, medicaciones: [] }
      medicaciones: [], // el resto: antiparasitarios, vacunas, tratamientos sin enfermedad
    };
    const m = abrirModal({
      titulo: t('Dar de alta una mascota'),
      subtitulo: t('Te vamos a preguntar por sus datos, sus intervenciones, sus enfermedades y su medicación.'),
      ancho: true,
      cuerpo: '<div data-alta></div>',
      alCerrar: () => st.fotoUrl && URL.revokeObjectURL(st.fotoUrl),
    });
    const raiz = m.cuerpo.querySelector('[data-alta]');
    pintar();

    function pasos() {
      return `<ol class="flex items-center gap-2 mb-6">${PASOS.map((p, i) => {
        const hecho = i < st.paso;
        const actual = i === st.paso;
        const clase = hecho
          ? 'bg-primary text-on-primary'
          : actual
            ? 'bg-primary-container text-on-primary-container'
            : 'bg-surface-container-high text-on-surface-variant';
        return `<li class="flex items-center gap-2 ${i < PASOS.length - 1 ? 'flex-1' : ''}" ${actual ? 'aria-current="step"' : ''}>
          <span class="w-7 h-7 shrink-0 rounded-full grid place-items-center text-label-md ${clase}">${hecho ? icono('check', '', 16) : i + 1}</span>
          <span class="text-label-md hidden sm:inline ${actual ? '' : 'text-on-surface-variant'}">${p}</span>
          ${i < PASOS.length - 1 ? '<span class="flex-1 h-px bg-borde min-w-[0.75rem]"></span>' : ''}
        </li>`;
      }).join('')}</ol>`;
    }

    function pintar() {
      const cuerpos = [pasoDatos, pasoIntervenciones, pasoEnfermedades, pasoMedicacion, pasoConfirmar];
      raiz.innerHTML = `${pasos()}
        <form novalidate class="flex flex-col gap-5">
          <div data-error hidden></div>
          ${cuerpos[st.paso]()}
          <div class="flex items-center justify-between gap-2 pt-4 border-t border-borde">
            ${st.paso > 0 ? `<button type="button" class="btn btn-secundario" data-atras>${icono('arrow_back')}${t('Atrás')}</button>` : '<span></span>'}
            <button type="submit" class="btn btn-primario">${st.paso === ULTIMO ? `${icono('check')}${t('Dar de alta')}` : `${t('Siguiente')}${icono('arrow_forward')}`}</button>
          </div>
        </form>`;
      const form = raiz.querySelector('form');
      enlazar(form);
      const atras = form.querySelector('[data-atras]');
      if (atras) atras.addEventListener('click', () => irA(st.paso - 1));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        avanzar(form);
      });
      const primero = form.querySelector('input:not([type=file]):not([type=radio]), select');
      if (primero && st.paso < ULTIMO) primero.focus();
    }

    function irA(n) {
      st.paso = n;
      pintar();
      m.fondo.scrollTop = 0;
    }

    function error(form, texto) {
      const el = form.querySelector('[data-error]');
      el.hidden = false;
      el.className = 'flex items-start gap-2 rounded-lg px-3 py-2 text-body-md bg-error/10 text-error';
      el.innerHTML = `${icono('error', '', 18)}<span>${esc(texto)}</span>`;
    }

    // ---- paso 1: datos
    function pasoDatos() {
      const d = st.datos;
      return `<div class="grid grid-cols-1 sm:grid-cols-[auto,1fr] gap-5">
        <div class="flex flex-col items-center gap-2">
          <label class="w-28 h-28 rounded-xl border border-dashed border-outline-variant bg-surface-container-low grid place-items-center overflow-hidden cursor-pointer focus-within:ring-2 focus-within:ring-primary">
            ${
              st.fotoUrl
                ? `<img src="${st.fotoUrl}" alt="${t('Foto elegida')}" class="w-full h-full object-cover">`
                : `<span class="flex flex-col items-center gap-1 text-body-sm text-on-surface-variant">${icono('add_a_photo', '', 26)}${t('Agregar foto')}</span>`
            }
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="sr-only" data-foto aria-label="${t('Foto de la mascota')}">
          </label>
          ${st.foto ? `<button type="button" class="btn btn-fantasma btn-sm" data-quitar-foto>${t('Quitar foto')}</button>` : '<span class="text-body-sm text-on-surface-variant">' + t('Opcional') + '</span>'}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4" data-datos>
          ${htmlCampo({ nombre: 'nombre', etiqueta: t('Nombre'), requerido: true, attrs: 'maxlength="120"' }, d.nombre)}
          ${htmlCampo({ nombre: 'tipo_animal', etiqueta: t('Tipo de animal'), requerido: true, placeholder: t('Perro, gato, conejo...'), attrs: 'list="lista-tipos" maxlength="60"' }, d.tipo_animal)}
          ${htmlCampo({ nombre: 'fecha_nacimiento', etiqueta: t('Fecha de nacimiento'), tipo: 'date', attrs: `max="${Fechas.hoyISO()}"` }, d.fecha_nacimiento)}
          ${htmlCampo({ nombre: 'peso_kg', etiqueta: t('Peso (kg)'), tipo: 'number', attrs: 'min="0.01" max="999" step="0.01" inputmode="decimal"' }, d.peso_kg)}
          ${htmlCampo({ nombre: 'tipo_alimento', etiqueta: t('Alimento'), ancho: 'completo', placeholder: t('Marca o tipo de balanceado, dieta casera...'), attrs: 'maxlength="160"' }, d.tipo_alimento)}
          ${htmlCampo({ nombre: 'alergias', etiqueta: t('Alergias'), ancho: 'completo', placeholder: t('Ej.: penicilina, pollo'), attrs: 'maxlength="500"', ayuda: t('Se muestran cada vez que le das o le cargás un remedio.') }, d.alergias)}
          ${htmlCampo({ nombre: 'notas', etiqueta: t('Observaciones'), tipo: 'textarea', ancho: 'completo', placeholder: t('Carácter, cuidados especiales...') }, d.notas)}
        </div>
      </div>
      <datalist id="lista-tipos">${TIPOS_ANIMAL.map((x) => `<option value="${x}">`).join('')}</datalist>`;
    }

    // ---- paso 2: intervenciones
    function pasoIntervenciones() {
      const opcion = (valor, texto) => `<label class="block">
          <input type="radio" name="castrado" value="${valor}" class="peer sr-only" ${st.castrado === valor ? 'checked' : ''}>
          <span class="btn btn-secundario w-full peer-checked:bg-primary-container peer-checked:text-on-primary-container peer-checked:border-transparent peer-focus-visible:ring-2 peer-focus-visible:ring-primary">${texto}</span>
        </label>`;
      return `<fieldset class="flex flex-col gap-3">
          <legend class="rotulo mb-3">${t('¿Está castrado/a o esterilizado/a?')}</legend>
          <div class="grid grid-cols-3 gap-2">${opcion('si', t('Sí'))}${opcion('no', t('No'))}${opcion('nose', t('No sé'))}</div>
          <div class="grid sm:grid-cols-2 gap-4" data-fecha-castracion ${st.castrado === 'si' ? '' : 'hidden'}>
            ${htmlCampo({ nombre: 'fechaCastracion', etiqueta: t('Fecha de la castración'), tipo: 'date', attrs: `max="${Fechas.hoyISO()}"`, ayuda: t('Si no la sabés, dejala vacía.') }, st.fechaCastracion)}
          </div>
        </fieldset>
        <div class="flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <p class="rotulo">${t('¿Tuvo otras cirugías o intervenciones?')}</p>
            <button type="button" class="btn btn-secundario btn-sm shrink-0" data-agregar-int>${icono('add')}${t('Agregar')}</button>
          </div>
          ${
            st.intervenciones.length
              ? st.intervenciones
                  .map(
                    (it, i) => `<div class="panel-suave p-3 sm:p-4 flex flex-col gap-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="etiqueta">${t('Intervención {n}', { n: i + 1 })}</span>
                  <button type="button" class="btn btn-fantasma btn-sm btn-icono" data-quitar-int="${i}" aria-label="${t('Quitar intervención {n}', { n: i + 1 })}">${icono('delete')}</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-[8.5rem,1fr,10rem] gap-3 sm:items-end">
                  ${htmlCampo({ nombre: `int-tipo-${i}`, etiqueta: t('Tipo'), tipo: 'select', opciones: [['cirugia', t('Cirugía')], ['otro', t('Otra')]], attrs: `data-int="${i}" data-campo="tipo"` }, it.tipo)}
                  ${htmlCampo({ nombre: `int-nombre-${i}`, etiqueta: t('Cuál'), requerido: true, placeholder: t('Ej.: extracción dental'), attrs: `data-int="${i}" data-campo="nombre" maxlength="160"` }, it.nombre)}
                  ${htmlCampo({ nombre: `int-fecha-${i}`, etiqueta: t('Fecha'), tipo: 'date', attrs: `data-int="${i}" data-campo="fecha" max="${Fechas.hoyISO()}"` }, it.fecha)}
                </div>
                <div data-meds-int="${i}"></div>
              </div>`
                  )
                  .join('')
              : '<p class="text-body-md text-on-surface-variant">' + t('Ninguna cargada. Si no tuvo, seguí al paso siguiente.') + '</p>'
          }
        </div>`;
    }

    // ---- paso 3: enfermedades, cada una con la medicación que le indicaron
    function pasoEnfermedades() {
      return `<div class="flex items-start justify-between gap-2">
          <div>
            <p class="rotulo">${t('¿Tiene alguna enfermedad diagnosticada?')}</p>
            <p class="ayuda mt-1">${t('Cargá cada diagnóstico con la medicación que le indicaron: puede ser más de una.')}</p>
          </div>
          <button type="button" class="btn btn-secundario btn-sm shrink-0" data-agregar-enf>${icono('add')}${t('Agregar')}</button>
        </div>
        ${
          st.enfermedades.length
            ? st.enfermedades
                .map(
                  (en, i) => `<div class="panel-suave p-3 sm:p-4 flex flex-col gap-3">
              <div class="flex items-center justify-between gap-2">
                <span class="etiqueta">${t('Enfermedad {n}', { n: i + 1 })}</span>
                <button type="button" class="btn btn-fantasma btn-sm btn-icono" data-quitar-enf="${i}" aria-label="${t('Quitar enfermedad {n}', { n: i + 1 })}">${icono('delete')}</button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-[1fr,8.5rem,10rem] gap-3 sm:items-end">
                ${htmlCampo({ nombre: `enf-nombre-${i}`, etiqueta: t('Cuál'), requerido: true, placeholder: t('Ej.: Otitis, Dermatitis'), attrs: `data-enf="${i}" data-campo="nombre" maxlength="160"` }, en.nombre)}
                ${htmlCampo({ nombre: `enf-estado-${i}`, etiqueta: t('Estado'), tipo: 'select', opciones: OPC_ESTADO_ENF, attrs: `data-enf="${i}" data-campo="estado"` }, en.estado)}
                ${htmlCampo({ nombre: `enf-fecha-${i}`, etiqueta: t('Diagnóstico'), tipo: 'date', attrs: `data-enf="${i}" data-campo="fecha_diagnostico" max="${Fechas.hoyISO()}"` }, en.fecha_diagnostico)}
              </div>
              <div data-meds-enf="${i}"></div>
            </div>`
                )
                .join('')
            : '<p class="text-body-md text-on-surface-variant">' + t('Ninguna cargada. Si no tiene, seguí al paso siguiente.') + '</p>'
        }`;
    }

    // ---- paso 4: el resto de la medicación y su frecuencia
    function pasoMedicacion() {
      const yaCargadas = st.intervenciones.concat(st.enfermedades).some((r) => r.medicaciones.length);
      return `<div>
          <p class="rotulo">${yaCargadas ? t('¿Toma alguna otra medicación, antiparasitario o vacuna?') : t('¿Toma alguna medicación, antiparasitario o vacuna?')}</p>
          <p class="ayuda mt-1">${t('Contanos cada cuánto se aplica: calculamos la próxima dosis y te avisamos por correo antes.')}</p>
        </div>
        <div class="flex flex-wrap gap-2">${PLANTILLAS_MED.map((p, i) => `<button type="button" class="sugerencia" data-plantilla="${i}">${icono('add', '', 14)} ${p.texto}</button>`).join('')}</div>
        <div data-meds-general></div>`;
    }

    // ---- paso 5: confirmar
    function intervencionesFinales() {
      const lista = [];
      if (st.castrado === 'si') lista.push({ tipo: 'castracion', nombre: t('Castración'), fecha: st.fechaCastracion, medicaciones: [] });
      return lista.concat(st.intervenciones);
    }

    function lineaMedicacion(md) {
      const frec = Fechas.describirFrecuencia(md.frecuencia_valor, md.frecuencia_unidad);
      const p = Fechas.proximaDosis(md.fecha_aplicacion, md.hora_aplicacion, md.frecuencia_valor, md.frecuencia_unidad);
      const ultimaHora = frec && Fechas.esPorHoras(md.frecuencia_unidad) ? md.hora_aplicacion : '';
      return `<li class="flex items-start gap-2 text-body-md">${icono(ICONO_TIPO[md.tipo] || 'medication', 'text-on-surface-variant mt-0.5', 18)}
        <span><span class="font-medium">${esc(md.nombre)}</span> <span class="text-on-surface-variant">· ${tipoLegible(md.tipo)}${md.dosis ? ` · ${esc(md.dosis)}` : ''}${frec ? ` · ${frec}` : ''}</span>
        <span class="block text-body-sm text-on-surface-variant">${t('Última:')} ${fechaYHora(md.fecha_aplicacion, ultimaHora)}${p ? ` · ${t('Próxima:')} ${fechaYHora(p.fecha, p.hora)}` : ''}</span></span></li>`;
    }

    // La medicación de una intervención o enfermedad, debajo de ella y con sangría.
    const medicacionDe = (r) =>
      r.medicaciones.length ? `<ul class="flex flex-col gap-2 mt-2 pl-6">${r.medicaciones.map(lineaMedicacion).join('')}</ul>` : '';

    function pasoConfirmar() {
      const d = st.datos;
      const edad = edadTexto(d.fecha_nacimiento);
      const ints = intervencionesFinales();
      const fila = (etiqueta, valor) => `<div><dt class="etiqueta">${etiqueta}</dt><dd class="text-body-md mt-1">${valor}</dd></div>`;
      return `<div class="flex items-center gap-4">
          ${st.fotoUrl ? `<img src="${st.fotoUrl}" alt="" class="w-16 h-16 rounded-xl object-cover">` : avatarMascota({ nombre: d.nombre }, 'w-16 h-16')}
          <div><p class="text-headline-md">${esc(d.nombre)}</p><p class="text-body-md text-on-surface-variant">${esc(t(d.tipo_animal))}${edad ? ` · ${edad}` : ''}</p></div>
        </div>
        <dl class="grid grid-cols-2 sm:grid-cols-3 gap-4 panel-suave p-4">
          ${fila(t('Nacimiento'), fecha(d.fecha_nacimiento))}
          ${fila(t('Peso'), d.peso_kg ? kg(d.peso_kg) : '—')}
          ${fila(t('Alimento'), esc(d.tipo_alimento) || '—')}
          ${d.alergias.trim() ? `<div class="col-span-2 sm:col-span-3">${UI.notaAlergias(d.alergias.trim())}</div>` : ''}
        </dl>
        <div>
          <p class="etiqueta mb-2">${t('Intervenciones')}</p>
          ${
            ints.length
              ? `<ul class="flex flex-col gap-2">${ints.map((it) => `<li><span class="flex items-center gap-2 text-body-md">${icono(ICONO_TIPO[it.tipo] || 'medical_services', 'text-on-surface-variant', 18)}${esc(it.nombre)}<span class="text-on-surface-variant">· ${it.fecha ? fecha(it.fecha) : t('sin fecha')}</span></span>${medicacionDe(it)}</li>`).join('')}</ul>`
              : `<p class="text-body-md text-on-surface-variant">${st.castrado === 'no' ? t('No está castrado/a y no tuvo intervenciones.') : t('Ninguna.')}</p>`
          }
        </div>
        <div>
          <p class="etiqueta mb-2">${t('Enfermedades')}</p>
          ${
            st.enfermedades.length
              ? `<ul class="flex flex-col gap-2">${st.enfermedades.map((en) => `<li><span class="flex items-center gap-2 text-body-md flex-wrap">${icono('stethoscope', 'text-on-surface-variant', 18)}${esc(en.nombre)}<span class="text-on-surface-variant">· ${tipoLegible(en.estado)}${en.fecha_diagnostico ? ` · ${t('desde {fecha}', { fecha: fecha(en.fecha_diagnostico) })}` : ''}</span></span>${medicacionDe(en)}</li>`).join('')}</ul>`
              : '<p class="text-body-md text-on-surface-variant">' + t('Ninguna.') + '</p>'
          }
        </div>
        <div>
          <p class="etiqueta mb-2">${ints.concat(st.enfermedades).some((r) => r.medicaciones.length) ? t('Otra medicación') : t('Medicación')}</p>
          ${
            st.medicaciones.length
              ? `<ul class="flex flex-col gap-2">${st.medicaciones.map(lineaMedicacion).join('')}</ul>`
              : '<p class="text-body-md text-on-surface-variant">' + t('No toma medicación.') + '</p>'
          }
        </div>`;
    }

    // ---- eventos de cada paso (sin repintar al escribir, para no perder el foco)
    function enlazar(form) {
      const datos = form.querySelector('[data-datos]');
      if (datos) {
        datos.addEventListener('input', (e) => {
          if (e.target.name in st.datos) st.datos[e.target.name] = e.target.value;
        });
      }
      const foto = form.querySelector('[data-foto]');
      if (foto) {
        foto.addEventListener('change', () => {
          const f = foto.files[0];
          if (!f) return;
          if (f.size > 5 * 1024 * 1024) return error(form, t('La foto supera los 5 MB.'));
          if (st.fotoUrl) URL.revokeObjectURL(st.fotoUrl);
          st.foto = f;
          st.fotoUrl = URL.createObjectURL(f);
          pintar();
        });
      }
      const quitarFoto = form.querySelector('[data-quitar-foto]');
      if (quitarFoto) {
        quitarFoto.addEventListener('click', () => {
          URL.revokeObjectURL(st.fotoUrl);
          st.foto = null;
          st.fotoUrl = null;
          pintar();
        });
      }

      form.querySelectorAll('input[name=castrado]').forEach((r) =>
        r.addEventListener('change', () => {
          st.castrado = r.value;
          form.querySelector('[data-fecha-castracion]').hidden = r.value !== 'si';
        })
      );
      const fc = form.querySelector('[name=fechaCastracion]');
      if (fc) fc.addEventListener('input', () => (st.fechaCastracion = fc.value));

      const agregarInt = form.querySelector('[data-agregar-int]');
      if (agregarInt) {
        agregarInt.addEventListener('click', () => {
          st.intervenciones.push({ tipo: 'cirugia', nombre: '', fecha: '', medicaciones: [] });
          pintar();
        });
      }
      form.querySelectorAll('[data-quitar-int]').forEach((b) =>
        b.addEventListener('click', () => {
          st.intervenciones.splice(Number(b.dataset.quitarInt), 1);
          pintar();
        })
      );
      form.querySelectorAll('[data-int]').forEach((el) =>
        el.addEventListener('input', () => (st.intervenciones[el.dataset.int][el.dataset.campo] = el.value))
      );

      form.querySelectorAll('[data-meds-int]').forEach((el) =>
        UI.editorMedicaciones(el, st.intervenciones[el.dataset.medsInt].medicaciones, MED_ASOCIADA)
      );

      const agregarEnf = form.querySelector('[data-agregar-enf]');
      if (agregarEnf) {
        agregarEnf.addEventListener('click', () => {
          st.enfermedades.push({ nombre: '', estado: 'activa', fecha_diagnostico: '', medicaciones: [] });
          pintar();
          const nueva = raiz.querySelector(`[data-enf="${st.enfermedades.length - 1}"][data-campo="nombre"]`);
          if (nueva) nueva.focus();
        });
      }
      form.querySelectorAll('[data-quitar-enf]').forEach((b) =>
        b.addEventListener('click', () => {
          st.enfermedades.splice(Number(b.dataset.quitarEnf), 1);
          pintar();
        })
      );
      form.querySelectorAll('[data-enf]').forEach((el) => {
        const guardar = () => (st.enfermedades[el.dataset.enf][el.dataset.campo] = el.value);
        el.addEventListener('input', guardar);
        el.addEventListener('change', guardar);
      });
      form.querySelectorAll('[data-meds-enf]').forEach((el) =>
        UI.editorMedicaciones(el, st.enfermedades[el.dataset.medsEnf].medicaciones, MED_ASOCIADA)
      );

      const general = form.querySelector('[data-meds-general]');
      if (general) {
        // Sin botón propio: se agrega desde las plantillas (la última es "Otra medicación").
        const editor = UI.editorMedicaciones(general, st.medicaciones, {
          agregar: null,
          vacio: t('Sin medicación cargada. Si no toma nada, seguí al paso siguiente.'),
        });
        form.querySelectorAll('[data-plantilla]').forEach((b) =>
          b.addEventListener('click', () => {
            const { texto, ...p } = PLANTILLAS_MED[b.dataset.plantilla];
            editor.sumar(p); // el nombre de la plantilla queda seleccionado: al escribir se reemplaza
          })
        );
      }
    }

    function validar(form) {
      if (st.paso === 0) {
        if (!st.datos.nombre.trim()) return t('Falta el nombre.');
        if (!st.datos.tipo_animal.trim()) return t('Falta el tipo de animal.');
      }
      if (st.paso === 1) {
        for (let i = 0; i < st.intervenciones.length; i++) {
          const it = st.intervenciones[i];
          if (!it.nombre.trim()) return t('Intervención {n}: escribí cuál fue o quitala.', { n: i + 1 });
          const p = UI.validarMedicaciones(it.medicaciones, t('Intervención {n}, medicación', { n: i + 1 }));
          if (p) return p;
        }
      }
      if (st.paso === 2) {
        for (let i = 0; i < st.enfermedades.length; i++) {
          const en = st.enfermedades[i];
          if (!en.nombre.trim()) return t('Enfermedad {n}: escribí cuál es o quitala.', { n: i + 1 });
          const p = UI.validarMedicaciones(en.medicaciones, t('Enfermedad {n}, medicación', { n: i + 1 }));
          if (p) return p;
        }
      }
      if (st.paso === 3) {
        const p = UI.validarMedicaciones(st.medicaciones);
        if (p) return p;
      }
      return form.checkValidity() ? null : t('Revisá los datos marcados.');
    }

    async function avanzar(form) {
      const problema = validar(form);
      if (problema) return error(form, problema);
      if (st.paso < ULTIMO) return irA(st.paso + 1);

      const boton = form.querySelector('[type=submit]');
      boton.disabled = true;
      try {
        const conMedicacion = ({ medicaciones, ...r }) => ({ ...r, medicaciones: UI.medicacionesParaEnviar(medicaciones) });
        const cuerpo = {
          ...st.datos,
          intervenciones: intervencionesFinales().map(conMedicacion),
          enfermedades: st.enfermedades.map(conMedicacion),
          medicaciones: UI.medicacionesParaEnviar(st.medicaciones),
        };
        const { id } = await api('/api/mascotas', { metodo: 'POST', cuerpo });
        Estado.mascotas = null;
        if (st.foto) {
          try {
            await api(`/api/mascotas/${id}/foto`, { metodo: 'POST', archivo: st.foto });
          } catch (e) {
            avisar(t('La mascota se dio de alta, pero la foto no se pudo subir: {error}', { error: e.message }), 'error');
          }
        }
        UI.recordarMascota(id);
        location.href = `/historial.html?id=${id}`;
      } catch (e) {
        error(form, e.message);
        boton.disabled = false;
      }
    }
  }

  // ============================================================ MEDICACIÓN Y VACUNAS
  const FILTROS = [['', t('Todas')], ['antiparasitario', t('Antiparasitarios')], ['vacuna', t('Vacunas')], ['tratamiento', t('Tratamientos')], ['otro', t('Otras')]];

  // Dosis y, si se indicó para una enfermedad o intervención, para cuál.
  function detalleMed(md) {
    const para = md.enfermedad || md.intervencion;
    const stock = UI.estadoStock(md);
    const partes = [esc(md.dosis), para ? t('Para {cosa}', { cosa: esc(para) }) : '', stock ? stock.queda : ''].filter(Boolean);
    return partes.length ? `<span class="block text-body-sm text-on-surface-variant">${partes.join(' · ')}</span>` : '';
  }

  async function vistaMedicacion(params, vigente) {
    const tipo = FILTROS.some(([v]) => v === params.get('tipo')) ? params.get('tipo') : '';
    const lista = await api(`/api/medicaciones${tipo ? `?tipo=${tipo}` : ''}`);
    if (!vigente()) return;
    const atrasadas = lista.filter((md) => UI.estadoDosis(md.proxima_fecha, md.proxima_hora, md.zona).atrasada).length;

    contenido.innerHTML = `
      ${encabezado(t('Medicación y vacunas'), t('Todas las dosis de tus mascotas, ordenadas por la próxima fecha.'))}
      <div class="flex gap-2 mb-4 overflow-x-auto sin-barra" aria-label="${t('Filtrar por tipo')}">
        ${FILTROS.map(([v, txt]) => `<a class="pestana no-underline" aria-selected="${v === tipo}" href="#medicacion${v ? `?tipo=${v}` : ''}">${txt}</a>`).join('')}
      </div>
      ${
        atrasadas
          ? `<div class="flex items-center gap-2 rounded-xl px-4 py-3 mb-4 bg-error/10 text-error text-body-md" role="status">${icono('error', '', 18)}
              ${plural(atrasadas, '{n} dosis está atrasada. Cuando la apliques, tocá "Registrar".', '{n} dosis están atrasadas. Cuando las apliques, tocá "Registrar".')}</div>`
          : ''
      }
      <div class="tarjeta overflow-hidden">${
        lista.length
          ? `<div class="overflow-x-auto"><table class="tabla tabla-movil">
              <thead><tr><th>${t('Mascota')}</th><th>${t('Medicación')}</th><th class="hidden md:table-cell">${t('Tipo')}</th>
              <th class="hidden xl:table-cell">${t('Frecuencia')}</th><th class="hidden md:table-cell">${t('Última')}</th><th>${t('Próxima dosis')}</th>
              <th class="der"><span class="sr-only">${t('Acciones')}</span></th></tr></thead>
              <tbody>${lista
                .map(
                  (md, i) => `<tr>
                  <td data-etiqueta="${t('Mascota')}"><a class="font-medium hover:underline" href="/historial.html?id=${md.mascota_id}">${esc(md.mascota)}</a></td>
                  <td data-etiqueta="${t('Medicación')}"><span><span class="block">${esc(md.nombre)}</span>${detalleMed(md)}</span></td>
                  <td data-etiqueta="${t('Tipo')}" class="hidden md:table-cell"><span class="flex items-center gap-1.5">${icono(ICONO_TIPO[md.tipo] || 'medication', 'text-on-surface-variant', 18)}${tipoLegible(md.tipo)}</span></td>
                  <td data-etiqueta="${t('Frecuencia')}" class="hidden xl:table-cell">${Fechas.describirFrecuencia(md.frecuencia_valor, md.frecuencia_unidad) || '<span class="text-on-surface-variant">' + t('Sin frecuencia') + '</span>'}</td>
                  <td data-etiqueta="${t('Última')}" class="hidden md:table-cell num">${fechaYHora(md.fecha_aplicacion, md.hora_aplicacion)}</td>
                  <td data-etiqueta="${t('Próxima dosis')}"><span class="flex flex-col items-end sm:items-start gap-1">${md.proxima_fecha ? `<span class="num">${fechaYHora(md.proxima_fecha, md.proxima_hora)}</span>` : ''}${insigniaDosis(md.proxima_fecha, md.proxima_hora, md.zona)}</span></td>
                  <td class="der acciones"><button type="button" class="btn btn-secundario btn-sm" data-aplicar="${i}" title="${t('Registrar dosis aplicada')}">${icono('check')}<span>${t('Registrar')}</span></button></td>
                </tr>`
                )
                .join('')}</tbody></table></div>`
          : estadoVacio({
              icono: 'vaccines',
              titulo: tipo ? t('No hay {tipo} cargados', { tipo: FILTROS.find(([v]) => v === tipo)[1].toLowerCase() }) : t('No hay medicación cargada'),
              texto: t('La medicación se carga desde la ficha de cada mascota o al darla de alta.'),
              accion: '<a href="#mascotas" class="btn btn-secundario">' + t('Ir a mascotas') + '</a>',
            })
      }</div>`;

    contenido.querySelectorAll('[data-aplicar]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (await registrarDosis(lista[b.dataset.aplicar])) mostrar();
      })
    );
  }

  // ============================================================ ASISTENTE
  // El historial del chat vive mientras la página esté abierta (sobrevive a cambiar de vista).
  const chat = { mensajes: [], graficos: [], actual: -1, ocupado: false };
  const SUGERENCIAS = [
    t('¿Cuántas mascotas tengo?'),
    t('¿Qué medicación toca pronto?'),
    t('¿Qué dosis están atrasadas?'),
    t('¿Cada cuánto toman la medicación?'),
    t('¿Cuánto pesan?'),
    t('Dosis aplicadas por mes'),
    t('ayuda'),
  ];

  async function vistaAsistente(params, vigente) {
    let primera = null;
    try {
      const lista = await api('/api/mascotas');
      primera = lista[0] && lista[0].nombre;
    } catch (e) { /* las sugerencias genéricas alcanzan */ }
    if (!vigente()) return;
    const sugerencias = primera
      ? [...SUGERENCIAS.slice(0, 4), t('¿Cuánto pesa {nombre}?', { nombre: primera }), t('Contame de {nombre}', { nombre: primera }), t('ayuda')]
      : SUGERENCIAS;

    contenido.innerHTML = `
      ${encabezado(t('Asistente'), t('Preguntá por lo que registraste. Si la respuesta tiene datos, el gráfico aparece a la derecha.'))}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        <section class="tarjeta lg:col-span-6 xl:col-span-5 flex flex-col overflow-hidden min-w-0" aria-label="${t('Conversación')}">
          <div class="flex flex-col gap-3 p-4 overflow-y-auto h-[52vh] min-h-[320px]" data-mensajes aria-live="polite"></div>
          <div class="border-t border-borde p-3 flex flex-col gap-3">
            <div class="flex gap-2 overflow-x-auto sin-barra">${sugerencias.map((s) => `<button type="button" class="sugerencia shrink-0 whitespace-nowrap" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>
            <form class="flex gap-2" data-preguntar>
              <input name="q" class="entrada flex-1 min-w-0" placeholder="${t('Escribí tu pregunta...')}" autocomplete="off" maxlength="500" aria-label="${t('Pregunta')}">
              <button type="submit" class="btn btn-primario">${icono('send')}<span class="hidden sm:inline">${t('Enviar')}</span></button>
            </form>
          </div>
        </section>
        <section class="tarjeta lg:col-span-6 xl:col-span-7 flex flex-col min-w-0" aria-label="${t('Gráfico de la respuesta')}">
          <div class="tarjeta-cabecera"><div class="min-w-0">
            <h2 class="text-headline-md" data-g-titulo>${t('Gráfico')}</h2>
            <p class="text-body-sm text-on-surface-variant mt-0.5" data-g-sub></p>
          </div></div>
          <div class="p-4 sm:p-5" data-g-cuerpo></div>
          <div class="border-t border-borde p-4" data-g-anteriores hidden>
            <p class="etiqueta mb-2">${t('Gráficos anteriores')}</p>
            <div class="flex flex-wrap gap-2" data-g-lista></div>
          </div>
        </section>
      </div>`;

    if (!chat.mensajes.length) {
      chat.mensajes.push({
        rol: 'bot',
        texto: t('Hola. Puedo contarte sobre tus mascotas: próximas dosis, atrasos, frecuencia, vacunas, pesos, enfermedades e intervenciones. Probá con una de las sugerencias o escribí "ayuda".'),
      });
    }
    pintarMensajes();
    pintarGrafico();

    const form = contenido.querySelector('[data-preguntar]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = form.elements.q.value.trim();
      if (!q) return;
      form.elements.q.value = '';
      preguntar(q);
    });
    contenido.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => preguntar(b.dataset.q)));
    form.elements.q.focus();
  }

  function pintarMensajes() {
    const caja = contenido.querySelector('[data-mensajes]');
    if (!caja) return;
    caja.innerHTML = chat.mensajes
      .map((msg) => {
        if (msg.rol === 'usuario') return `<div class="burbuja burbuja-usuario">${esc(msg.texto)}</div>`;
        if (msg.cargando) {
          return `<div class="burbuja burbuja-bot flex items-center gap-2 text-on-surface-variant">${icono('progress_activity', 'girando', 18)}${t('Buscando en tus datos...')}</div>`;
        }
        const ficha = msg.mascota_id
          ? `<a href="/historial.html?id=${msg.mascota_id}" class="mt-2 inline-flex items-center gap-1 text-primary font-medium hover:underline">${t('Ver la ficha')}${icono('chevron_right', '', 16)}</a>`
          : '';
        const grafico =
          msg.grafico != null
            ? `<button type="button" class="mt-2 inline-flex items-center gap-1 text-primary font-medium hover:underline lg:hidden" data-ver-grafico>${icono('bar_chart', '', 16)}${t('Ver gráfico')}</button>`
            : '';
        return `<div class="burbuja burbuja-bot ${msg.error ? 'text-error' : ''}">${esc(msg.texto)}${ficha || grafico ? `<div class="flex flex-wrap gap-x-4">${ficha}${grafico}</div>` : ''}</div>`;
      })
      .join('');
    caja.scrollTop = caja.scrollHeight;
    caja.querySelectorAll('[data-ver-grafico]').forEach((b) =>
      b.addEventListener('click', () => contenido.querySelector('[data-g-cuerpo]').scrollIntoView({ behavior: 'smooth', block: 'start' }))
    );
  }

  function pintarGrafico() {
    const cuerpo = contenido.querySelector('[data-g-cuerpo]');
    if (!cuerpo) return;
    const titulo = contenido.querySelector('[data-g-titulo]');
    const sub = contenido.querySelector('[data-g-sub]');
    const g = chat.graficos[chat.actual];
    if (!g) {
      titulo.textContent = t('Gráfico');
      sub.textContent = '';
      cuerpo.innerHTML = estadoVacio({
        icono: 'bar_chart',
        titulo: t('Todavía no hay gráfico'),
        texto: t('Preguntá por pesos, próximas dosis, atrasos o dosis por mes y el gráfico aparece acá.'),
      });
    } else {
      titulo.textContent = g.spec.titulo || t('Gráfico');
      sub.textContent = t('Respuesta a: "{pregunta}"', { pregunta: g.pregunta });
      Graficos.dibujar(cuerpo, g.spec);
    }
    const anteriores = contenido.querySelector('[data-g-anteriores]');
    const otros = chat.graficos.map((x, i) => ({ x, i })).filter(({ i }) => i !== chat.actual);
    anteriores.hidden = !otros.length;
    contenido.querySelector('[data-g-lista]').innerHTML = otros
      .reverse()
      .map(({ x, i }) => `<button type="button" class="sugerencia" data-g="${i}">${esc(x.spec.titulo || x.pregunta)}</button>`)
      .join('');
    contenido.querySelectorAll('[data-g]').forEach((b) =>
      b.addEventListener('click', () => {
        chat.actual = Number(b.dataset.g);
        pintarGrafico();
      })
    );
  }

  async function preguntar(q) {
    if (chat.ocupado) return;
    chat.ocupado = true;
    chat.mensajes.push({ rol: 'usuario', texto: q });
    const respuesta = { rol: 'bot', cargando: true };
    chat.mensajes.push(respuesta);
    pintarMensajes();
    try {
      const r = await api('/api/asistente', { metodo: 'POST', cuerpo: { pregunta: q } });
      respuesta.cargando = false;
      respuesta.texto = r.respuesta;
      respuesta.mascota_id = r.mascota_id;
      if (r.grafico) {
        chat.graficos.push({ spec: r.grafico, pregunta: q });
        chat.actual = chat.graficos.length - 1;
        respuesta.grafico = chat.actual;
        pintarGrafico();
      }
    } catch (e) {
      respuesta.cargando = false;
      respuesta.error = true;
      respuesta.texto = t('No pude responder: {error}', { error: e.message });
    } finally {
      chat.ocupado = false;
      pintarMensajes();
    }
  }

  // ============================================================ ADMINISTRACIÓN
  // Recursos del servidor (cada 5 s) y cuentas (cada 15 s). El servidor valida que sea admin.
  function duracion(seg) {
    const d = Math.floor(seg / 86400);
    const h = Math.floor((seg % 86400) / 3600);
    const m = Math.floor((seg % 3600) / 60);
    if (d) return `${d} d ${h} h ${m} min`;
    if (h) return `${h} h ${m} min`;
    return `${m} min ${seg % 60} s`;
  }
  const gb = (b) => `${numero(Math.round((b / 1024 ** 3) * 10) / 10)} GB`;
  const mb = (b) => `${numero(Math.round((b / 1024 ** 2) * 10) / 10)} MB`;
  const hora = () =>
    new Date().toLocaleTimeString(Idiomas.LOCALES[UI.idioma], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

  function fechaHora(valor) {
    if (!valor) return '—';
    const [d, h] = String(valor).split(' ');
    return `${fecha(d)}${h ? ` ${h.slice(0, 5)}` : ''}`;
  }

  // Nivel de uso: el color va siempre con su texto (nunca color solo).
  function nivel(p) {
    if (p == null) return { clase: 'neutra', texto: t('Midiendo'), icono: 'hourglass_top', color: 'dato' };
    if (p >= 90) return { clase: 'critico', texto: t('Crítico'), icono: 'error', color: 'critico' };
    if (p >= 75) return { clase: 'aviso', texto: t('Alto'), icono: 'warning', color: 'aviso' };
    return { clase: 'ok', texto: t('Normal'), icono: 'check_circle', color: 'dato' };
  }

  function tarjetaRecurso(etiqueta, porcentaje, detalle) {
    const n = nivel(porcentaje);
    const ancho = Math.min(Math.max(porcentaje || 0, 0), 100);
    return `<div class="tarjeta p-4 flex flex-col gap-3 min-w-0">
      <div class="flex items-center justify-between gap-2"><span class="etiqueta">${etiqueta}</span>${insignia(n.texto, n.clase, n.icono)}</div>
      <p class="text-[2rem] leading-none font-semibold">${porcentaje == null ? '—' : `${numero(porcentaje)} %`}</p>
      <div class="h-2 rounded-full bg-${n.color}/15 overflow-hidden" role="meter" aria-label="${etiqueta}"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${ancho}">
        <div class="h-full rounded-full bg-${n.color}" style="width:${ancho}%"></div>
      </div>
      <p class="text-body-sm text-on-surface-variant truncate" title="${esc(detalle)}">${esc(detalle)}</p>
    </div>`;
  }

  function tarjetaDato(etiqueta, valor, detalle, ic) {
    return `<div class="tarjeta p-4 flex flex-col gap-3 min-w-0">
      <div class="flex items-center justify-between gap-2">
        <span class="etiqueta">${etiqueta}</span>
        <span class="w-8 h-8 rounded-lg grid place-items-center shrink-0 bg-primary/10 text-primary">${icono(ic, '', 18)}</span>
      </div>
      <p class="text-[2rem] leading-none font-semibold break-words">${esc(valor)}</p>
      <p class="text-body-sm text-on-surface-variant" title="${esc(detalle)}">${esc(detalle)}</p>
    </div>`;
  }

  async function vistaAdmin(params, vigente) {
    if (!Estado.usuario || Estado.usuario.rol !== 'admin') {
      contenido.innerHTML = `<div class="tarjeta mt-6">${estadoVacio({
        icono: 'lock',
        titulo: t('Sólo para administradores'),
        texto: t('Tu cuenta no tiene permiso para ver esta sección.'),
        accion: '<a href="#dashboard" class="btn btn-secundario">' + t('Volver al dashboard') + '</a>',
      })}</div>`;
      return;
    }

    contenido.innerHTML = `
      ${encabezado(
        t('Panel de administración'),
        t('Acceso exclusivo · {correo}', { correo: esc(Estado.usuario.email) }),
        `<span class="flex items-center gap-2 text-body-sm text-on-surface-variant">${insignia(t('Tiempo real'), 'ok', 'sensors')}<span class="num" data-actualizado>${t('Actualizando...')}</span></span>`
      )}
      <div data-correo></div>
      <p class="etiqueta mb-3">${t('Consumo de recursos del servidor')}</p>
      <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" data-recursos aria-live="off">${cargando()}</section>
      <p class="etiqueta mt-6 mb-3">${t('Uso de la app')}</p>
      <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" data-uso></section>
      <section class="tarjeta mt-6 overflow-hidden">
        <div class="tarjeta-cabecera">
          <div class="min-w-0"><h2 class="text-headline-md">${t('Cuentas')}</h2>
          <p class="text-body-sm text-on-surface-variant mt-0.5" data-registro></p></div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-secundario btn-sm" data-refrescar>${icono('refresh')}${t('Refrescar')}</button>
            <button type="button" class="btn btn-primario btn-sm" data-agregar-cuenta>${icono('person_add')}${t('Agregar cuenta')}</button>
          </div>
        </div>
        <div data-cuentas>${cargando()}</div>
      </section>`;

    let cuentas = [];

    async function pintarServidor() {
      const s = await api('/api/admin/servidor');
      if (!vigente()) return;
      // Cuenta de envío de los avisos: se configura en el .env del servidor (no desde la app).
      const correo = s.correo;
      contenido.querySelector('[data-correo]').innerHTML = correo.configurado
        ? `<p class="flex items-center gap-2 text-body-sm text-on-surface-variant mb-4">${icono('mark_email_read', 'text-primary', 18)}
            ${t('Avisos por correo activos: salen desde {remitente} · {n} cuenta(s) los reciben.', { remitente: esc(correo.remitente), n: correo.cuentasConAvisos })}</p>`
        : `<div class="flex items-start gap-2.5 rounded-xl px-4 py-3 mb-5 bg-aviso/10 text-aviso text-body-md" role="status">
            ${icono('mail_lock', 'mt-0.5', 18)}
            <div><p class="font-semibold">${t('Los avisos por correo no se están enviando')}</p>
            <p class="mt-0.5">${t('Falta la cuenta de envío del servidor: completá <code>MAIL_USER</code> y <code>MAIL_PASS</code> (con Gmail, una contraseña de aplicación) en el <code>.env</code> y reiniciá la app.')}
            ${t('{n} cuenta(s) esperan avisos; sus dosis quedan pendientes y salen solas al configurarla.', { n: correo.cuentasConAvisos })}</p></div>
          </div>`;
      contenido.querySelector('[data-recursos]').innerHTML =
        tarjetaRecurso('CPU', s.cpu.porcentaje, t('{n} núcleos · {modelo}', { n: s.cpu.nucleos, modelo: s.cpu.modelo })) +
        tarjetaRecurso(t('Memoria RAM'), s.memoria.porcentaje, t('{usada} de {total}', { usada: gb(s.memoria.usada), total: gb(s.memoria.total) })) +
        (s.disco
          ? tarjetaRecurso(t('Disco'), s.disco.porcentaje, t('{libre} libres de {total}', { libre: gb(s.disco.libre), total: gb(s.disco.total) }))
          : tarjetaDato(t('Disco'), '—', t('No se pudo leer el disco'), 'hard_drive')) +
        tarjetaDato(t('Tiempo encendido'), duracion(s.tiempo.app), t('La PC está encendida hace {tiempo}', { tiempo: duracion(s.tiempo.sistema) }), 'timer');
      const c = s.cuentas;
      contenido.querySelector('[data-uso]').innerHTML =
        tarjetaDato(t('Usuarios en línea'), String(c.enLinea), t('Con actividad en los últimos {n} minutos', { n: c.ventanaMinutos }), 'sensors') +
        tarjetaDato(t('Cuentas'), String(c.total), t('{admins} admin · {suspendidas} suspendidas · {pendientes} sin entrar', c), 'group') +
        tarjetaDato(t('Mascotas activas'), String(s.mascotas), t('Sumando todas las cuentas'), 'pets') +
        tarjetaDato(t('Base de datos'), mb(s.base.bytes), t('{version} · {n} archivos ({tamano}) · Node {node}', { version: s.base.version, n: s.subidas.cantidad, tamano: mb(s.subidas.bytes), node: s.proceso.node }), 'database');
      contenido.querySelector('[data-registro]').textContent = c.registroAbierto
        ? t('Registro abierto: cualquier cuenta de Google puede entrar. Las que agregues acá entran con el rol elegido.')
        : t('Registro cerrado: sólo pueden entrar las cuentas agregadas acá.');
      contenido.querySelector('[data-actualizado]').textContent = t('Actualizado {hora}', { hora: hora() });
    }

    function opcionesCuenta(u) {
      if (u.vos || u.adminFijo) return [];
      const ops = [];
      ops.push(
        u.rol === 'admin'
          ? { texto: t('Quitar administrador'), icono: 'remove_moderator', accion: () => cambiar(u, { rol: 'usuario' }) }
          : { texto: t('Hacer administrador'), icono: 'shield_person', accion: () => cambiar(u, { rol: 'admin' }) }
      );
      ops.push(
        u.sin_cargo
          ? { texto: t('Quitar marca de refugio'), icono: 'heart_broken', accion: () => cambiar(u, { sin_cargo: false }) }
          : { texto: t('Marcar como refugio'), icono: 'volunteer_activism', accion: () => cambiar(u, { sin_cargo: true }) }
      );
      ops.push(
        u.estado === 'suspendido'
          ? { texto: t('Reactivar cuenta'), icono: 'lock_open', accion: () => cambiar(u, { estado: 'activo' }) }
          : { texto: t('Suspender cuenta'), icono: 'block', peligro: true, accion: () => cambiar(u, { estado: 'suspendido' }) }
      );
      return ops;
    }

    async function pintarCuentas() {
      cuentas = await api('/api/admin/usuarios');
      if (!vigente()) return;
      const cont = contenido.querySelector('[data-cuentas]');
      cont.innerHTML = `<div class="overflow-x-auto"><table class="tabla tabla-movil">
        <thead><tr><th>${t('Cuenta')}</th><th>${t('Rol')}</th><th>${t('Estado')}</th><th class="der hidden xl:table-cell">${t('Mascotas')}</th><th class="hidden xl:table-cell">${t('Último ingreso')}</th><th>${t('En línea')}</th><th class="der"><span class="sr-only">${t('Acciones')}</span></th></tr></thead>
        <tbody>${cuentas
          .map((u, i) => {
            const nombre = u.nombre || u.email;
            const iniciales = nombre.split(/[\s@.]+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
            const avatar = u.foto_url
              ? `<img src="${esc(u.foto_url)}" alt="" class="w-8 h-8 rounded-full object-cover shrink-0" referrerpolicy="no-referrer">`
              : `<span class="w-8 h-8 rounded-full grid place-items-center bg-primary/10 text-primary text-label-md shrink-0" aria-hidden="true">${esc(iniciales)}</span>`;
            const rol = u.rol === 'admin'
              ? insignia(u.adminFijo ? t('Admin fijo') : 'Admin', 'info', 'shield_person')
              : insignia(t('Usuario'), 'neutra', 'person');
            const refugio = u.sin_cargo ? insignia(t('Refugio'), 'ok', 'volunteer_activism') : '';
            let estado = insignia(t('Activa'), 'ok', 'check_circle');
            if (u.estado === 'suspendido') estado = insignia(t('Suspendida'), 'critico', 'block');
            else if (u.pendiente) estado = insignia(t('Sin entrar'), 'neutra', 'schedule');
            const ops = opcionesCuenta(u);
            return `<tr>
              <td data-etiqueta="${t('Cuenta')}"><span class="flex items-center gap-3 min-w-0">${avatar}
                <span class="min-w-0 text-left"><span class="flex items-center gap-1.5 font-medium"><span class="truncate">${esc(nombre)}</span>${u.vos ? insignia(t('Vos'), 'info') : ''}</span>
                ${u.nombre ? `<span class="block text-body-sm text-on-surface-variant truncate">${esc(u.email)}</span>` : ''}</span></span></td>
              <td data-etiqueta="${t('Rol')}"><span class="inline-flex flex-wrap gap-1.5">${rol}${refugio}</span></td>
              <td data-etiqueta="${t('Estado')}">${estado}</td>
              <td data-etiqueta="${t('Mascotas')}" class="der num hidden xl:table-cell">${u.mascotas}</td>
              <td data-etiqueta="${t('Último ingreso')}" class="num whitespace-nowrap hidden xl:table-cell">${fechaHora(u.ultimo_ingreso)}</td>
              <td data-etiqueta="${t('En línea')}">${
                u.enLinea
                  ? '<span class="inline-flex items-center gap-1.5 text-body-sm"><span class="w-2 h-2 rounded-full bg-primary" aria-hidden="true"></span>' + t('En línea') + '</span>'
                  : `<span class="text-body-sm text-on-surface-variant">${t('No')}</span>`
              }</td>
              <td class="der acciones">${
                ops.length
                  ? `<button type="button" class="btn btn-fantasma btn-sm btn-icono" data-cuenta="${i}" aria-haspopup="menu" aria-expanded="false" aria-label="${t('Acciones para {correo}', { correo: esc(u.email) })}">${icono('more_vert')}</button>`
                  : ''
              }</td>
            </tr>`;
          })
          .join('')}</tbody></table></div>`;
      cont.querySelectorAll('[data-cuenta]').forEach((b) =>
        b.addEventListener('click', () => abrirMenu(b, opcionesCuenta(cuentas[b.dataset.cuenta])))
      );
    }

    async function cambiar(u, cambios) {
      const textos = {
        admin: [t('Hacer administrador'), t('{correo} va a poder ver este panel, agregar cuentas y suspenderlas.', { correo: esc(u.email) }), t('Hacer administrador'), false],
        usuario: [t('Quitar administrador'), t('{correo} deja de ver el panel de administración. Sus mascotas no cambian.', { correo: esc(u.email) }), t('Quitar'), false],
        suspendido: [t('Suspender cuenta'), t('{correo} queda afuera al instante y no puede volver a entrar hasta que la reactives. Sus datos se conservan.', { correo: esc(u.email) }), t('Suspender'), true],
        activo: [t('Reactivar cuenta'), t('{correo} va a poder volver a entrar.', { correo: esc(u.email) }), t('Reactivar'), false],
        refugio: [t('Marcar como refugio'), t('{correo} queda anotada como refugio: nunca se le cobra, ni a los hogares que sume en Familia. Hoy Mi Fauna es gratis para todos, así que para ellos no cambia nada.', { correo: esc(u.email) }), t('Marcar'), false],
        noRefugio: [t('Quitar marca de refugio'), t('{correo} deja de figurar como refugio sin cargo. Sus datos no cambian.', { correo: esc(u.email) }), t('Quitar'), false],
      };
      const marca = cambios.sin_cargo === undefined ? null : cambios.sin_cargo ? 'refugio' : 'noRefugio';
      const [titulo, texto, aceptar, peligro] = textos[marca || cambios.rol || cambios.estado];
      if (!(await confirmar({ titulo, texto, aceptar, peligro }))) return;
      try {
        await api(`/api/admin/usuarios/${u.id}`, { metodo: 'PUT', cuerpo: cambios });
        avisar(t('Cuenta actualizada.'));
        await Promise.all([pintarCuentas(), pintarServidor()]);
      } catch (e) {
        avisar(e.message, 'error');
      }
    }

    contenido.querySelector('[data-refrescar]').addEventListener('click', () =>
      Promise.all([pintarServidor(), pintarCuentas()]).catch((e) => avisar(e.message, 'error'))
    );
    contenido.querySelector('[data-agregar-cuenta]').addEventListener('click', () =>
      formularioModal({
        titulo: t('Agregar cuenta'),
        subtitulo: t('Cuando esa persona entre con Google usando este correo, ya va a tener el rol elegido.'),
        campos: [
          { nombre: 'email', etiqueta: t('Correo de Google'), tipo: 'email', requerido: true, ancho: 'completo', placeholder: 'nombre@gmail.com', attrs: 'autocomplete="off" maxlength="255"' },
          { nombre: 'rol', etiqueta: t('Rol'), tipo: 'select', ancho: 'completo', opciones: [['usuario', t('Usuario: maneja sus propias mascotas')], ['admin', t('Administrador: también ve este panel')]] },
        ],
        valores: { rol: 'usuario' },
        enviar: t('Agregar'),
        alEnviar: async (d) => {
          await api('/api/admin/usuarios', { metodo: 'POST', cuerpo: d });
          avisar(t('Cuenta {correo} agregada.', { correo: d.email }));
          await Promise.all([pintarCuentas(), pintarServidor()]);
        },
      })
    );

    // Actualización periódica: se corta sola al cambiar de vista (vigente) y no pide nada con la pestaña oculta.
    let vuelta = 0;
    const ciclo = async () => {
      if (!vigente()) return;
      if (document.visibilityState === 'visible') {
        try {
          await pintarServidor();
          if (vuelta % 3 === 0) await pintarCuentas();
        } catch (e) {
          const marca = contenido.querySelector('[data-actualizado]');
          if (marca && vigente()) marca.textContent = t('Sin conexión: {error}', { error: e.message });
        }
        vuelta += 1;
      }
      setTimeout(ciclo, 5000);
    };
    await ciclo();
  }

  // ------------------------------------------------------------ arranque
  (async () => {
    const usuario = await UI.iniciarPagina(rutaActual().vista);
    if (!usuario) return;
    window.addEventListener('hashchange', mostrar);
    mostrar();
  })();
})();
