# Cambios

## 1.1.0 (15/11/2026)

### Novedades

- **Varias medicaciones por enfermedad o intervención.** En la ficha, cada enfermedad e
  intervención muestra su medicación (registrar dosis, editar, eliminar) y tiene "Agregar
  medicación". "Agregar diagnóstico" y "Agregar intervención" cargan varias de una vez.
- **Alta guiada en 5 pasos**, con uno nuevo de Enfermedades. Cada intervención y cada enfermedad
  puede llevar su medicación.
- El formulario de medicación tiene "Asociada a". "Medicación y vacunas" y el asistente dicen para
  qué enfermedad es cada una.
- **Frecuencia cada N horas** (por ejemplo, cada 5 horas).
- **La próxima dosis se cuenta siempre desde la última aplicación** (fecha y, si es cada N horas,
  hora), nunca desde el día en que se carga el dato. "Última aplicación" arranca vacía, con un
  botón "Ahora".
- **Aviso por correo a la hora de cada dosis** para la medicación cada N horas. No entra en el
  resumen diario.
- "Registrar dosis" pide la hora en las de cada N horas. Estados "Hoy 07:10" y "Atrasada 3 h".
- Editar una medicación sin cambiar la próxima dosis ya no vuelve a mandar su aviso.
- `npm test` funciona con Node 22.

### Base de datos

Se migra sola al arrancar (`db/migraciones.js`). Columnas nuevas, todas aceptan NULL:

- `medicaciones`: `enfermedad_id`, `intervencion_id`, `hora_aplicacion`, `proxima_hora`
- `dosis_aplicadas`: `hora`

No cambia ningún dato existente. La 1.0.0 funciona igual con la base ya migrada: para volver
atrás alcanza con subir la versión anterior, sin tocar la base. Mientras tanto, la 1.0.0 no
reprograma las medicaciones cada N horas: al registrarles una dosis quedan sin próxima fecha
hasta volver a la 1.1.0 y editarlas.

### Para el deploy

- Sin dependencias nuevas.
- Reinicia el proceso: desloguea a todos.
- Los avisos a la hora de cada dosis necesitan `MAIL_HOST` y `MAIL_USER` en el `.env` del
  servidor, igual que los diarios.
