// Páginas de texto (privacidad.html y ayuda.html): los botones de tema e idioma. No piden sesión.
// Cada página trae el texto en los dos idiomas (data-version): queda sólo el del idioma elegido,
// así los id de las secciones no se repiten y un link como /ayuda.html#familia va a la que se ve.
(function () {
  'use strict';
  UI.activarBotonesTema();
  UI.activarBotonesIdioma();
  const versiones = document.querySelectorAll('[data-version]');
  if (!versiones.length) return;
  versiones.forEach((v) => {
    if (v.dataset.version !== UI.idioma) v.remove();
  });
  if (location.hash.length > 1) {
    const destino = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (destino) destino.scrollIntoView();
  }
})();
