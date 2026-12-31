// Historial sanitario de UNA mascota (historial.html?id=N): el diseño de Google Stitch
// conectado a GET /api/mascotas/:id. Sólo muestra datos que el sistema registra.
(function () {
  'use strict';
  const {
    esc, fecha, relativo, edadTexto, numero, kg, tipoLegible, ICONO_TIPO, icono, insignia,
    insigniaDosis, estadoDosis, cargando, estadoVacio, api, avisar, confirmar, formularioModal,
    abrirMenu, registrarDosis, Estado, fechaYHora, t, plural,
  } = UI;

  const contenido = document.getElementById('contenido');
  const id = Number(new URLSearchParams(location.search).get('id'));
  let F = null; // ficha: { mascota, medicaciones, enfermedades, intervenciones, pesos, carnets, aplicaciones }

  const PESTANAS = [
    { id: 'todo', texto: t('Historial completo'), icono: 'history_edu' },
    { id: 'enfermedades', texto: t('Enfermedades'), icono: 'stethoscope', cuenta: () => F.enfermedades.length },
    { id: 'medicaciones', texto: t('Medicaciones'), icono: 'medication', cuenta: () => noVacunas().length },
    { id: 'carnet', texto: t('Carnet de vacunación'), icono: 'vaccines', cuenta: () => vacunas().length },
    { id: 'intervenciones', texto: t('Intervenciones'), icono: 'surgical', cuenta: () => F.intervenciones.length },
    { id: 'peso', texto: t('Evolución de peso'), icono: 'monitor_weight' },
  ];
  // Qué secciones muestra cada pestaña (null = todas)
  const SECCIONES = {
    todo: null,
    enfermedades: ['enfermedades'],
    medicaciones: ['medicaciones', 'hitos', 'dosis'],
    carnet: ['carnet'],
    intervenciones: ['intervenciones'],
    peso: ['peso'],
  };
  let pestana = SECCIONES[location.hash.slice(1)] !== undefined ? location.hash.slice(1) : 'todo';

  const vacunas = () => F.medicaciones.filter((m) => m.tipo === 'vacuna');
  const noVacunas = () => F.medicaciones.filter((m) => m.tipo !== 'vacuna');
  const deBaja = () => !F.mascota.activo || Boolean(F.mascota.fecha_deceso);

  // Las que tienen próxima dosis, de la más cercana a la más lejana (con la hora, si es cada N horas).
  const proximasDosis = () =>
    F.medicaciones
      .filter((md) => md.proxima_fecha)
      .sort((a, b) => Fechas.momento(a.proxima_fecha, a.proxima_hora).localeCompare(Fechas.momento(b.proxima_fecha, b.proxima_hora)));

  // Medicación asociada a una enfermedad o intervención (col: enfermedad_id | intervencion_id).
  const COL_VINCULO = { enfermedades: 'enfermedad_id', intervenciones: 'intervencion_id' };
  const medicacionesDe = (tabla, rid) => F.medicaciones.filter((md) => md[COL_VINCULO[tabla]] === rid);

  // Para qué se indicó una medicación, si esa enfermedad o intervención sigue en la ficha.
  function paraQue(md) {
    const e = md.enfermedad_id && F.enfermedades.find((r) => r.id === md.enfermedad_id);
    if (e) return { nombre: e.nombre, valor: `enfermedades:${e.id}` };
    const i = md.intervencion_id && F.intervenciones.find((r) => r.id === md.intervencion_id);
    if (i) return { nombre: i.nombre, valor: `intervenciones:${i.id}` };
    return null;
  }

  // ------------------------------------------------------------ carga
  async function cargar() {
    try {
      F = await api(`/api/mascotas/${id}`);
    } catch (e) {
      contenido.innerHTML = `<div class="tarjeta mt-6">${estadoVacio({
        icono: e.status === 404 ? 'search_off' : 'error',
        titulo: e.status === 404 ? t('No encontramos esa mascota') : t('No se pudo cargar la ficha'),
        texto: e.status === 404 ? t('Puede que el enlace sea viejo o que la mascota sea de otra cuenta.') : esc(e.message),
        accion: '<a href="/app.html#mascotas" class="btn btn-primario">' + t('Ir a mis mascotas') + '</a>',
      })}</div>`;
      if (e.status === 404) {
        try {
          localStorage.removeItem('ultimaMascota');
        } catch (err) { /* sin almacenamiento */ }
        UI.marcarNav('historial');
      }
      return;
    }
    // En la ficha, "hoy" y "ahora" son los del dueño: sus horas de medicación están en esa zona.
    Fechas.usarZona(F.mascota.zona);
    UI.recordarMascota(id);
    UI.marcarNav('historial');
    document.title = `${F.mascota.nombre} · ${t('Historial sanitario')}`;
    pintar();
  }

  // ------------------------------------------------------------ armado de la página
  function pintar() {
    const todo = pestana === 'todo';
    contenido.innerHTML = `<div class="flex flex-col gap-6">
      ${barraAcciones()}
      ${cabecera()}
      <div class="flex gap-2 overflow-x-auto sin-barra no-imprimir" role="tablist" aria-label="${t('Secciones de la ficha')}">
        ${PESTANAS.map(
          (p) => `<button type="button" role="tab" class="pestana" aria-selected="${p.id === pestana}" data-pestana="${p.id}">
            ${icono(p.icono)}${p.texto}${p.cuenta ? ` (${p.cuenta()})` : ''}</button>`
        ).join('')}
      </div>
      <div class="grid grid-cols-1 ${todo ? 'xl:grid-cols-12' : ''} gap-6 items-start">
        <div class="${todo ? 'xl:col-span-8' : ''} flex flex-col gap-6 min-w-0">
          ${secEnfermedades()}${secMedicaciones()}${secCarnet()}${secIntervenciones()}
        </div>
        <div class="${todo ? 'xl:col-span-4' : ''} flex flex-col gap-6 min-w-0">
          ${secPeso()}${secHitos()}${secDosis()}
        </div>
      </div>
    </div>`;

    const visibles = SECCIONES[pestana];
    contenido.querySelectorAll('[data-sec]').forEach((s) => {
      s.hidden = Boolean(visibles) && !visibles.includes(s.dataset.sec);
    });
    dibujarPeso();
  }

  function barraAcciones() {
    const m = F.mascota;
    return `<div class="flex flex-col md:flex-row md:items-center justify-between gap-3 no-imprimir">
      <nav aria-label="${t('Ubicación')}" class="flex items-center gap-1 etiqueta flex-wrap">
        <a href="/app.html#mascotas" class="hover:text-primary">${t('Mascotas')}</a>${icono('chevron_right', '', 14)}
        <span>${esc(t(m.tipo_animal))}</span>${icono('chevron_right', '', 14)}
        <span class="text-on-surface">${esc(m.nombre)}</span>
      </nav>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn btn-secundario" data-imprimir aria-label="${t('Imprimir ficha')}" title="${t('Imprimir ficha')}">${icono('print')}<span class="hidden sm:inline">${t('Imprimir ficha')}</span></button>
        <button type="button" class="btn btn-secundario" data-familia aria-label="${t('Familia: quiénes la cuidan')}" title="${t('Familia: quiénes la cuidan')}">${icono('group')}<span class="hidden sm:inline">${t('Familia')}</span></button>
        ${esDueno() ? `<button type="button" class="btn btn-secundario" data-compartir-ficha aria-label="${t('Compartir por link o QR')}" title="${t('Compartir por link o QR')}">${icono('share')}<span class="hidden sm:inline">${t('Compartir')}</span></button>` : ''}
        <button type="button" class="btn btn-secundario" data-editar aria-label="${t('Editar datos')}" title="${t('Editar datos')}">${icono('edit')}<span class="hidden sm:inline">${t('Editar')}</span></button>
        <button type="button" class="btn btn-primario" data-nuevo aria-haspopup="menu" aria-expanded="false">${icono('add')}${t('Nuevo registro')}${icono('expand_more')}</button>
        <button type="button" class="btn btn-secundario btn-icono" data-mas aria-haspopup="menu" aria-expanded="false" aria-label="${t('Más acciones')}">${icono('more_vert')}</button>
      </div>
    </div>`;
  }

  function cabecera() {
    const m = F.mascota;
    const edad = edadTexto(m.fecha_nacimiento);
    const castrado = F.intervenciones.some((i) => i.tipo === 'castracion');
    const atrasadas = F.medicaciones.filter((md) => estadoDosis(md.proxima_fecha, md.proxima_hora).atrasada).length;
    const ultimoPeso = F.pesos[F.pesos.length - 1];

    let pastilla = insignia(t('Activa'), 'ok', 'verified');
    if (m.fecha_deceso) pastilla = insignia(t('Deceso'), 'neutra', 'local_florist');
    else if (!m.activo) pastilla = insignia(t('De baja'), 'neutra', 'archive');

    const insignias = [];
    if (!esDueno()) insignias.push(insignia(m.dueno ? t('Te la compartió {nombre}', { nombre: m.dueno }) : t('Compartida con vos'), 'info', 'group'));
    if (F.medicaciones.length) insignias.push(insignia(plural(F.medicaciones.length, '{n} medicación activa', '{n} medicaciones activas'), 'ok', 'medication'));
    if (atrasadas && !deBaja()) insignias.push(insignia(plural(atrasadas, '{n} dosis atrasada', '{n} dosis atrasadas'), 'critico', 'error'));
    if (!deBaja()) {
      const av = Estado.avisos; // configuración de avisos del usuario (comun.js)
      if (av && !av.activo) insignias.push(insignia(t('Avisos por correo apagados'), 'neutra', 'notifications_off'));
      else if (av && av.envioActivo) insignias.push(insignia(t('Avisos por correo'), 'info', 'forward_to_inbox'));
      else insignias.push(insignia(t('Avisos por correo sin activar'), 'neutra', 'mail'));
    }

    const prox = proximasDosis()[0];

    return `<section class="tarjeta p-5 flex flex-col xl:flex-row gap-5">
      <div class="flex flex-col sm:flex-row items-start sm:items-center gap-4 xl:w-[340px] xl:shrink-0">
        <div class="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0 rounded-xl overflow-hidden bg-surface-container-high group">
          ${
            m.foto_url
              ? `<img src="${esc(m.foto_url)}" alt="${esc(t('Foto de {nombre}', { nombre: m.nombre }))}" class="w-full h-full object-cover">`
              : `<div class="w-full h-full grid place-items-center bg-primary/10 text-primary" aria-hidden="true">${icono('pets', '', 44)}</div>`
          }
          <span class="absolute bottom-1.5 right-1.5">${pastilla}</span>
          <label for="subir-foto" class="no-imprimir absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity cursor-pointer">
            <span class="flex flex-col items-center gap-1 text-body-sm font-medium">${icono('photo_camera', '', 22)}${m.foto_url ? t('Cambiar foto') : t('Agregar foto')}</span>
          </label>
          <label for="subir-foto" class="no-imprimir absolute top-1.5 right-1.5 w-8 h-8 rounded-full grid place-items-center bg-surface-container-lowest/90 text-on-surface cursor-pointer shadow" title="${m.foto_url ? t('Cambiar foto') : t('Agregar foto')}">${icono('photo_camera', '', 18)}</label>
          <input id="subir-foto" type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="sr-only" data-subir-foto aria-label="${m.foto_url ? t('Cambiar foto') : t('Agregar foto')}">
        </div>
        <div class="min-w-0">
          <h1 class="text-headline-xl break-words">${esc(m.nombre)}</h1>
          <p class="text-body-md text-on-surface-variant mt-0.5">${esc(t(m.tipo_animal))}${edad ? ` · ${edad}` : ''}${castrado ? ` · ${t('Castrado/a')}` : ''}</p>
          <div class="flex flex-wrap gap-1.5 mt-3 [&>*]:max-w-full [&>*]:!whitespace-normal">${insignias.join('')}</div>
        </div>
      </div>

      <dl class="grid grid-cols-2 md:grid-cols-3 gap-4 flex-1 panel-suave p-4 content-start">
        <div>
          <dt class="etiqueta">${t('Edad')}</dt>
          <dd class="text-headline-md mt-0.5">${edad || '—'}</dd>
          <dd class="text-body-sm text-on-surface-variant num">${m.fecha_nacimiento ? t('Nac.: {fecha}', { fecha: fecha(m.fecha_nacimiento) }) : t('Sin fecha de nacimiento')}</dd>
        </div>
        <div>
          <dt class="etiqueta">${t('Peso actual')}</dt>
          <dd class="mt-0.5 flex items-baseline gap-1">${
            m.peso_kg != null
              ? `<span class="text-headline-md text-primary num">${numero(m.peso_kg)}</span><span class="text-label-sm text-on-surface-variant">kg</span>`
              : '<span class="text-headline-md">—</span>'
          }</dd>
          <dd class="text-body-sm text-on-surface-variant">${ultimoPeso ? t('Registrado el {fecha}', { fecha: fecha(ultimoPeso.fecha) }) : t('Sin registrar')}</dd>
        </div>
        <div class="col-span-2 md:col-span-1">
          <dt class="etiqueta">${t('Alimentación')}</dt>
          <dd class="text-body-md font-medium mt-0.5 break-words">${esc(m.tipo_alimento) || '—'}</dd>
        </div>
        <div class="col-span-2 md:col-span-3">
          <dt class="etiqueta">${t('Alergias')}</dt>
          <dd class="mt-1 flex items-start gap-2 px-3 py-2 rounded-lg text-body-sm ${m.alergias ? 'bg-error/10 text-error' : 'bg-surface-container-lowest'}" data-alergias>
            ${icono(m.alergias ? 'warning' : 'info', m.alergias ? 'mt-px' : 'text-secondary mt-px', 16)}<span class="font-medium whitespace-pre-line min-w-0 break-words">${m.alergias ? esc(m.alergias) : t('Sin alergias cargadas.')}</span>
          </dd>
        </div>
        <div class="col-span-2 md:col-span-3">
          <dt class="etiqueta">${t('Observaciones')}</dt>
          <dd class="mt-1 flex items-start gap-2 bg-surface-container-lowest px-3 py-2 rounded-lg text-body-sm">
            ${icono('info', 'text-secondary mt-px', 16)}<span class="font-medium whitespace-pre-line">${m.notas ? esc(m.notas) : t('Sin observaciones.')}</span>
          </dd>
          ${m.fecha_deceso ? `<dd class="text-body-sm text-on-surface-variant mt-2">${t('Deceso registrado el {fecha}.', { fecha: fecha(m.fecha_deceso) })}</dd>` : ''}
        </div>
      </dl>

      <div class="flex flex-col justify-between gap-3 p-4 rounded-xl panel-suave xl:w-[260px]">
        <div class="flex flex-col gap-1 min-w-0">
          <span class="etiqueta">${t('Próxima dosis')}</span>
          ${
            prox
              ? `<span class="text-headline-md break-words">${esc(prox.nombre)}</span>
                 <span class="text-body-sm text-on-surface-variant">${tipoLegible(prox.tipo)}${prox.dosis ? ` · ${esc(prox.dosis)}` : ''}</span>
                 <span class="flex items-center gap-2 mt-2 flex-wrap"><span class="text-label-md num">${fechaYHora(prox.proxima_fecha, prox.proxima_hora)}</span>${insigniaDosis(prox.proxima_fecha, prox.proxima_hora)}</span>`
              : '<span class="text-body-md text-on-surface-variant">' + t('No hay dosis programadas.') + '</span>'
          }
        </div>
        ${
          prox
            ? `<button type="button" class="btn btn-primario btn-sm no-imprimir" data-aplicar="${prox.id}">${icono('check')}${t('Registrar dosis')}</button>`
            : `<button type="button" class="btn btn-secundario btn-sm no-imprimir" data-agregar="medicaciones">${icono('add')}${t('Agregar medicación')}</button>`
        }
      </div>
    </section>`;
  }

  // ------------------------------------------------------------ secciones
  function seccion(clave, ic, titulo, subtitulo, acciones, cuerpo) {
    return `<section class="tarjeta overflow-hidden" id="seccion-${clave}" data-sec="${clave}">
      <div class="tarjeta-cabecera">
        <div class="flex items-center gap-3 min-w-0">${icono(ic, 'text-primary', 22)}
          <div class="min-w-0"><h2 class="text-headline-md">${titulo}</h2>
          ${subtitulo ? `<p class="text-body-sm text-on-surface-variant">${subtitulo}</p>` : ''}</div>
        </div>
        ${acciones ? `<div class="flex flex-wrap gap-2 no-imprimir">${acciones}</div>` : ''}
      </div>
      <div class="p-4 sm:p-5">${cuerpo}</div>
    </section>`;
  }

  const botonAgregar = (tipo, texto, ic = 'add_circle') =>
    `<button type="button" class="btn btn-secundario btn-sm" data-agregar="${tipo}">${icono(ic)}${texto}</button>`;

  const accionesRegistro = (tabla, rid, nombre) => `<div class="flex gap-0.5 no-imprimir">
      <button type="button" class="btn btn-fantasma btn-sm btn-icono" data-editar-reg="${tabla}:${rid}" aria-label="${t('Editar {nombre}', { nombre: esc(nombre) })}" title="${t('Editar')}">${icono('edit')}</button>
      <button type="button" class="btn btn-fantasma btn-sm btn-icono" data-borrar-reg="${tabla}:${rid}" aria-label="${t('Eliminar {nombre}', { nombre: esc(nombre) })}" title="${t('Eliminar')}">${icono('delete')}</button>
    </div>`;

  const vacio = (texto) => `<p class="text-body-md text-on-surface-variant">${texto}</p>`;

  function filaAsociada(md) {
    const frec = Fechas.describirFrecuencia(md.frecuencia_valor, md.frecuencia_unidad);
    const detalle = [tipoLegible(md.tipo), esc(md.dosis), frec].filter(Boolean).join(' · ');
    return `<li class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-surface-container-lowest">
      <div class="flex items-start gap-2.5 min-w-0">
        ${icono(ICONO_TIPO[md.tipo] || 'medication', 'text-primary mt-0.5', 18)}
        <div class="min-w-0"><p class="text-label-md break-words">${esc(md.nombre)}</p>
        <p class="text-body-sm text-on-surface-variant">${detalle}</p></div>
      </div>
      <div class="flex items-center justify-between sm:justify-end gap-2 flex-wrap pl-7 sm:pl-0">
        <span class="flex items-center gap-2">${md.proxima_fecha ? `<span class="text-body-sm num">${fechaYHora(md.proxima_fecha, md.proxima_hora)}</span>` : ''}${insigniaDosis(md.proxima_fecha, md.proxima_hora)}</span>
        <span class="flex items-center gap-0.5 no-imprimir">
          ${deBaja() ? '' : `<button type="button" class="btn btn-secundario btn-sm" data-aplicar="${md.id}" title="${t('Registrar dosis aplicada')}" aria-label="${t('Registrar dosis de {nombre}', { nombre: esc(md.nombre) })}">${icono('check')}<span class="sm:hidden xl:inline">${t('Registrar')}</span></button>`}
          ${accionesRegistro('medicaciones', md.id, md.nombre)}
        </span>
      </div>
    </li>`;
  }

  // La medicación que se indicó para una enfermedad o intervención (puede ser más de una).
  function medicacionAsociada(tabla, reg) {
    const lista = medicacionesDe(tabla, reg.id);
    const titulo = lista.length ? `${t('Medicación')} (${lista.length})` : t('Sin medicación asociada');
    return `<div class="flex flex-col gap-2 pt-3 mt-1 border-t border-borde">
      <div class="flex items-center justify-between gap-2">
        <p class="etiqueta">${titulo}</p>
        <button type="button" class="btn btn-fantasma btn-sm no-imprimir" data-agregar-med="${tabla}:${reg.id}" aria-label="${t('Agregar medicación para {nombre}', { nombre: esc(reg.nombre) })}">${icono('add')}${t('Agregar medicación')}</button>
      </div>
      ${lista.length ? `<ul class="flex flex-col gap-2">${lista.map(filaAsociada).join('')}</ul>` : ''}
    </div>`;
  }

  function secEnfermedades() {
    const ESTADO = {
      activa: [t('Activa'), 'aviso', 'monitor_heart'],
      cronica: [t('Crónica'), 'info', 'all_inclusive'],
      tratada: [t('Tratada'), 'ok', 'check_circle'],
    };
    const cuerpo = F.enfermedades.length
      ? `<div class="flex flex-col gap-3">${F.enfermedades
          .map((r) => {
            const [txt, clase, ic] = ESTADO[r.estado] || [r.estado, 'neutra'];
            return `<article class="${r.estado === 'tratada' ? 'border border-borde' : 'panel-suave'} p-4 rounded-xl flex flex-col gap-2">
              <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap min-w-0"><h3 class="text-headline-md break-words">${esc(r.nombre)}</h3>${insignia(txt, clase, ic)}</div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-body-sm text-on-surface-variant num">${t('Detección: {fecha}', { fecha: fecha(r.fecha_diagnostico) })}</span>
                  ${accionesRegistro('enfermedades', r.id, r.nombre)}
                </div>
              </div>
              ${r.notas ? `<p class="text-body-md whitespace-pre-line">${esc(r.notas)}</p>` : ''}
              ${medicacionAsociada('enfermedades', r)}
            </article>`;
          })
          .join('')}</div>`
      : vacio(t('No hay enfermedades registradas.'));
    return seccion('enfermedades', 'stethoscope', t('Enfermedades registradas'), t('Diagnósticos, su seguimiento y su medicación'), botonAgregar('enfermedades', t('Agregar diagnóstico')), cuerpo);
  }

  function estadoAviso(md) {
    if (!md.proxima_fecha) return `${icono('remove', 'text-outline', 16)}<span>${t('Sin próxima fecha')}</span>`;
    if (md.notificado) return `${icono('mark_email_read', 'text-primary', 16)}<span>${t('Aviso enviado')}</span>`;
    // Según la configuración de avisos del usuario; si están apagados, se dice.
    const av = Estado.avisos;
    if (av && !av.activo) return `${icono('notifications_off', 'text-outline', 16)}<span>${t('Avisos apagados')}</span>`;
    // Cada N horas: el aviso sale a la hora de la dosis, no en el resumen diario.
    if (md.proxima_hora) return `${icono('schedule_send', 'text-tertiary', 16)}<span>${t('Se avisa a las {hora} hs', { hora: esc(md.proxima_hora) })}</span>`;
    const dias = av ? av.dias : 1;
    const cuando = dias === 0 ? t('el mismo día') : dias === 1 ? t('1 día antes') : t('{n} días antes', { n: dias });
    return `${icono('schedule_send', 'text-tertiary', 16)}<span>${av ? t('Se avisa {cuando}, {hora} hs', { cuando, hora: esc(av.hora) }) : t('Se avisa {cuando}', { cuando })}</span>`;
  }

  // Quién anotó una dosis. Las de antes de guardar este dato no lo tienen.
  const registradaPor = (a) =>
    a && a.registrada_por ? `<span class="block text-body-sm text-on-surface-variant break-words">${t('La registró {nombre}', { nombre: esc(a.registrada_por) })}</span>` : '';

  // La dosis del historial que corresponde a la última aplicación del plan (la más nueva si hay dos iguales).
  const ultimaDosis = (md) =>
    F.aplicaciones.find((a) => a.medicacion_id === md.id && a.fecha === md.fecha_aplicacion && (a.hora || null) === (md.hora_aplicacion || null));

  // Cuánto queda de la medicación, con sus botones; si nadie lleva la cuenta, el botón para empezar.
  function filaStock(md) {
    const e = UI.estadoStock({ ...md, zona: F.mascota.zona });
    if (!e) {
      return deBaja() ? '' : `<button type="button" class="btn btn-fantasma btn-sm self-start no-imprimir" data-stock="${md.id}" aria-label="${t('Controlar stock de {nombre}', { nombre: esc(md.nombre) })}">${icono('inventory_2')}${t('Controlar stock')}</button>`;
    }
    const m = F.entregas.find((x) => x.medicacion_id === md.id);
    const vars = m && { cantidad: UI.cantidadMed(m.cantidad, md.stock_unidad), fecha: fecha(m.fecha) };
    const ultima = m
      ? `<p class="text-body-sm text-on-surface-variant break-words">${m.tipo === 'entrega' ? t('Última entrega: {cantidad} el {fecha}', vars) : t('Último recuento: {cantidad} el {fecha}', vars)}${m.registrada_por ? ` · ${t('La registró {nombre}', { nombre: esc(m.registrada_por) })}` : ''}</p>`
      : '';
    return `<div class="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 rounded-lg bg-surface-container-lowest" data-fila-stock="${md.id}">
      <div class="flex items-start gap-2.5 min-w-0">${icono('inventory_2', 'text-primary mt-0.5', 18)}
        <div class="min-w-0"><p class="flex flex-wrap items-center gap-2 text-label-md">${e.queda}${e.insignia}</p>
        ${e.detalle ? `<p class="text-body-sm text-on-surface-variant">${e.detalle}</p>` : ''}${ultima}</div>
      </div>
      ${deBaja() ? '' : `<div class="flex flex-wrap gap-2 shrink-0 no-imprimir">
        <button type="button" class="btn btn-secundario btn-sm" data-entrega="${md.id}">${icono('add')}${t('Sumar entrega')}</button>
        <button type="button" class="btn btn-fantasma btn-sm" data-stock="${md.id}">${icono('edit')}${t('Corregir')}</button>
      </div>`}
    </div>`;
  }

  function tarjetaMedicacion(md) {
    const frec = Fechas.describirFrecuencia(md.frecuencia_valor, md.frecuencia_unidad);
    const para = paraQue(md);
    return `<article class="panel-suave p-4 rounded-xl flex flex-col gap-3">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-lg bg-primary/10 text-primary grid place-items-center shrink-0">${icono(ICONO_TIPO[md.tipo] || 'medication', '', 22)}</div>
          <div class="min-w-0"><h3 class="text-headline-md break-words">${esc(md.nombre)}</h3>
          <p class="text-body-sm text-on-surface-variant">${tipoLegible(md.tipo)}${para ? ` · ${t('Para {cosa}', { cosa: esc(para.nombre) })}` : ''}</p></div>
        </div>
        <div class="flex items-center gap-2 no-imprimir">
          ${deBaja() ? '' : `<button type="button" class="btn btn-primario btn-sm" data-aplicar="${md.id}">${icono('check')}${t('Registrar dosis')}</button>`}
          ${accionesRegistro('medicaciones', md.id, md.nombre)}
        </div>
      </div>
      <dl class="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-surface-container-lowest">
        <div><dt class="etiqueta">${t('Dosis / frecuencia')}</dt><dd class="text-label-md mt-1">${esc(md.dosis) || '—'}${frec ? `<span class="block text-body-sm text-on-surface-variant">${frec}</span>` : ''}</dd></div>
        <div><dt class="etiqueta">${t('Última aplicación')}</dt><dd class="text-label-md mt-1 num">${fechaYHora(md.fecha_aplicacion, md.hora_aplicacion)}</dd>${registradaPor(ultimaDosis(md))}</div>
        <div><dt class="etiqueta">${t('Próxima dosis')}</dt><dd class="mt-1 flex flex-col items-start gap-1">${md.proxima_fecha ? `<span class="text-label-md num">${fechaYHora(md.proxima_fecha, md.proxima_hora)}</span>` : ''}${insigniaDosis(md.proxima_fecha, md.proxima_hora)}</dd></div>
        <div><dt class="etiqueta">${t('Aviso por correo')}</dt><dd class="mt-1 text-body-sm flex items-start gap-1.5">${estadoAviso(md)}</dd></div>
      </dl>
      ${filaStock(md)}
      ${md.notas ? `<p class="text-body-sm text-on-surface-variant whitespace-pre-line">${esc(md.notas)}</p>` : ''}
    </article>`;
  }

  function secMedicaciones() {
    const lista = noVacunas();
    const cuerpo = lista.length
      ? `<div class="flex flex-col gap-3">${lista.map(tarjetaMedicacion).join('')}</div>`
      : vacio(t('No hay medicación registrada. Las vacunas están en el carnet de vacunación.'));
    return seccion('medicaciones', 'pill', t('Medicación'), t('Antiparasitarios y tratamientos con su frecuencia'), botonAgregar('medicaciones', t('Agregar medicación'), 'post_add'), cuerpo);
  }

  function secCarnet() {
    const m = F.mascota;
    const lista = vacunas();
    const aplicadas = F.aplicaciones.filter((a) => a.tipo === 'vacuna');

    const tabla = lista.length
      ? `<div class="overflow-x-auto rounded-lg border border-borde"><table class="tabla tabla-movil">
          <thead><tr><th>${t('Vacuna')}</th><th>${t('Última aplicación')}</th><th>${t('Próximo vencimiento')}</th><th class="hidden xl:table-cell">${t('Recordatorio')}</th><th class="der no-imprimir"><span class="sr-only">${t('Acciones')}</span></th></tr></thead>
          <tbody>${lista
            .map((v) => {
              const frec = Fechas.describirFrecuencia(v.frecuencia_valor, v.frecuencia_unidad);
              return `<tr>
                <td data-etiqueta="${t('Vacuna')}"><span class="flex items-center gap-2">${icono(estadoDosis(v.proxima_fecha, v.proxima_hora).atrasada ? 'event_busy' : 'verified', 'text-primary', 18)}
                  <span><span class="block font-medium">${esc(v.nombre)}</span><span class="block text-body-sm text-on-surface-variant">${[esc(v.dosis), frec].filter(Boolean).join(' · ') || t('Sin frecuencia cargada')}</span></span></span></td>
                <td data-etiqueta="${t('Última aplicación')}" class="num">${fechaYHora(v.fecha_aplicacion, v.hora_aplicacion)}</td>
                <td data-etiqueta="${t('Vencimiento')}"><span class="flex flex-col items-end sm:items-start gap-1">${v.proxima_fecha ? `<span class="num font-medium">${fechaYHora(v.proxima_fecha, v.proxima_hora)}</span>` : ''}${insigniaDosis(v.proxima_fecha, v.proxima_hora)}</span></td>
                <td data-etiqueta="${t('Recordatorio')}" class="hidden xl:table-cell text-body-sm"><span class="flex items-start gap-1.5">${estadoAviso(v)}</span></td>
                <td class="der acciones no-imprimir"><div class="flex justify-end items-center gap-1">
                  ${deBaja() ? '' : `<button type="button" class="btn btn-secundario btn-sm" data-aplicar="${v.id}" title="${t('Registrar dosis aplicada')}">${icono('check')}<span class="sm:hidden lg:inline">${t('Registrar')}</span></button>`}
                  ${accionesRegistro('medicaciones', v.id, v.nombre)}</div></td>
              </tr>`;
            })
            .join('')}</tbody></table></div>`
      : vacio(t('Todavía no hay vacunas registradas.'));

    const historial = aplicadas.length
      ? `<div><p class="etiqueta mb-2">${t('Dosis aplicadas')}</p>
          <ul class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">${aplicadas
            .map((a) => `<li class="flex items-center justify-between gap-3 py-1.5 border-b border-borde text-body-sm"><span>${esc(a.nombre)}</span><span class="num text-on-surface-variant">${fechaYHora(a.fecha, a.hora)}</span></li>`)
            .join('')}</ul></div>`
      : '';

    const escaneados = `<div class="no-imprimir">
        <div class="flex items-center justify-between gap-2 mb-2 flex-wrap">
          <p class="etiqueta">${t('Carnet escaneado o fotografiado')}</p>
          <label class="btn btn-secundario btn-sm cursor-pointer focus-within:ring-2 focus-within:ring-primary">${icono('upload_file')}${t('Subir carnet')}
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" class="sr-only" data-subir-carnet aria-label="${t('Subir carnet de vacunación (imagen o PDF)')}">
          </label>
        </div>
        ${
          F.carnets.length
            ? `<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">${F.carnets
                .map(
                  (c) => `<figure class="relative rounded-xl border border-borde overflow-hidden bg-surface-container-low">
                  <a href="${esc(c.url)}" target="_blank" rel="noopener" class="block foco" title="${t('Abrir {nombre}', { nombre: esc(c.nombre_original || t('carnet')) })}">
                    ${
                      c.mime === 'application/pdf'
                        ? `<div class="h-32 grid place-items-center text-on-surface-variant">${icono('picture_as_pdf', '', 40)}</div>`
                        : `<img src="${esc(c.url)}" alt="${t('Carnet: {nombre}', { nombre: esc(c.nombre_original || t('imagen')) })}" loading="lazy" class="w-full h-32 object-cover">`
                    }
                  </a>
                  <figcaption class="flex items-center justify-between gap-1 px-2.5 py-1.5 text-body-sm">
                    <span class="truncate" title="${esc(c.nombre_original)}">${esc(c.nombre_original || t('Carnet'))}</span>
                    <button type="button" class="btn btn-fantasma btn-sm btn-icono shrink-0" data-borrar-carnet="${c.id}" aria-label="${t('Quitar {nombre}', { nombre: esc(c.nombre_original || t('carnet')) })}">${icono('delete')}</button>
                  </figcaption>
                </figure>`
                )
                .join('')}</div>`
            : '<p class="text-body-sm text-on-surface-variant">' + t('Subí una foto o un PDF del carnet en papel (JPG, PNG, WEBP o PDF).') + '</p>'
        }
      </div>`;

    const encabezadoImpresion = `<div class="solo-imprimir mb-4">
        <p style="font-size:20px;font-weight:600">${t('Carnet de vacunación de {nombre}', { nombre: esc(m.nombre) })}</p>
        <p>${esc(t(m.tipo_animal))}${m.fecha_nacimiento ? ` · ${t('Nacimiento: {fecha}', { fecha: fecha(m.fecha_nacimiento) })}` : ''} · ${t('Impreso el {fecha}', { fecha: fecha(Fechas.hoyISO()) })}</p>
      </div>`;

    return seccion(
      'carnet',
      'vaccines',
      t('Carnet de vacunación'),
      t('Vacunas aplicadas, próximos vencimientos y el carnet escaneado'),
      `${botonAgregar('vacuna', t('Agregar vacuna'), 'add_task')}<button type="button" class="btn btn-secundario btn-sm" data-imprimir-carnet>${icono('print')}${t('Imprimir carnet')}</button>${esDueno() ? `<button type="button" class="btn btn-secundario btn-sm" data-compartir-carnet>${icono('share')}${t('Compartir carnet')}</button>` : ''}`,
      `${encabezadoImpresion}<div class="flex flex-col gap-5">${tabla}${historial}${escaneados}</div>`
    );
  }

  function secIntervenciones() {
    const cuerpo = F.intervenciones.length
      ? `<div class="flex flex-col gap-3">${F.intervenciones
          .map(
            (r) => `<article class="panel-suave p-4 rounded-xl flex flex-col gap-2">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">${icono(ICONO_TIPO[r.tipo] || 'medical_services', 'text-tertiary', 20)}<h3 class="text-headline-md break-words">${esc(r.nombre)}</h3></div>
                <div class="flex items-center gap-2 shrink-0">${insignia(`${tipoLegible(r.tipo)} · ${r.fecha ? fecha(r.fecha) : t('sin fecha')}`, 'neutra')}${accionesRegistro('intervenciones', r.id, r.nombre)}</div>
              </div>
              ${r.notas ? `<p class="text-body-md whitespace-pre-line">${esc(r.notas)}</p>` : ''}
              ${medicacionAsociada('intervenciones', r)}
            </article>`
          )
          .join('')}</div>`
      : vacio(t('No hay intervenciones registradas.'));
    return seccion('intervenciones', 'medical_services', t('Intervenciones quirúrgicas'), t('Castración, cirugías y otros procedimientos'), botonAgregar('intervenciones', t('Agregar intervención')), cuerpo);
  }

  function secPeso() {
    const p = F.pesos;
    let resumen = '';
    if (p.length) {
      const ultimo = p[p.length - 1];
      const delta = p.length > 1 ? ultimo.peso_kg - p[0].peso_kg : null;
      const ic = delta == null || Math.abs(delta) < 0.005 ? 'trending_flat' : delta > 0 ? 'trending_up' : 'trending_down';
      resumen = `<div class="flex items-center justify-between gap-3 p-3 rounded-lg panel-suave">
        <div><span class="etiqueta block">${t('Peso actual')}</span>
          <span class="text-headline-lg text-primary num">${numero(ultimo.peso_kg)} <span class="text-label-md text-on-surface-variant font-normal">kg</span></span></div>
        ${
          delta != null
            ? `<div class="text-right"><span class="etiqueta block">${t('Desde {fecha}', { fecha: fecha(p[0].fecha) })}</span>
                <span class="text-label-md flex items-center justify-end gap-1">${icono(ic, '', 16)}${delta > 0 ? '+' : ''}${numero(delta)} kg</span></div>`
            : ''
        }
      </div>`;
    }
    const lista = p.length
      ? `<ul class="flex flex-col divide-y divide-borde text-body-sm">${[...p]
          .reverse()
          .slice(0, 6)
          .map(
            (r) => `<li class="py-1.5 flex items-center justify-between gap-2">
              <span class="num text-on-surface-variant">${fecha(r.fecha)}</span>
              <span class="num font-medium">${kg(r.peso_kg)}</span>
              <button type="button" class="btn btn-fantasma btn-sm btn-icono no-imprimir" data-borrar-reg="pesos:${r.id}" aria-label="${t('Eliminar el peso del {fecha}', { fecha: fecha(r.fecha) })}">${icono('delete')}</button>
            </li>`
          )
          .join('')}</ul>`
      : '';
    return seccion(
      'peso',
      'monitor_weight',
      t('Evolución de peso'),
      p.length ? plural(p.length, '{n} registro', '{n} registros') : '',
      botonAgregar('pesos', t('Registrar peso'), 'add'),
      p.length ? `<div class="flex flex-col gap-4">${resumen}<div id="g-peso"></div>${lista}</div>` : vacio(t('Todavía no hay pesos registrados.'))
    );
  }

  function dibujarPeso() {
    const cont = document.getElementById('g-peso');
    if (!cont || F.pesos.length < 2) return;
    Graficos.dibujar(cont, {
      tipo: 'line',
      titulo: t('Evolución de peso de {nombre}', { nombre: F.mascota.nombre }),
      unidad: 'kg',
      labels: F.pesos.map((p) => fecha(p.fecha)),
      datos: F.pesos.map((p) => p.peso_kg),
    });
  }

  function secHitos() {
    const lista = proximasDosis().slice(0, 6);
    const cuerpo = lista.length
      ? `<ul class="flex flex-col gap-2">${lista
          .map((md) => {
            const e = estadoDosis(md.proxima_fecha, md.proxima_hora);
            return `<li class="p-2.5 rounded-lg panel-suave flex items-start gap-2.5">
              ${icono(ICONO_TIPO[md.tipo] || 'medication', 'text-primary mt-0.5', 18)}
              <div class="min-w-0 flex-1"><p class="text-label-md break-words">${esc(md.nombre)}</p>
              <p class="text-body-sm text-on-surface-variant num">${fechaYHora(md.proxima_fecha, md.proxima_hora)} · ${relativo(e.dias)}</p></div>
              ${insignia(e.texto, e.clase, e.icono)}
            </li>`;
          })
          .join('')}</ul>`
      : vacio(t('Sin dosis programadas.'));
    return `<section class="tarjeta p-4 flex flex-col gap-3" id="seccion-hitos" data-sec="hitos">
      <div class="flex items-center justify-between"><h2 class="text-headline-md">${t('Próximos hitos')}</h2>${icono('notifications_active', 'text-primary')}</div>
      ${cuerpo}
    </section>`;
  }

  function secDosis() {
    const lista = F.aplicaciones.slice(0, 8);
    const cuerpo = lista.length
      ? `<ul class="flex flex-col divide-y divide-borde text-body-sm">${lista
          .map(
            (a) => `<li class="py-2 flex items-start gap-2">${icono(ICONO_TIPO[a.tipo] || 'medication', 'text-on-surface-variant mt-px', 16)}
              <span class="flex-1 min-w-0 break-words">${esc(a.nombre)}${registradaPor(a)}</span><span class="num text-on-surface-variant shrink-0">${fechaYHora(a.fecha, a.hora)}</span></li>`
          )
          .join('')}</ul>`
      : vacio(t('Todavía no hay dosis aplicadas.'));
    return `<section class="tarjeta p-4 flex flex-col gap-3" id="seccion-dosis" data-sec="dosis">
      <div class="flex items-center justify-between"><h2 class="text-headline-md">${t('Últimas dosis aplicadas')}</h2>${icono('history', 'text-primary')}</div>
      ${cuerpo}
    </section>`;
  }

  // ------------------------------------------------------------ formularios
  const OPC_UNIDAD = [['', t('Sin frecuencia')], ['horas', t('horas')], ['dias', t('días')], ['semanas', t('semanas')], ['meses', t('meses')], ['anios', t('años')]];

  async function guardar(url, metodo, cuerpo, mensaje) {
    await api(url, { metodo, cuerpo });
    avisar(mensaje);
    Estado.mascotas = null; // el buscador vuelve a pedir la lista
    await cargar();
  }

  function formMascota() {
    const m = F.mascota;
    const campos = [
      { nombre: 'nombre', etiqueta: t('Nombre'), requerido: true, attrs: 'maxlength="120"' },
      { nombre: 'tipo_animal', etiqueta: t('Tipo de animal'), requerido: true, attrs: 'maxlength="60"' },
      { nombre: 'fecha_nacimiento', etiqueta: t('Fecha de nacimiento'), tipo: 'date', attrs: `max="${Fechas.hoyISO()}"` },
      { nombre: 'peso_kg', etiqueta: t('Peso (kg)'), tipo: 'number', attrs: 'min="0.01" max="999" step="0.01" inputmode="decimal"', ayuda: t('Si cambia, se agrega al historial de peso con la fecha de hoy.') },
      { nombre: 'tipo_alimento', etiqueta: t('Alimento'), ancho: 'completo', attrs: 'maxlength="160"' },
      { nombre: 'alergias', etiqueta: t('Alergias'), ancho: 'completo', placeholder: t('Ej.: penicilina, pollo'), attrs: 'maxlength="500"', ayuda: t('Se muestran cada vez que le das o le cargás un remedio.') },
      { nombre: 'notas', etiqueta: t('Observaciones'), tipo: 'textarea', ancho: 'completo' },
    ];
    if (m.fecha_deceso) campos.push({ nombre: 'fecha_deceso', etiqueta: t('Fecha de deceso'), tipo: 'date', attrs: `max="${Fechas.hoyISO()}"` });
    formularioModal({
      titulo: t('Editar a {nombre}', { nombre: m.nombre }),
      campos,
      valores: m,
      alEnviar: (d) => guardar(`/api/mascotas/${id}`, 'PUT', d, t('Datos actualizados.')),
    });
  }

  // vinculo: 'enfermedades:ID' o 'intervenciones:ID' para cargarla ya asociada (desde su tarjeta).
  function formMedicacion(reg, tipoInicial, vinculo) {
    const esVacuna = (reg ? reg.tipo : tipoInicial) === 'vacuna';
    const r = reg
      ? { ...reg, vinculo: (paraQue(reg) || { valor: '' }).valor }
      : // Sin fecha por defecto: la próxima dosis se cuenta desde la última aplicación real, no
        // desde el día en que se carga (para hoy está el botón "Ahora").
        { tipo: tipoInicial || 'antiparasitario', frecuencia_unidad: esVacuna ? 'anios' : '', vinculo: vinculo || '' };
    const calcular = (v) => Fechas.proximaDosis(v.fecha_aplicacion, v.hora_aplicacion, v.frecuencia_valor, v.frecuencia_unidad);
    const AYUDA_PROXIMA = t('Se completa sola con la frecuencia. Podés cambiarla a mano.');

    // A qué enfermedad o intervención se asocia (si hay alguna; a una vacuna, sólo si ya lo estaba).
    const opcVinculo = [
      ['', t('Ninguna (uso general)')],
      ...F.enfermedades.map((e) => [`enfermedades:${e.id}`, t('Enfermedad: {nombre}', { nombre: e.nombre })]),
      ...F.intervenciones.map((i) => [`intervenciones:${i.id}`, t('Intervención: {nombre}', { nombre: i.nombre })]),
    ];
    const conVinculo = opcVinculo.length > 1 && (!esVacuna || r.vinculo);
    const [tablaV, idV] = (vinculo || '').split(':');
    const destino = vinculo && buscarRegistro(tablaV, idV);

    formularioModal({
      titulo: reg ? t('Editar {nombre}', { nombre: reg.nombre }) : esVacuna ? t('Agregar vacuna') : destino ? t('Agregar medicación para {nombre}', { nombre: destino.nombre }) : t('Agregar medicación'),
      subtitulo: `${t('Con "cada cuánto" la próxima dosis se cuenta desde la última aplicación y te avisamos por correo.')} ${UI.notaZonaDueno(F.mascota.zona)}${UI.notaAlergias(F.mascota.alergias)}`,
      campos: [
        { nombre: 'tipo', etiqueta: t('Tipo'), tipo: 'select', opciones: [['antiparasitario', t('Antiparasitario')], ['vacuna', t('Vacuna')], ['tratamiento', t('Tratamiento')], ['otro', t('Otro')]] },
        { nombre: 'nombre', etiqueta: esVacuna ? t('Vacuna') : t('Medicamento'), requerido: true, placeholder: esVacuna ? t('Ej.: Antirrábica, Quíntuple') : r.vinculo ? t('Ej.: Amoxicilina, Meloxicam') : t('Ej.: Bravecto, Pipeta'), attrs: 'maxlength="160"' },
        { nombre: 'dosis', etiqueta: t('Dosis'), ancho: 'completo', placeholder: t('Ej.: 1 comprimido'), attrs: 'maxlength="120"' },
        { nombre: 'frecuencia_valor', etiqueta: t('Cada cuánto (cantidad)'), tipo: 'number', attrs: 'min="1" max="999" step="1" inputmode="numeric"' },
        { nombre: 'frecuencia_unidad', etiqueta: t('Unidad'), tipo: 'select', opciones: OPC_UNIDAD },
        {
          nombre: 'fecha_aplicacion', etiqueta: t('Última aplicación'), tipo: 'date', requerido: true, attrs: `max="${Fechas.hoyISO()}"`,
          ayuda: `${t('Desde acá se cuenta la próxima dosis.')} <button type="button" class="font-medium text-primary underline underline-offset-2" data-ahora>${t('Poner ahora')}</button>`,
        },
        { nombre: 'hora_aplicacion', etiqueta: t('Hora de la última aplicación'), tipo: 'time' },
        { nombre: 'proxima_fecha', etiqueta: t('Próxima dosis'), tipo: 'date', ancho: 'completo', ayuda: AYUDA_PROXIMA },
        ...(conVinculo
          ? [{ nombre: 'vinculo', etiqueta: t('Asociada a'), tipo: 'select', ancho: 'completo', opciones: opcVinculo, ayuda: t('La enfermedad o intervención para la que se indicó.') }]
          : []),
        { nombre: 'notas', etiqueta: t('Notas'), tipo: 'textarea', ancho: 'completo' },
      ],
      valores: r,
      alMontar(form) {
        const e = form.elements;
        const campoHora = e.hora_aplicacion.closest('.campo');
        const ayudaProxima = form.querySelector('[data-ayuda="proxima_fecha"]');
        // Si la próxima fecha coincide con la calculada, se sigue recalculando; si la tocaste, se respeta.
        // Cada N horas no se toca a mano: se cuenta siempre desde la fecha y hora de la última aplicación.
        const inicial = calcular(r);
        let manual = Boolean(r.proxima_fecha && r.proxima_fecha !== (inicial && inicial.fecha));
        const recalcular = () => {
          const porHoras = Boolean(e.frecuencia_valor.value) && Fechas.esPorHoras(e.frecuencia_unidad.value);
          campoHora.hidden = !Fechas.esPorHoras(e.frecuencia_unidad.value);
          e.proxima_fecha.readOnly = porHoras;
          const p = calcular({
            fecha_aplicacion: e.fecha_aplicacion.value,
            hora_aplicacion: e.hora_aplicacion.value,
            frecuencia_valor: e.frecuencia_valor.value,
            frecuencia_unidad: e.frecuencia_unidad.value,
          });
          if (porHoras) {
            e.proxima_fecha.value = p ? p.fecha : '';
            ayudaProxima.textContent = p
              ? t('{fecha}: se cuenta desde la última aplicación y te avisamos por correo a esa hora.', { fecha: fechaYHora(p.fecha, p.hora) })
              : t('Completá la fecha y la hora de la última aplicación: la próxima dosis se cuenta desde ahí.');
            return;
          }
          ayudaProxima.textContent = AYUDA_PROXIMA;
          if (!manual) e.proxima_fecha.value = p ? p.fecha : '';
        };
        ['fecha_aplicacion', 'hora_aplicacion', 'frecuencia_valor', 'frecuencia_unidad'].forEach((n) => {
          e[n].addEventListener('input', recalcular);
          e[n].addEventListener('change', recalcular);
        });
        e.proxima_fecha.addEventListener('input', () => (manual = Boolean(e.proxima_fecha.value)));
        form.querySelector('[data-ahora]').addEventListener('click', () => {
          e.fecha_aplicacion.value = Fechas.hoyISO();
          e.hora_aplicacion.value = Fechas.horaActual();
          recalcular();
        });
        recalcular();
      },
      alEnviar(d) {
        if (!d.frecuencia_valor) d.frecuencia_unidad = '';
        if (d.frecuencia_valor && !d.frecuencia_unidad) throw new Error(t('Elegí la unidad de "cada cuánto" (horas, días, semanas, meses o años).'));
        if (d.frecuencia_valor && Fechas.esPorHoras(d.frecuencia_unidad)) {
          if (!d.hora_aplicacion) throw new Error(t('Completá la hora de la última aplicación: la próxima dosis se cuenta desde ahí.'));
          d.proxima_fecha = ''; // la calcula el servidor desde la última aplicación
        } else {
          d.hora_aplicacion = '';
        }
        if ('vinculo' in d) {
          const [tabla, rid] = d.vinculo.split(':');
          d.enfermedad_id = tabla === 'enfermedades' ? rid : '';
          d.intervencion_id = tabla === 'intervenciones' ? rid : '';
          delete d.vinculo;
        }
        return reg
          ? guardar(`/api/medicaciones/${reg.id}`, 'PUT', d, t('Medicación actualizada.'))
          : guardar(`/api/mascotas/${id}/medicaciones`, 'POST', d, d.tipo === 'vacuna' ? t('Vacuna agregada al carnet.') : t('Medicación agregada.'));
      },
    });
  }

  // Al cargar una enfermedad o intervención nueva se le pueden sumar varias medicaciones
  // (van en el mismo pedido y se guardan juntas). Al editarla, la medicación se maneja desde
  // su tarjeta. Devuelve las opciones extra de formularioModal y lo que hay que mandar.
  function conMedicaciones(reg, ayuda) {
    if (reg) return { opciones: {}, cuerpo: (d) => d, mensaje: (m) => m };
    const lista = [];
    return {
      opciones: {
        ancho: true,
        extra: `<div class="flex flex-col gap-3 pt-4 border-t border-borde">
          <div><p class="rotulo">${t('Medicación')}</p><p class="ayuda mt-1">${ayuda}</p>${UI.notaAlergias(F.mascota.alergias)}</div>
          <div data-meds></div>
        </div>`,
        alMontar: (form) =>
          UI.editorMedicaciones(form.querySelector('[data-meds]'), lista, { nueva: { tipo: 'tratamiento' }, anidado: true, placeholder: t('Ej.: Amoxicilina, Meloxicam') }),
      },
      cuerpo(d) {
        const problema = UI.validarMedicaciones(lista);
        if (problema) throw new Error(problema);
        return { ...d, medicaciones: UI.medicacionesParaEnviar(lista) };
      },
      mensaje: (m) => (lista.length ? `${m} ${plural(lista.length, 'Con {n} medicación.', 'Con {n} medicaciones.')}` : m),
    };
  }

  function formEnfermedad(reg) {
    const meds = conMedicaciones(reg, t('Lo que le indicaron para esta enfermedad: podés cargar más de una, o ninguna.'));
    formularioModal({
      ...meds.opciones,
      titulo: reg ? t('Editar {nombre}', { nombre: reg.nombre }) : t('Agregar diagnóstico'),
      campos: [
        { nombre: 'nombre', etiqueta: t('Enfermedad'), requerido: true, ancho: 'completo', placeholder: t('Ej.: Otitis, Dermatitis'), attrs: 'maxlength="160"' },
        { nombre: 'fecha_diagnostico', etiqueta: t('Fecha de diagnóstico'), tipo: 'date', attrs: `max="${Fechas.hoyISO()}"` },
        { nombre: 'estado', etiqueta: t('Estado'), tipo: 'select', opciones: [['activa', t('Activa')], ['cronica', t('Crónica')], ['tratada', t('Tratada')]] },
        { nombre: 'notas', etiqueta: t('Notas'), tipo: 'textarea', ancho: 'completo', placeholder: t('Síntomas, tratamiento, indicaciones...') },
      ],
      valores: reg || { estado: 'activa', fecha_diagnostico: Fechas.hoyISO() },
      alEnviar: (d) =>
        reg
          ? guardar(`/api/enfermedades/${reg.id}`, 'PUT', d, t('Diagnóstico actualizado.'))
          : guardar(`/api/mascotas/${id}/enfermedades`, 'POST', meds.cuerpo(d), meds.mensaje(t('Diagnóstico agregado.'))),
    });
  }

  function formIntervencion(reg) {
    const meds = conMedicaciones(reg, t('Lo que le indicaron por la intervención (analgésico, antibiótico...): podés cargar más de una, o ninguna.'));
    formularioModal({
      ...meds.opciones,
      titulo: reg ? t('Editar {nombre}', { nombre: reg.nombre }) : t('Agregar intervención'),
      campos: [
        { nombre: 'tipo', etiqueta: t('Tipo'), tipo: 'select', opciones: [['castracion', t('Castración')], ['cirugia', t('Cirugía')], ['otro', t('Otra')]] },
        { nombre: 'nombre', etiqueta: t('Intervención'), requerido: true, placeholder: t('Ej.: Castración, extracción dental'), attrs: 'maxlength="160"' },
        { nombre: 'fecha', etiqueta: t('Fecha'), tipo: 'date', attrs: `max="${Fechas.hoyISO()}"`, ayuda: t('Si no la sabés, dejala vacía.') },
        { nombre: 'notas', etiqueta: t('Notas'), tipo: 'textarea', ancho: 'completo', placeholder: t('Evolución, indicaciones, complicaciones...') },
      ],
      valores: reg || { tipo: 'castracion', nombre: t('Castración') },
      alMontar(form) {
        // Sugerir el nombre según el tipo, sin pisar lo que se escribió
        const e = form.elements;
        e.tipo.addEventListener('change', () => {
          if (!e.nombre.value || e.nombre.value === t('Castración')) e.nombre.value = e.tipo.value === 'castracion' ? t('Castración') : '';
        });
        if (meds.opciones.alMontar) meds.opciones.alMontar(form);
      },
      alEnviar: (d) =>
        reg
          ? guardar(`/api/intervenciones/${reg.id}`, 'PUT', d, t('Intervención actualizada.'))
          : guardar(`/api/mascotas/${id}/intervenciones`, 'POST', meds.cuerpo(d), meds.mensaje(t('Intervención agregada.'))),
    });
  }

  function formPeso() {
    formularioModal({
      titulo: t('Registrar peso'),
      campos: [
        { nombre: 'peso_kg', etiqueta: t('Peso (kg)'), tipo: 'number', requerido: true, attrs: 'min="0.01" max="999" step="0.01" inputmode="decimal"' },
        { nombre: 'fecha', etiqueta: t('Fecha'), tipo: 'date', requerido: true, attrs: `max="${Fechas.hoyISO()}"` },
      ],
      valores: { fecha: Fechas.hoyISO() },
      alEnviar: (d) => guardar(`/api/mascotas/${id}/pesos`, 'POST', d, t('Peso registrado.')),
    });
  }

  function abrirFormulario(tipo, reg) {
    if (tipo === 'medicaciones') return formMedicacion(reg);
    if (tipo === 'vacuna') return formMedicacion(null, 'vacuna');
    if (tipo === 'enfermedades') return formEnfermedad(reg);
    if (tipo === 'intervenciones') return formIntervencion(reg);
    if (tipo === 'pesos') return formPeso();
    return null;
  }

  // ------------------------------------------------------------ compartir (link y QR)
  // Un link de sólo lectura que se abre sin cuenta: el carnet de vacunación o la ficha completa
  // (routes/compartir.js). Hay como mucho uno activo por alcance; dejar de compartir lo corta.
  const ALCANCES_COMPARTIR = [
    { id: 'carnet', titulo: t('Carnet de vacunación'), icono: 'vaccines', texto: t('Vacunas, vencimientos y el carnet escaneado. Para la guardería, la peluquería, un viaje o una adopción.') },
    { id: 'ficha', titulo: t('Ficha completa'), icono: 'description', texto: t('Además: medicación, enfermedades, cirugías, peso y observaciones. Para otro veterinario o quien la cuide.') },
  ];

  async function bajarQR(link) {
    const svg = link.qr.replace('<svg ', '<svg width="900" height="900" ');
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise((listo, error) => { img.onload = listo; img.onerror = error; img.src = url; });
      const c = document.createElement('canvas');
      c.width = 1000;
      c.height = 1160;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingEnabled = false;
      g.drawImage(img, 50, 50, 900, 900);
      g.textAlign = 'center';
      g.fillStyle = '#131e1c';
      g.font = '600 46px Inter, system-ui, sans-serif';
      g.fillText(link.titulo, 500, 1030, 920);
      g.fillStyle = '#3e4944';
      g.font = '32px Inter, system-ui, sans-serif';
      g.fillText(t('Escaneá el código para verlo · Mi Fauna'), 500, 1090, 920);
      const blob = await new Promise((listo) => c.toBlob(listo, 'image/png'));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `qr-${UI.normalizar(F.mascota.nombre).replace(/[^a-z0-9]+/g, '-') || 'mascota'}-${link.alcance}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function copiar(texto, input) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch (e) {
      input.select(); // sin permiso de portapapeles: queda seleccionado para copiarlo a mano
      document.execCommand('copy');
    }
    avisar(t('Link copiado.'));
  }

  // El dueño ve todo; un cuidador (alguien de la familia) puede cargar datos pero no dar de baja,
  // compartir por link ni sumar a otros.
  function esDueno() {
    return !F || F.mascota.es_dueno !== false;
  }

  // ---------------------------------------------------------------- familia (cuidadores)
  async function abrirFamilia() {
    const m = F.mascota;
    const modal = UI.abrirModal({
      titulo: t('Familia de {nombre}', { nombre: m.nombre }),
      subtitulo: esDueno()
        ? t('Sumá a quienes también la cuidan: ven su ficha, cargan datos y registran las dosis. Así nadie se la da dos veces.')
        : t('Estas personas también cuidan a esta mascota.'),
      cuerpo: '<div data-panel-familia></div>',
    });
    const raiz = modal.cuerpo.querySelector('[data-panel-familia]');

    async function refrescar(datos) {
      raiz.innerHTML = cargando(t('Buscando...'));
      let info = datos;
      try {
        if (!info) info = await api(`/api/mascotas/${id}/cuidadores`);
      } catch (e) {
        raiz.innerHTML = `<p class="text-body-md text-error">${esc(e.message)}</p>`;
        return;
      }
      const yo = (Estado.usuario && Estado.usuario.email || '').toLowerCase();
      const filas = info.cuidadores
        .map((c) => {
          const soyYo = c.email === yo;
          const quitar = info.es_dueno || soyYo
            ? `<button type="button" class="btn btn-fantasma btn-sm" data-quitar="${c.id}" data-yo="${soyYo ? 1 : ''}">${icono(soyYo ? 'logout' : 'person_remove')}${soyYo ? t('Salir') : t('Quitar')}</button>`
            : '';
          return `<li class="flex items-center justify-between gap-3 py-2.5 border-b border-borde">
            <span class="min-w-0"><span class="block font-medium break-words">${esc(c.nombre || c.email)}${soyYo ? ` (${t('vos')})` : ''}</span>
            <span class="block text-body-sm text-on-surface-variant break-all">${c.nombre ? esc(c.email) + ' · ' : ''}${c.ya_entro ? t('Ya la puede ver') : t('Todavía no entró a Mi Fauna')}</span></span>${quitar}</li>`;
        })
        .join('');
      raiz.innerHTML = `
        ${filas ? `<ul class="mb-4">${filas}</ul>` : '<p class="text-body-md text-on-surface-variant mb-4">' + t('Todavía no sumaste a nadie.') + '</p>'}
        ${info.es_dueno ? `<form class="flex flex-col sm:flex-row gap-2" data-sumar novalidate>
          <div class="campo flex-1"><label for="fam-email">${t('Correo de su cuenta de Google')}</label>
          <input id="fam-email" name="email" type="email" required autocomplete="off" placeholder="nombre@gmail.com" class="entrada"></div>
          <button type="submit" class="btn btn-primario sm:self-end">${icono('person_add')}${t('Sumar')}</button>
        </form>
        <p class="text-body-sm text-on-surface-variant mt-3">${t('Le llega un correo de invitación. Entra con Google usando ese correo y ya ve la mascota en su lista. También le avisamos cuando le toque una dosis.')}</p>` : ''}`;
      const form = raiz.querySelector('[data-sumar]');
      if (form) {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const boton = form.querySelector('button');
          boton.disabled = true;
          try {
            const r = await api(`/api/mascotas/${id}/cuidadores`, { metodo: 'POST', cuerpo: { email: form.email.value } });
            avisar(r.invitacion === 'enviada' ? t('Listo. Le mandamos un correo de invitación.') : t('Listo. Ya puede entrar con Google con ese correo.'));
            refrescar({ es_dueno: true, cuidadores: r.cuidadores });
          } catch (err) {
            avisar(err.message, 'error');
            boton.disabled = false;
          }
        });
      }
      raiz.querySelectorAll('[data-quitar]').forEach((b) =>
        b.addEventListener('click', async () => {
          const salir = Boolean(b.dataset.yo);
          if (salir) {
            modal.cerrar();
            salirDeFamilia(b.dataset.quitar);
            return;
          }
          try {
            await api(`/api/cuidadores/${b.dataset.quitar}`, { metodo: 'DELETE' });
            avisar(t('Listo. Ya no la puede ver.'));
            refrescar();
          } catch (err) {
            avisar(err.message, 'error');
          }
        })
      );
    }
    refrescar();
  }

  // Un cuidador deja de ver la mascota (la del dueño no cambia).
  async function salirDeFamilia(cuidadorId) {
    const m = F.mascota;
    let idCuidador = cuidadorId;
    try {
      if (!idCuidador) {
        const info = await api(`/api/mascotas/${id}/cuidadores`);
        const yo = (Estado.usuario && Estado.usuario.email || '').toLowerCase();
        const fila = info.cuidadores.find((c) => c.email === yo);
        if (!fila) return;
        idCuidador = fila.id;
      }
      const ok = await confirmar({
        titulo: t('Dejar de cuidar a {nombre}', { nombre: esc(m.nombre) }),
        texto: t('Deja de aparecer en tu lista. Sus datos no cambian y su dueño te puede volver a sumar.'),
        aceptar: t('Dejar de cuidarla'),
        peligro: true,
      });
      if (!ok) return;
      await api(`/api/cuidadores/${idCuidador}`, { metodo: 'DELETE' });
      location.href = '/app.html#mascotas';
    } catch (e) {
      avisar(e.message, 'error');
    }
  }

  async function abrirCompartir(alcanceInicial) {
    const m = F.mascota;
    let alcance = alcanceInicial;
    let links = [];
    const modal = UI.abrirModal({
      titulo: t('Compartir a {nombre}', { nombre: m.nombre }),
      subtitulo: t('Quien tenga el link o escanee el QR lo ve sin cuenta y sin poder cambiar nada. Siempre muestra lo último que cargaste.'),
      cuerpo: '<div data-panel-compartir></div>',
    });
    const raiz = modal.cuerpo.querySelector('[data-panel-compartir]');
    raiz.innerHTML = cargando(t('Buscando tus links...'));
    try {
      links = await api(`/api/mascotas/${id}/compartidos`);
    } catch (e) {
      raiz.innerHTML = `<p class="text-body-md text-error">${esc(e.message)}</p>`;
      return;
    }

    const actual = () => links.find((l) => l.alcance === alcance);

    function resultado(l) {
      const textoWhatsapp = encodeURIComponent(`${l.titulo}: ${l.url}`);
      return `<div class="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
        <div class="w-44 h-44 shrink-0 rounded-xl bg-white p-2 border border-borde [&>svg]:w-full [&>svg]:h-full" role="img" aria-label="${t('Código QR del link')}">${l.qr}</div>
        <div class="flex flex-col gap-3 w-full min-w-0">
          <div class="campo">
            <label for="link-compartido">${t('Link')}</label>
            <div class="flex gap-2">
              <input id="link-compartido" class="entrada flex-1 min-w-0" readonly value="${esc(l.url)}">
              <button type="button" class="btn btn-secundario shrink-0" data-copiar>${icono('content_copy')}${t('Copiar')}</button>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <a class="btn btn-primario btn-sm" href="https://wa.me/?text=${textoWhatsapp}" target="_blank" rel="noopener noreferrer">${icono('chat')}WhatsApp</a>
            ${navigator.share ? `<button type="button" class="btn btn-secundario btn-sm" data-nativo>${icono('ios_share')}${t('Compartir')}</button>` : ''}
            <button type="button" class="btn btn-secundario btn-sm" data-bajar-qr>${icono('qr_code_2')}${t('Descargar QR')}</button>
            <a class="btn btn-fantasma btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener">${icono('open_in_new')}${t('Ver')}</a>
          </div>
          <p class="text-body-sm text-on-surface-variant">${l.vistas ? plural(l.vistas, 'Lo abrieron {n} vez', 'Lo abrieron {n} veces') : t('Todavía nadie lo abrió')} · ${t('creado el {fecha}', { fecha: fecha(l.creado_en) })}</p>
          <button type="button" class="btn btn-fantasma btn-sm self-start text-error" data-cortar>${icono('link_off')}${t('Dejar de compartir')}</button>
        </div>
      </div>`;
    }

    function pintarPanel() {
      const l = actual();
      raiz.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="${t('Qué compartir')}">${ALCANCES_COMPARTIR.map(
        (a) => `<button type="button" role="radio" aria-checked="${a.id === alcance}" data-alcance="${a.id}"
            class="text-left p-3 rounded-xl border foco ${a.id === alcance ? 'border-primary bg-primary/10' : 'border-borde hover:bg-surface-container-low'}">
            <span class="flex items-center gap-2 text-label-md flex-wrap">${icono(a.icono, 'text-primary', 20)}${a.titulo}${links.some((x) => x.alcance === a.id) ? insignia(t('Compartido'), 'ok') : ''}</span>
            <span class="block text-body-sm text-on-surface-variant mt-1">${a.texto}</span>
          </button>`
      ).join('')}</div>
      <div class="mt-5 pt-5 border-t border-borde">${
        l
          ? resultado(l)
          : `<div class="flex flex-col items-start gap-3">
              <p class="text-body-md text-on-surface-variant">${alcance === 'ficha' ? t('Todavía no compartiste la ficha completa.') : t('Todavía no compartiste el carnet de vacunación.')}</p>
              <button type="button" class="btn btn-primario" data-crear>${icono('qr_code_2')}${t('Crear link y QR')}</button>
            </div>`
      }</div>`;
    }

    raiz.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const l = actual();
      try {
        if (b.dataset.alcance) {
          alcance = b.dataset.alcance;
          pintarPanel();
          raiz.querySelector(`[data-alcance="${alcance}"]`).focus();
        } else if ('crear' in b.dataset) {
          b.disabled = true;
          links.push(await api(`/api/mascotas/${id}/compartidos`, { metodo: 'POST', cuerpo: { alcance } }));
          pintarPanel();
        } else if ('copiar' in b.dataset) {
          await copiar(l.url, raiz.querySelector('#link-compartido'));
        } else if ('nativo' in b.dataset) {
          await navigator.share({ title: l.titulo, text: l.titulo, url: l.url }).catch(() => {});
        } else if ('bajarQr' in b.dataset) {
          await bajarQR(l);
        } else if ('cortar' in b.dataset) {
          const ok = await confirmar({
            titulo: t('Dejar de compartir'),
            texto: t('El link y el QR dejan de funcionar al instante, también para quien ya los tenga. Si después volvés a compartir, se crea uno nuevo.'),
            aceptar: t('Dejar de compartir'),
            peligro: true,
          });
          if (!ok) return;
          await api(`/api/compartidos/${l.id}`, { metodo: 'DELETE' });
          links = links.filter((x) => x.id !== l.id);
          avisar(t('Listo: ese link ya no funciona.'));
          pintarPanel();
        }
      } catch (err) {
        avisar(err.message, 'error');
        b.disabled = false;
      }
    });
    pintarPanel();
  }

  // ------------------------------------------------------------ acciones
  const PREGUNTA_BORRAR = {
    medicaciones: '¿Querés eliminar esta medicación? Deja de mostrarse, pero queda guardada en la base.',
    enfermedades: '¿Querés eliminar este diagnóstico? Deja de mostrarse, pero queda guardado en la base.',
    intervenciones: '¿Querés eliminar esta intervención? Deja de mostrarse, pero queda guardada en la base.',
    pesos: '¿Querés eliminar este registro de peso? Deja de mostrarse, pero queda guardado en la base.',
  };

  async function borrarRegistro(tabla, rid) {
    const asociadas = COL_VINCULO[tabla] ? medicacionesDe(tabla, Number(rid)).length : 0;
    const ok = await confirmar({
      titulo: t('Eliminar registro'),
      texto: `${t(PREGUNTA_BORRAR[tabla])}${
        asociadas ? ` ${plural(asociadas, 'Su medicación sigue activa en Medicación: si ya no la toma, eliminala aparte.', 'Sus {n} medicaciones siguen activas en Medicación: si ya no las toma, eliminalas aparte.')}` : ''
      }`,
      aceptar: t('Eliminar'),
      peligro: true,
    });
    if (!ok) return;
    try {
      await guardar(`/api/${tabla}/${rid}`, 'DELETE', undefined, t('Registro eliminado.'));
    } catch (e) {
      avisar(e.message, 'error');
    }
  }

  function menuNuevo(boton) {
    abrirMenu(boton, [
      { texto: t('Medicación o antiparasitario'), icono: 'medication', accion: () => formMedicacion(null) },
      { texto: t('Vacuna'), icono: 'vaccines', accion: () => formMedicacion(null, 'vacuna') },
      { texto: t('Enfermedad'), icono: 'stethoscope', accion: () => formEnfermedad(null) },
      { texto: t('Intervención'), icono: 'surgical', accion: () => formIntervencion(null) },
      { texto: t('Peso'), icono: 'monitor_weight', accion: formPeso },
    ]);
  }

  function menuMas(boton) {
    const m = F.mascota;
    const opciones = [];
    if (m.foto_url) {
      opciones.push({
        texto: t('Quitar foto'),
        icono: 'hide_image',
        accion: async () => {
          if (!(await confirmar({ titulo: t('Quitar foto'), texto: t('¿Querés quitar la foto de {nombre}?', { nombre: esc(m.nombre) }), aceptar: t('Quitar') }))) return;
          try {
            await guardar(`/api/mascotas/${id}/foto`, 'DELETE', undefined, t('Foto quitada.'));
          } catch (e) {
            avisar(e.message, 'error');
          }
        },
      });
      opciones.push('-');
    }
    if (!esDueno()) {
      opciones.push({ texto: t('Dejar de cuidarla'), icono: 'logout', peligro: true, accion: salirDeFamilia });
    } else if (deBaja()) {
      opciones.push({
        texto: t('Reactivar'),
        icono: 'unarchive',
        accion: async () => {
          try {
            await guardar(`/api/mascotas/${id}/reactivar`, 'POST', undefined, t('{nombre} está activa de nuevo.', { nombre: m.nombre }));
          } catch (e) {
            avisar(e.message, 'error');
          }
        },
      });
    } else {
      opciones.push({ texto: t('Registrar deceso'), icono: 'local_florist', accion: formDeceso });
      opciones.push({
        texto: t('Dar de baja'),
        icono: 'archive',
        peligro: true,
        accion: async () => {
          const ok = await confirmar({
            titulo: t('Dar de baja a {nombre}', { nombre: esc(m.nombre) }),
            texto: t('Deja de aparecer en el dashboard y no se mandan más avisos. Todo su historial se conserva y la podés reactivar cuando quieras.'),
            aceptar: t('Dar de baja'),
            peligro: true,
          });
          if (!ok) return;
          try {
            await guardar(`/api/mascotas/${id}`, 'DELETE', undefined, t('{nombre} quedó dada de baja.', { nombre: m.nombre }));
          } catch (e) {
            avisar(e.message, 'error');
          }
        },
      });
    }
    abrirMenu(boton, opciones);
  }

  function formDeceso() {
    formularioModal({
      titulo: t('Registrar el deceso de {nombre}', { nombre: F.mascota.nombre }),
      subtitulo: t('Lo sentimos mucho. La ficha queda guardada con todo su historial y no se mandan más avisos.'),
      campos: [{ nombre: 'fecha_deceso', etiqueta: t('Fecha'), tipo: 'date', requerido: true, ancho: 'completo', attrs: `max="${Fechas.hoyISO()}"` }],
      valores: { fecha_deceso: Fechas.hoyISO() },
      enviar: t('Registrar'),
      alEnviar: (d) => guardar(`/api/mascotas/${id}`, 'PUT', d, t('Deceso registrado.')),
    });
  }

  async function subirArchivo(input, url, mensaje) {
    const archivo = input.files[0];
    input.value = '';
    if (!archivo) return;
    avisar(t('Subiendo archivo...'), 'info');
    try {
      await api(url, { metodo: 'POST', archivo });
      avisar(mensaje);
      Estado.mascotas = null;
      await cargar();
    } catch (e) {
      avisar(e.message, 'error');
    }
  }

  function imprimirCarnet() {
    const raiz = document.documentElement;
    raiz.classList.add('imprimir-carnet');
    const limpiar = () => {
      raiz.classList.remove('imprimir-carnet');
      window.removeEventListener('afterprint', limpiar);
    };
    window.addEventListener('afterprint', limpiar);
    window.print();
  }

  function buscarRegistro(tabla, rid) {
    return (F[tabla] || []).find((r) => String(r.id) === String(rid));
  }

  // Delegación: la página se repinta entera, así que los eventos se escuchan una sola vez acá.
  contenido.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !contenido.contains(b) || !F) return;
    const d = b.dataset;
    if (d.pestana) {
      pestana = d.pestana;
      history.replaceState(null, '', `${location.pathname}${location.search}${pestana === 'todo' ? '' : `#${pestana}`}`);
      pintar();
      contenido.querySelector(`[data-pestana="${pestana}"]`).focus();
    } else if ('imprimir' in d) window.print();
    else if ('imprimirCarnet' in d) imprimirCarnet();
    else if ('editar' in d) formMascota();
    else if ('compartirFicha' in d || 'compartirCarnet' in d) abrirCompartir('carnet');
    else if ('familia' in d) abrirFamilia();
    else if ('nuevo' in d) menuNuevo(b);
    else if ('mas' in d) menuMas(b);
    else if (d.agregarMed) formMedicacion(null, 'tratamiento', d.agregarMed);
    else if (d.agregar) abrirFormulario(d.agregar);
    else if (d.aplicar) {
      const med = buscarRegistro('medicaciones', d.aplicar);
      if (med && (await registrarDosis({ ...med, mascota: F.mascota.nombre, zona: F.mascota.zona, alergias: F.mascota.alergias }))) await cargar();
    } else if (d.entrega || d.stock) {
      const med = { ...buscarRegistro('medicaciones', d.entrega || d.stock), mascota: F.mascota.nombre, zona: F.mascota.zona };
      if (await (d.entrega ? UI.sumarEntrega(med) : UI.controlarStock(med))) await cargar();
    } else if (d.editarReg) {
      const [tabla, rid] = d.editarReg.split(':');
      abrirFormulario(tabla, buscarRegistro(tabla, rid));
    } else if (d.borrarReg) {
      const [tabla, rid] = d.borrarReg.split(':');
      borrarRegistro(tabla, rid);
    } else if (d.borrarCarnet) {
      const ok = await confirmar({
        titulo: t('Quitar carnet'),
        texto: t('El archivo deja de mostrarse en la ficha (queda guardado en el servidor).'),
        aceptar: t('Quitar'),
        peligro: true,
      });
      if (ok) {
        try {
          await guardar(`/api/carnets/${d.borrarCarnet}`, 'DELETE', undefined, t('Carnet quitado.'));
        } catch (err) {
          avisar(err.message, 'error');
        }
      }
    }
  });

  // Si el usuario cambia su configuración de avisos, la ficha muestra la nueva.
  window.addEventListener('avisos-cambiados', () => {
    if (F) pintar();
  });

  // Un enlace a #carnet (u otra pestaña) con la ficha ya abierta cambia de pestaña sin recargar.
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    const nueva = SECCIONES[h] !== undefined ? h : 'todo';
    if (F && nueva !== pestana) {
      pestana = nueva;
      pintar();
    }
  });

  contenido.addEventListener('change', (e) => {
    if (e.target.matches('[data-subir-foto]')) subirArchivo(e.target, `/api/mascotas/${id}/foto`, t('Foto actualizada.'));
    if (e.target.matches('[data-subir-carnet]')) subirArchivo(e.target, `/api/mascotas/${id}/carnets`, t('Carnet subido.'));
  });

  // ------------------------------------------------------------ arranque
  (async () => {
    if (!id) {
      location.replace('/app.html#mascotas');
      return;
    }
    const usuario = await UI.iniciarPagina('historial');
    if (!usuario) return;
    contenido.innerHTML = cargando(t('Cargando la ficha...'));
    await cargar();
  })();
})();
