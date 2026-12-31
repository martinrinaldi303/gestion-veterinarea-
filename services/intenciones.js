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
// Cada intención tiene sus claves en español y después en inglés (la app es bilingüe y se entiende
// cualquiera de los dos, elija el idioma que elija). Una clave en inglés no puede ser el comienzo de
// una palabra común en español: por eso no están "due" (dueño), "card" (cardiopatía), "fat" (fatiga) ni "all" (allí).
const INTENCIONES = [
  [
    'ayuda',
    ['ayuda', 'que puedo preguntar', 'que sabes', 'ejemplos', 'comandos',
      'help', 'what can i ask', 'what do you know', 'examples', 'command'],
  ],
  ['alergias', ['alerg', 'allerg']], // va primero: "¿es alérgico a alguna medicación?" no pregunta por la próxima dosis
  // "¿cuántas pastillas quedan?", "¿qué hay que comprar?". Antes que `proximas`, que se queda con "pastilla".
  [
    'stock',
    ['stock', 'cuanto queda', 'cuantas queda', 'cuantos queda', 'cuantas pastillas', 'cuantos comprimidos', 'queda poc', 'quedan poc',
      'que pedir', 'hay que comprar', 'que comprar', 'reponer', 'alcanza', 'se termin', 'se acab',
      'run out', 'running low', 'running out', 'refill', 'restock', 'how many pills', 'how many tablets', 'need to buy', 'need to order'],
  ],
  [
    'frecuencia',
    ['cada cuanto', 'cada cuantos', 'cada cuantas', 'frecuencia', 'seguido', 'cuantas veces',
      'how often', 'frequen', 'often', 'how many times', 'interval'],
  ],
  [
    'atrasadas',
    ['atrasad', 'vencid', 'olvid', 'se paso', 'se pasaron', 'sin aplicar',
      'overdue', 'missed', 'forgot', 'behind', 'past due', 'not given', 'expired'],
  ],
  [
    'historial',
    ['historial', 'aplicad', 'por mes', 'mensual', 'ultimos meses',
      'histor', 'given', 'per month', 'monthly', 'last months', 'past months'],
  ],
  ['vacunas', ['vacun', 'carnet', 'antirrabic', 'rabia', 'vaccin', 'shot', 'rabies']],
  [
    'antiparasitarios',
    ['antiparasit', 'desparasit', 'pipeta', 'pulga', 'garrapata', 'parasit', 'deworm', 'worm', 'flea', 'tick'],
  ],
  [
    'proximas',
    [
      'proxim', 'toca', 'tocan', 'cuando toca', 'cuando le toca', 'cuando hay que', 'cuando tiene que',
      'pendiente', 'recordatorio', 'medicacion', 'medicament', 'remedio', 'dosis', 'tratamiento',
      'agenda', 'pastilla', 'toma', 'toman',
      'next', 'upcoming', 'coming up', 'due soon', 'is due', 'are due', 'due date', 'pending', 'remind',
      'medic', 'dose', 'treatment', 'schedule', 'pill', 'tablet',
    ],
  ],
  [
    'peso',
    ['peso', 'pesa', 'pesan', 'kilo', 'kg', 'gordo', 'flaco', 'engord', 'adelgaz',
      'weigh', 'pound', 'lbs', 'heavy', 'overweight', 'thin', 'skinny'],
  ],
  [
    'enfermedades',
    ['enferm', 'patolog', 'diagnost', 'sintoma', 'salud',
      'disease', 'illness', 'ill', 'sick', 'condition', 'diagnos', 'symptom', 'health', 'patholog'],
  ],
  [
    'intervenciones',
    ['castra', 'cirug', 'operac', 'operad', 'interven', 'quirurg', 'esteriliz',
      'neuter', 'spay', 'surger', 'surgic', 'operat', 'procedure', 'sterili'],
  ],
  [
    'alimento',
    ['aliment', 'comida', 'come', 'comen', 'dieta', 'balancead', 'food', 'diet', 'eat', 'feed', 'kibble'],
  ],
  ['edad', ['edad', 'anos', 'cumple', 'naci', 'viej', 'joven', 'age', 'old', 'birthday', 'born', 'young']],
  [
    'bajas',
    ['fallec', 'muri', 'deceso', 'baja', 'bajas', 'passed away', 'pass away', 'died', 'dead', 'death', 'deceased'],
  ],
  [
    'resumen',
    ['cuant', 'cantidad', 'total', 'lista', 'listado', 'mascota', 'tengo', 'tipo', 'animal', 'resumen', 'todas',
      'how many', 'count', 'list', 'pet', 'have', 'kind', 'summary', 'overview'],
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
