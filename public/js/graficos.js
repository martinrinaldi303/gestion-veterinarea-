// Gráficos (window.Graficos) sobre Chart.js, con las reglas de visualización del proyecto:
// - una sola serie => un solo color (azul de datos) y sin leyenda
// - rojo "crítico" sólo para lo vencido; el estado también va en texto (tooltip y tabla)
// - barras de hasta 24px con punta redondeada; líneas de 2px; puntos con anillo de 2px
// - grilla en línea fina y continua; cada gráfico trae su tabla de datos
// - un solo dato no se grafica: se muestra como cifra
// - al cambiar claro/oscuro se vuelven a dibujar con los colores del tema
(function () {
  'use strict';
  const vivos = new Set();
  const { t } = UI;

  function color(nombre, alfa = 1) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(`--c-${nombre}`).trim();
    return `rgb(${v} / ${alfa})`;
  }

  function texto(v, spec) {
    // negativosCriticos: los datos son días hasta la dosis (negativo = vencida).
    if (spec.negativosCriticos) {
      if (v < 0) return v === -1 ? t('vencida hace 1 día') : t('vencida hace {n} días', { n: -v });
      if (v === 0) return t('hoy');
      return v === 1 ? t('en 1 día') : t('en {n} días', { n: v });
    }
    return `${UI.numero(v)}${spec.unidad ? ` ${spec.unidad}` : ''}`;
  }

  function colorDe(v, spec) {
    if (spec.color === 'critico' || (spec.negativosCriticos && v < 0)) return color('critico');
    return color('dato');
  }

  function tablaDatos(spec) {
    const filas = spec.labels
      .map((l, i) => `<tr><td>${UI.esc(l)}</td><td class="der num">${UI.esc(texto(spec.datos[i], spec))}</td></tr>`)
      .join('');
    return `<details class="mt-3">
      <summary class="text-label-md text-on-surface-variant cursor-pointer select-none w-fit">${t('Ver datos en tabla')}</summary>
      <div class="mt-2 overflow-x-auto rounded-lg border border-borde">
        <table class="tabla"><thead><tr><th>${t('Dato')}</th><th class="der">${t('Valor')}</th></tr></thead><tbody>${filas}</tbody></table>
      </div>
    </details>`;
  }

  function recortar(t, max = 26) {
    const s = String(t);
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  }

  function crear(canvas, spec) {
    const linea = spec.tipo === 'line';
    const horizontal = !linea && Boolean(spec.horizontal);
    const tinta = color('on-surface-variant');
    const fuente = { family: 'Inter, system-ui, sans-serif', size: 11 };
    const enteros = spec.datos.every((v) => Number.isInteger(v));
    // En pantallas angostas los rótulos largos se acortan más (el texto completo está en el tooltip y la tabla).
    const angosto = canvas.parentElement.clientWidth < 420;
    const maxRotulo = horizontal ? (angosto ? 14 : 26) : angosto ? 8 : 12;

    const ejeValor = {
      beginAtZero: !linea,
      grace: linea ? '10%' : 0,
      grid: { color: color('grilla'), lineWidth: 1, drawTicks: false },
      border: { display: false },
      ticks: {
        color: tinta,
        font: fuente,
        padding: 8,
        precision: enteros ? 0 : undefined,
        callback: (v) => UI.numero(v),
      },
    };
    const ejeCategoria = {
      grid: { display: false },
      border: { color: color('eje') },
      ticks: {
        color: tinta,
        font: fuente,
        autoSkip: !horizontal,
        maxRotation: 0,
        callback(valor) {
          return recortar(this.getLabelForValue(valor), maxRotulo);
        },
      },
    };

    return new Chart(canvas, {
      type: linea ? 'line' : 'bar',
      data: {
        labels: spec.labels,
        datasets: [
          linea
            ? {
                data: spec.datos,
                borderColor: color('dato'),
                backgroundColor: color('dato', 0.1),
                borderWidth: 2,
                fill: true,
                tension: 0,
                borderCapStyle: 'round',
                borderJoinStyle: 'round',
                pointRadius: 4,
                pointHoverRadius: 6,
                pointBackgroundColor: color('dato'),
                pointBorderColor: color('surface-container-lowest'),
                pointBorderWidth: 2,
                pointHitRadius: 14,
              }
            : {
                data: spec.datos,
                backgroundColor: spec.datos.map((v) => colorDe(v, spec)),
                borderRadius: 4,
                borderSkipped: 'start',
                maxBarThickness: 24,
                categoryPercentage: 0.8,
                barPercentage: 0.9,
              },
        ],
      },
      options: {
        indexAxis: horizontal ? 'y' : 'x',
        responsive: true,
        maintainAspectRatio: false,
        animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 300 },
        interaction: { mode: 'index', intersect: false, axis: horizontal ? 'y' : 'x' },
        layout: { padding: { top: 4, right: 8 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: color('inverse-surface'),
            titleColor: color('inverse-on-surface'),
            bodyColor: color('inverse-on-surface'),
            titleFont: { ...fuente, weight: '600' },
            bodyFont: fuente,
            displayColors: false,
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => texto(spec.datos[ctx.dataIndex], spec),
            },
          },
        },
        scales: horizontal ? { x: ejeValor, y: ejeCategoria } : { x: ejeCategoria, y: ejeValor },
      },
    });
  }

  // Dibuja `spec` dentro de `contenedor` (reemplaza su contenido).
  // spec = { tipo: 'bar'|'line', titulo, labels, datos, unidad, horizontal, negativosCriticos, color }
  function dibujar(contenedor, spec) {
    contenedor.innerHTML = '';
    if (!spec || !spec.labels || !spec.labels.length) {
      contenedor.innerHTML = `<p class="text-body-md text-on-surface-variant py-6 text-center">${t('Todavía no hay datos para mostrar.')}</p>`;
      return null;
    }
    if (spec.labels.length === 1) {
      contenedor.innerHTML = `<div class="py-6 text-center">
        <p class="text-[2.25rem] leading-none font-semibold">${UI.esc(texto(spec.datos[0], spec))}</p>
        <p class="text-body-md text-on-surface-variant mt-2">${UI.esc(spec.labels[0])}</p>
      </div>`;
      return null;
    }
    const horizontal = spec.tipo !== 'line' && spec.horizontal;
    const alto = horizontal ? Math.max(140, spec.labels.length * 36 + 40) : 240;
    const marco = document.createElement('div');
    marco.className = 'grafico-marco';
    marco.style.position = 'relative';
    marco.style.height = `${alto}px`;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t('{titulo}. Los valores están en la tabla de abajo.', { titulo: spec.titulo || t('Gráfico') }));
    marco.appendChild(canvas);
    contenedor.appendChild(marco);
    contenedor.insertAdjacentHTML('beforeend', tablaDatos(spec));

    const g = { canvas, spec, chart: crear(canvas, spec) };
    vivos.add(g);
    return g;
  }

  window.addEventListener('tema-cambiado', () => {
    for (const g of [...vivos]) {
      g.chart.destroy();
      if (!g.canvas.isConnected) {
        vivos.delete(g);
        continue;
      }
      g.chart = crear(g.canvas, g.spec);
    }
  });

  window.Graficos = { dibujar };
})();
