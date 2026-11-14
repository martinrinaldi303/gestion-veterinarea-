// Detección de intención del asistente. PURA (sin base): testeada en tests/asistente.test.js.

function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // sin acentos (ñ -> n)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// En orden de prioridad: gana la primera que coincide.
// Clave de UNA palabra => coincide por inicio de palabra ("enferm" con "enfermedades";
// "edad" ya NO coincide dentro de "enfermedades"). Clave con espacios => frase.
const INTENCIONES = [
  ['ayuda', ['ayuda', 'que puedo preguntar', 'que sabes', 'ejemplos', 'comandos']],
  ['frecuencia', ['cada cuanto', 'cada cuantos', 'cada cuantas', 'frecuencia', 'seguido', 'cuantas veces']],
  ['atrasadas', ['atrasad', 'vencid', 'olvid', 'se paso', 'se pasaron', 'sin aplicar']],
  ['historial', ['historial', 'aplicad', 'por mes', 'mensual', 'ultimos meses']],
  ['vacunas', ['vacun', 'carnet', 'antirrabic', 'rabia']],
  ['antiparasitarios', ['antiparasit', 'desparasit', 'pipeta', 'pulga', 'garrapata', 'parasit']],
  [
    'proximas',
    [
      'proxim', 'toca', 'tocan', 'cuando toca', 'cuando le toca', 'cuando hay que', 'cuando tiene que',
      'pendiente', 'recordatorio', 'medicacion', 'medicament', 'remedio', 'dosis', 'tratamiento',
      'agenda', 'pastilla', 'toma', 'toman',
    ],
  ],
  ['peso', ['peso', 'pesa', 'pesan', 'kilo', 'kg', 'gordo', 'flaco', 'engord', 'adelgaz']],
  ['enfermedades', ['enferm', 'patolog', 'diagnost', 'sintoma', 'salud']],
  ['intervenciones', ['castra', 'cirug', 'operac', 'operad', 'interven', 'quirurg', 'esteriliz']],
  ['alimento', ['aliment', 'comida', 'come', 'comen', 'dieta', 'balancead']],
  ['edad', ['edad', 'anos', 'cumple', 'naci', 'viej', 'joven']],
  ['bajas', ['fallec', 'muri', 'deceso', 'baja', 'bajas']],
  [
    'resumen',
    ['cuant', 'cantidad', 'total', 'lista', 'listado', 'mascota', 'tengo', 'tipo', 'animal', 'resumen', 'todas'],
  ],
].map(([nombre, claves]) => [nombre, claves.map(normalizar)]);

function coincide(q, palabras, clave) {
  return clave.includes(' ') ? q.includes(clave) : palabras.some((p) => p.startsWith(clave));
}

// Devuelve { intencion, mascota, entendida }.
// - Si se nombra una mascota y no hay otra intención (o es "resumen"), la intención es "ficha".
// - Si no se entiende nada, "resumen" con entendida=false.
function detectar(pregunta, mascotas = []) {
  const q = normalizar(pregunta);
  if (!q) return { intencion: 'ayuda', mascota: null, entendida: true };

  // Mascota mencionada: el nombre más largo primero ("Don Pepe" antes que "Pepe").
  const candidatas = mascotas
    .map((m) => ({ m, n: normalizar(m.nombre) }))
    .filter((c) => c.n)
    .sort((a, b) => b.n.length - a.n.length);
  const hallada = candidatas.find((c) => ` ${q} `.includes(` ${c.n} `));
  const mascota = hallada ? hallada.m : null;

  // El nombre no debe disparar intenciones (una mascota llamada "Pipeta", por ejemplo).
  const sinNombre = hallada ? ` ${q} `.replace(` ${hallada.n} `, ' ').trim() : q;
  const palabras = sinNombre.split(' ').filter(Boolean);

  let intencion = null;
  for (const [nombre, claves] of INTENCIONES) {
    if (claves.some((c) => coincide(sinNombre, palabras, c))) {
      intencion = nombre;
      break;
    }
  }

  if (mascota && (!intencion || intencion === 'resumen')) {
    return { intencion: 'ficha', mascota, entendida: true };
  }
  if (!intencion) return { intencion: 'resumen', mascota: null, entendida: false };
  return { intencion, mascota, entendida: true };
}

module.exports = { normalizar, detectar };
