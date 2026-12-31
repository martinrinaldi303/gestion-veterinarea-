// Ficha compartida por link (/c/<token>): de sólo lectura, sin cuenta. Muestra lo que arma
// lib/compartir.js según el alcance (carnet de vacunación o ficha completa).
(function () {
  'use strict';
  const {
    esc, fecha, fechaYHora, fechaLarga, edadTexto, kg, tipoLegible, ICONO_TIPO, icono, insignia,
    insigniaDosis, estadoDosis, cargando, estadoVacio, api, activarBotonesTema, activarBotonesIdioma, t, plural,
  } = UI;

  const contenido = document.getElementById('contenido');
  const coincide = location.pathname.match(/^\/c\/([A-Za-z0-9_-]{32})\/?$/);
  const token = coincide ? coincide[1] : new URLSearchParams(location.search).get('t');

  const invitacion = `<aside class="tarjeta p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-imprimir">
      <div class="flex items-start gap-3">
        <span class="w-10 h-10 shrink-0 rounded-xl grid place-items-center bg-primary/10 text-primary">${icono('pets', '', 22)}</span>
        <div><p class="text-headline-md">${t('¿Tenés mascota?')}</p>
        <p class="text-body-md text-on-surface-variant mt-0.5">${t('Llevá sus vacunas y remedios al día: Mi Fauna te avisa cuando le toca. Es gratis.')}</p></div>
      </div>
      <a href="/" class="btn btn-primario shrink-0">${t('Probar Mi Fauna')}</a>
    </aside>`;


  const vacio = (texto) => `<p class="text-body-md text-on-surface-variant">${texto}</p>`;

  function seccion(ic, titulo, subtitulo, cuerpo) {
    return `<section class="tarjeta overflow-hidden">
      <div class="tarjeta-cabecera">
        <div class="flex items-center gap-3 min-w-0">${icono(ic, 'text-primary', 22)}
          <div class="min-w-0"><h2 class="text-headline-md">${titulo}</h2>
          ${subtitulo ? `<p class="text-body-sm text-on-surface-variant">${subtitulo}</p>` : ''}</div>
        </div>
      </div>
      <div class="p-4 sm:p-5">${cuerpo}</div>
    </section>`;
  }

  function cabecera(d) {
    const m = d.mascota;
    const edad = edadTexto(m.fecha_nacimiento);
    const detalle = [esc(t(m.tipo_animal)), edad, m.castrado ? t('Castrado/a') : ''].filter(Boolean).join(' · ');
    return `<section class="tarjeta p-5 flex items-center gap-4">
      <div class="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-xl overflow-hidden bg-surface-container-high">
        ${
          m.foto_url
            ? `<img src="${esc(m.foto_url)}" alt="${esc(t('Foto de {nombre}', { nombre: m.nombre }))}" class="w-full h-full object-cover">`
            : `<div class="w-full h-full grid place-items-center bg-primary/10 text-primary" aria-hidden="true">${icono('pets', '', 36)}</div>`
        }
      </div>
      <div class="min-w-0">
        <p class="etiqueta">${esc(d.alcance === 'ficha' ? t('Ficha de salud') : t('Carnet de vacunación'))}</p>
        <h1 class="text-headline-xl break-words">${esc(m.nombre)}</h1>
        <p class="text-body-md text-on-surface-variant mt-0.5">${detalle}</p>
        ${m.fecha_nacimiento ? `<p class="text-body-sm text-on-surface-variant num">${t('Nacimiento: {fecha}', { fecha: fecha(m.fecha_nacimiento) })}</p>` : ''}
        ${m.fecha_deceso ? `<p class="text-body-sm text-on-surface-variant">${t('Deceso: {fecha}', { fecha: fecha(m.fecha_deceso) })}</p>` : ''}
      </div>
    </section>`;
  }

  function datosGenerales(m) {
    const fila = (etiqueta, valor) => `<div><dt class="etiqueta">${etiqueta}</dt><dd class="text-body-md mt-1 break-words">${valor}</dd></div>`;
    return `<section class="tarjeta p-5">
      <dl class="grid grid-cols-2 gap-4">
        ${fila(t('Peso actual'), m.peso_kg != null ? `<span class="num">${kg(m.peso_kg)}</span>` : '—')}
        ${fila(t('Alimentación'), esc(m.tipo_alimento) || '—')}
        <div class="col-span-2"><dt class="etiqueta">${t('Alergias')}</dt>
          <dd class="text-body-md mt-1 whitespace-pre-line break-words ${m.alergias ? 'px-3 py-2 rounded-lg bg-error/10 text-error font-medium' : ''}">${m.alergias ? esc(m.alergias) : t('Sin alergias cargadas.')}</dd></div>
        <div class="col-span-2"><dt class="etiqueta">${t('Observaciones')}</dt>
          <dd class="text-body-md mt-1 whitespace-pre-line">${m.notas ? esc(m.notas) : t('Sin observaciones.')}</dd></div>
      </dl>
    </section>`;
  }

  function carnet(d) {
    const tabla = d.vacunas.length
      ? `<div class="overflow-x-auto rounded-lg border border-borde"><table class="tabla tabla-movil">
          <thead><tr><th>${t('Vacuna')}</th><th>${t('Última aplicación')}</th><th>${t('Próximo vencimiento')}</th></tr></thead>
          <tbody>${d.vacunas
            .map((v) => {
              const frec = Fechas.describirFrecuencia(v.frecuencia_valor, v.frecuencia_unidad);
              return `<tr>
                <td data-etiqueta="${t('Vacuna')}"><span class="flex items-center gap-2">${icono(estadoDosis(v.proxima_fecha, v.proxima_hora).atrasada ? 'event_busy' : 'verified', 'text-primary', 18)}
                  <span><span class="block font-medium">${esc(v.nombre)}</span><span class="block text-body-sm text-on-surface-variant">${[esc(v.dosis), frec].filter(Boolean).join(' · ') || t('Sin frecuencia cargada')}</span>
                  ${v.notas ? `<span class="block text-body-sm text-on-surface-variant whitespace-pre-line">${esc(v.notas)}</span>` : ''}</span></span></td>
                <td data-etiqueta="${t('Última aplicación')}" class="num">${fechaYHora(v.fecha_aplicacion, v.hora_aplicacion)}</td>
                <td data-etiqueta="${t('Vencimiento')}"><span class="flex flex-col items-end sm:items-start gap-1">${v.proxima_fecha ? `<span class="num font-medium">${fechaYHora(v.proxima_fecha, v.proxima_hora)}</span>` : ''}${insigniaDosis(v.proxima_fecha, v.proxima_hora)}</span></td>
              </tr>`;
            })
            .join('')}</tbody></table></div>`
      : vacio(t('Todavía no tiene vacunas registradas.'));

    const aplicadas = d.vacunasAplicadas.length
      ? `<div><p class="etiqueta mb-2">${t('Dosis aplicadas')}</p>
          <ul class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">${d.vacunasAplicadas
            .map((a) => `<li class="flex items-center justify-between gap-3 py-1.5 border-b border-borde text-body-sm"><span>${esc(a.nombre)}</span><span class="num text-on-surface-variant">${fechaYHora(a.fecha, a.hora)}</span></li>`)
            .join('')}</ul></div>`
      : '';

    const escaneados = d.carnets.length
      ? `<div><p class="etiqueta mb-2">${t('Carnet escaneado')}</p>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">${d.carnets
            .map(
              (c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" class="block rounded-xl border border-borde overflow-hidden bg-surface-container-low foco" title="${t('Abrir {nombre}', { nombre: esc(c.nombre) })}">
                ${c.pdf ? `<div class="h-32 grid place-items-center text-on-surface-variant">${icono('picture_as_pdf', '', 40)}</div>` : `<img src="${esc(c.url)}" alt="${t('Carnet: {nombre}', { nombre: esc(c.nombre) })}" loading="lazy" class="w-full h-32 object-cover">`}
                <span class="block px-2.5 py-1.5 text-body-sm truncate">${esc(c.nombre)}</span></a>`
            )
            .join('')}</div></div>`
      : '';

    return seccion('vaccines', t('Carnet de vacunación'), t('Vacunas aplicadas y próximos vencimientos'), `<div class="flex flex-col gap-5">${tabla}${aplicadas}${escaneados}</div>`);
  }

  function medicacion(lista) {
    const cuerpo = lista.length
      ? `<div class="flex flex-col gap-3">${lista
          .map((md) => {
            const frec = Fechas.describirFrecuencia(md.frecuencia_valor, md.frecuencia_unidad);
            const detalle = [tipoLegible(md.tipo), esc(md.dosis), frec, md.para ? t('Para {cosa}', { cosa: esc(md.para) }) : ''].filter(Boolean).join(' · ');
            return `<article class="panel-suave p-4 rounded-xl flex flex-col gap-3">
              <div class="flex items-start gap-3 min-w-0">
                <div class="w-10 h-10 rounded-lg bg-primary/10 text-primary grid place-items-center shrink-0">${icono(ICONO_TIPO[md.tipo] || 'medication', '', 22)}</div>
                <div class="min-w-0"><h3 class="text-headline-md break-words">${esc(md.nombre)}</h3><p class="text-body-sm text-on-surface-variant">${detalle}</p></div>
              </div>
              <dl class="grid grid-cols-2 gap-3 p-3 rounded-lg bg-surface-container-lowest">
                <div><dt class="etiqueta">${t('Última aplicación')}</dt><dd class="text-label-md mt-1 num">${fechaYHora(md.fecha_aplicacion, md.hora_aplicacion)}</dd></div>
                <div><dt class="etiqueta">${t('Próxima dosis')}</dt><dd class="mt-1 flex flex-col items-start gap-1">${md.proxima_fecha ? `<span class="text-label-md num">${fechaYHora(md.proxima_fecha, md.proxima_hora)}</span>` : ''}${insigniaDosis(md.proxima_fecha, md.proxima_hora)}</dd></div>
              </dl>
              ${md.notas ? `<p class="text-body-sm text-on-surface-variant whitespace-pre-line">${esc(md.notas)}</p>` : ''}
            </article>`;
          })
          .join('')}</div>`
      : vacio(t('No toma medicación.'));
    return seccion('pill', t('Medicación'), t('Antiparasitarios y tratamientos con su frecuencia'), cuerpo);
  }

  function enfermedades(lista) {
    const ESTADO = { activa: [t('Activa'), 'aviso', 'monitor_heart'], cronica: [t('Crónica'), 'info', 'all_inclusive'], tratada: [t('Tratada'), 'ok', 'check_circle'] };
    const cuerpo = lista.length
      ? `<div class="flex flex-col gap-3">${lista
          .map((e) => {
            const [txt, clase, ic] = ESTADO[e.estado] || [e.estado, 'neutra'];
            return `<article class="panel-suave p-4 rounded-xl flex flex-col gap-2">
              <div class="flex items-center gap-2 flex-wrap"><h3 class="text-headline-md break-words">${esc(e.nombre)}</h3>${insignia(txt, clase, ic)}</div>
              <p class="text-body-sm text-on-surface-variant num">${t('Detección: {fecha}', { fecha: fecha(e.fecha_diagnostico) })}</p>
              ${e.notas ? `<p class="text-body-md whitespace-pre-line">${esc(e.notas)}</p>` : ''}
            </article>`;
          })
          .join('')}</div>`
      : vacio(t('No tiene enfermedades registradas.'));
    return seccion('stethoscope', t('Enfermedades'), t('Diagnósticos y su seguimiento'), cuerpo);
  }

  function intervenciones(lista) {
    const cuerpo = lista.length
      ? `<div class="flex flex-col gap-3">${lista
          .map(
            (i) => `<article class="panel-suave p-4 rounded-xl flex flex-col gap-2">
              <div class="flex items-center gap-2 min-w-0">${icono(ICONO_TIPO[i.tipo] || 'medical_services', 'text-tertiary', 20)}<h3 class="text-headline-md break-words">${esc(i.nombre)}</h3></div>
              <p class="text-body-sm text-on-surface-variant">${tipoLegible(i.tipo)} · ${i.fecha ? fecha(i.fecha) : t('sin fecha')}</p>
              ${i.notas ? `<p class="text-body-md whitespace-pre-line">${esc(i.notas)}</p>` : ''}
            </article>`
          )
          .join('')}</div>`
      : vacio(t('No tiene intervenciones registradas.'));
    return seccion('medical_services', t('Intervenciones'), t('Castración, cirugías y otros procedimientos'), cuerpo);
  }

  function pesos(lista) {
    const cuerpo = lista.length
      ? `<ul class="flex flex-col divide-y divide-borde text-body-md">${[...lista]
          .reverse()
          .slice(0, 8)
          .map((p) => `<li class="py-1.5 flex items-center justify-between gap-2"><span class="num text-on-surface-variant">${fecha(p.fecha)}</span><span class="num font-medium">${kg(p.peso_kg)}</span></li>`)
          .join('')}</ul>`
      : vacio(t('Todavía no hay pesos registrados.'));
    return seccion('monitor_weight', t('Evolución de peso'), lista.length ? plural(lista.length, '{n} registro', '{n} registros') : '', cuerpo);
  }

  function pintar(d) {
    document.title = `${d.titulo} · Mi Fauna`;
    const partes = [cabecera(d)];
    if (d.alcance === 'ficha') partes.push(datosGenerales(d.mascota));
    partes.push(carnet(d));
    if (d.alcance === 'ficha') {
      partes.push(medicacion(d.medicaciones), enfermedades(d.enfermedades), intervenciones(d.intervenciones), pesos(d.pesos));
    }
    partes.push(`<p class="text-body-sm text-on-surface-variant flex items-start gap-1.5">${icono('update', 'mt-px', 16)}<span>${t('Se actualiza sola con lo que carga su dueño. Consultada el {fecha}.', { fecha: t('{dia} de {anio}', { dia: esc(fechaLarga(Fechas.hoyISO())), anio: Fechas.hoyISO().slice(0, 4) }) })}</span></p>`);
    partes.push(invitacion);
    contenido.innerHTML = `<div class="flex flex-col gap-6">${partes.join('')}</div>`;
    document.querySelector('[data-imprimir]').hidden = false;
  }

  function noDisponible(texto) {
    document.title = t('Link no disponible · Mi Fauna');
    contenido.innerHTML = `<div class="flex flex-col gap-6">
      <div class="tarjeta">${estadoVacio({ icono: 'link_off', titulo: t('Este link ya no está disponible'), texto: esc(texto) })}</div>
      ${invitacion}
    </div>`;
  }

  document.querySelector('[data-tema]').insertAdjacentHTML('beforebegin', UI.botonIdioma());
  activarBotonesTema();
  activarBotonesIdioma();
  document.querySelector('[data-imprimir]').addEventListener('click', () => window.print());

  (async () => {
    if (!token || !/^[A-Za-z0-9_-]{32}$/.test(token)) return noDisponible(t('El link está incompleto: pedile a quien te lo pasó que lo vuelva a enviar.'));
    contenido.innerHTML = cargando(t('Cargando la ficha...'));
    try {
      pintar(await api(`/api/compartido/${token}`));
    } catch (e) {
      noDisponible(e.status === 404 ? t('Puede que su dueño haya dejado de compartirlo.') : e.message);
    }
  })();
})();
