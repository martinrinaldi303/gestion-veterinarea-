-- Esquema completo (idempotente: CREATE TABLE IF NOT EXISTS). Se ejecuta en cada arranque.
-- OJO: esto NO agrega columnas a tablas que ya existen. Toda columna nueva va TAMBIÉN
-- en db/migraciones.js (que hace el ALTER TABLE en bases viejas).

CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  google_id VARCHAR(64) UNIQUE,            -- NULL si un admin la agregó y todavía no entró
  email VARCHAR(255) NOT NULL UNIQUE,
  nombre VARCHAR(255),
  foto_url VARCHAR(512),
  rol VARCHAR(20) NOT NULL DEFAULT 'usuario',   -- usuario / admin (ADMIN_EMAILS siempre es admin)
  estado VARCHAR(20) NOT NULL DEFAULT 'activo', -- activo / suspendido (nada se borra)
  sin_cargo TINYINT(1) NOT NULL DEFAULT 0, -- 1 = refugio al que se le prometió no cobrarle nunca
  ultimo_ingreso DATETIME NULL,
  -- Preferencias de avisos por correo de cada usuario (services/avisos.js)
  aviso_activo TINYINT(1) NOT NULL DEFAULT 1,
  aviso_email VARCHAR(255) NULL,           -- NULL = el correo de la cuenta
  aviso_hora CHAR(5) NULL,                 -- 'HH:MM' en su zona; NULL = NOTIF_HORA
  aviso_dias INT NULL,                     -- días de anticipación; NULL = NOTIF_DIAS_ANTICIPACION
  aviso_ultimo DATE NULL,                  -- último día en que se le mandó el aviso (uno por día)
  recordatorio_alta DATE NULL,             -- cuándo se le recordó cargar su primera mascota (una vez)
  idioma CHAR(2) NULL,                     -- 'es' / 'en' (services/idiomas.js); NULL = nunca eligió
  zona VARCHAR(64) NULL,                   -- zona horaria IANA, 'Europe/Madrid' (lib/zona.js); NULL = TZ_CRON
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mascotas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  tipo_animal VARCHAR(60) NOT NULL,
  peso_kg DECIMAL(6,2) NULL,               -- espejo del último registro activo de `pesos`
  fecha_nacimiento DATE NULL,
  fecha_deceso DATE NULL,                  -- seteada => baja lógica por deceso
  tipo_alimento VARCHAR(160) NULL,
  alergias VARCHAR(500) NULL,              -- texto libre; NULL = nadie las cargó (no es "no tiene")
  foto VARCHAR(255) NULL,                  -- nombre de archivo dentro de uploads/
  notas TEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,    -- baja lógica manual
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mascota_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id) ON DELETE CASCADE,
  INDEX idx_mascota_usuario (usuario_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Historial de peso (alimenta el gráfico de evolución)
CREATE TABLE IF NOT EXISTS pesos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  fecha DATE NOT NULL,
  peso_kg DECIMAL(6,2) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_peso_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  INDEX idx_peso_mascota (mascota_id, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS enfermedades (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  nombre VARCHAR(160) NOT NULL,
  fecha_diagnostico DATE NULL,
  estado VARCHAR(40) DEFAULT 'activa',     -- activa / tratada / cronica
  notas TEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_enf_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  INDEX idx_enf_mascota (mascota_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Medicaciones y vacunas. Cada fila es un "plan": última aplicación + próxima dosis.
CREATE TABLE IF NOT EXISTS medicaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  enfermedad_id INT NULL,                  -- para qué se indicó: una enfermedad de la ficha...
  intervencion_id INT NULL,                -- ...o una intervención (como mucho una de las dos)
  tipo VARCHAR(40) NOT NULL DEFAULT 'antiparasitario', -- antiparasitario / vacuna / tratamiento / otro
  nombre VARCHAR(160) NOT NULL,
  fecha_aplicacion DATE NOT NULL,          -- última vez que se aplicó
  hora_aplicacion CHAR(5) NULL,            -- 'HH:MM' de esa aplicación (sólo con frecuencia en horas)
  proxima_fecha DATE NULL,                 -- próxima dosis (dispara el aviso por mail)
  proxima_hora CHAR(5) NULL,               -- 'HH:MM' de la próxima (sólo con frecuencia en horas)
  dosis VARCHAR(120) NULL,
  frecuencia_valor INT NULL,               -- "cada cuánto": cantidad...
  frecuencia_unidad VARCHAR(10) NULL,      -- ...y unidad: horas / dias / semanas / meses / anios
  notas TEXT NULL,
  stock DECIMAL(9,2) NULL,                 -- cuánto queda; NULL = no se lleva la cuenta
  stock_unidad VARCHAR(20) NULL,           -- comprimidos / ml / pipetas / sobres / unidades
  stock_por_dosis DECIMAL(7,2) NULL,       -- cuánto se gasta en cada dosis (0.5 = medio comprimido)
  stock_aviso_dias INT NULL,               -- con cuántos días avisar que se termina; 0 = no avisar
  notificado TINYINT(1) NOT NULL DEFAULT 0,   -- ya se le avisó al DUEÑO (a cada cuidador: avisos_cuidador)
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_med_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  INDEX idx_med_mascota (mascota_id),
  INDEX idx_med_proxima (proxima_fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cada dosis efectivamente aplicada (carnet de vacunación + gráfico de dosis por mes)
CREATE TABLE IF NOT EXISTS dosis_aplicadas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  medicacion_id INT NOT NULL,
  fecha DATE NOT NULL,
  hora CHAR(5) NULL,                       -- 'HH:MM' (sólo medicaciones cada N horas)
  usuario_id INT NULL,                     -- quién la registró; NULL = anterior a este dato. Sin FK: si se
                                           -- borra la cuenta, la dosis queda en el historial sin nombre
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dosis_medicacion FOREIGN KEY (medicacion_id)
    REFERENCES medicaciones(id) ON DELETE CASCADE,
  INDEX idx_dosis_medicacion (medicacion_id, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS intervenciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  tipo VARCHAR(40) NOT NULL DEFAULT 'cirugia', -- castracion / cirugia / otro
  nombre VARCHAR(160) NOT NULL,
  fecha DATE NULL,                         -- puede no saberse (p. ej. castración vieja)
  notas TEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_int_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  INDEX idx_int_mascota (mascota_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Carnet de vacunación escaneado / fotografiado (imagen o PDF)
CREATE TABLE IF NOT EXISTS carnets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  archivo VARCHAR(255) NOT NULL,           -- nombre de archivo dentro de uploads/
  nombre_original VARCHAR(255) NULL,
  mime VARCHAR(100) NOT NULL,
  tamano INT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_carnet_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  INDEX idx_carnet_mascota (mascota_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Links para compartir la ficha de una mascota (sin cuenta, de sólo lectura). El token es la
-- llave: largo y aleatorio. Dejar de compartir = activo 0 (nada se borra).
CREATE TABLE IF NOT EXISTS compartidos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  token VARCHAR(64) NOT NULL UNIQUE,
  alcance VARCHAR(20) NOT NULL DEFAULT 'carnet', -- carnet / ficha
  activo TINYINT(1) NOT NULL DEFAULT 1,
  vistas INT NOT NULL DEFAULT 0,
  ultima_vista DATETIME NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_comp_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  INDEX idx_comp_mascota (mascota_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sesiones de login (lib/sesiones.js). Antes vivían en memoria: cada deploy deslogueaba a todos.
CREATE TABLE IF NOT EXISTS sesiones (
  sid VARCHAR(128) NOT NULL PRIMARY KEY,
  expira BIGINT NOT NULL,                  -- milisegundos desde 1970
  datos MEDIUMTEXT NOT NULL,
  INDEX idx_sesion_expira (expira)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Familia: otras cuentas (por correo) que cuidan una mascota. Nada se borra: activo = 0.
CREATE TABLE IF NOT EXISTS cuidadores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mascota_id INT NOT NULL,
  email VARCHAR(255) NOT NULL,             -- en minúsculas; vale apenas esa cuenta entra con Google
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cuidador_mascota FOREIGN KEY (mascota_id)
    REFERENCES mascotas(id) ON DELETE CASCADE,
  UNIQUE KEY uq_cuidador (mascota_id, email),
  INDEX idx_cuidador_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Avisos a cuidadores: por qué dosis se le avisó por última vez a cada uno. Es el `notificado` de cada
-- cuidador, pero guarda QUÉ dosis se avisó: al reprogramarse la próxima, vuelve a quedar pendiente sola.
CREATE TABLE IF NOT EXISTS avisos_cuidador (
  medicacion_id INT NOT NULL,
  usuario_id INT NOT NULL,
  proxima VARCHAR(16) NOT NULL,            -- 'YYYY-MM-DD' o 'YYYY-MM-DD HH:MM' (claveDosis, services/avisos.js)
  PRIMARY KEY (medicacion_id, usuario_id),
  CONSTRAINT fk_avc_medicacion FOREIGN KEY (medicacion_id)
    REFERENCES medicaciones(id) ON DELETE CASCADE,
  CONSTRAINT fk_avc_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Entregas y recuentos del stock de una medicación. Lo que se gasta en cada dosis no va acá: está en
-- dosis_aplicadas.
CREATE TABLE IF NOT EXISTS stock_movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  medicacion_id INT NOT NULL,
  usuario_id INT NULL,                     -- quién lo cargó (sin FK, como en dosis_aplicadas)
  tipo VARCHAR(12) NOT NULL,               -- entrega (se suma) / recuento (reemplaza lo que había)
  cantidad DECIMAL(9,2) NOT NULL,
  queda DECIMAL(9,2) NOT NULL,             -- cuánto quedó después
  fecha DATE NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_stock_medicacion FOREIGN KEY (medicacion_id)
    REFERENCES medicaciones(id) ON DELETE CASCADE,
  INDEX idx_stock_medicacion (medicacion_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Avisos de que se termina una medicación: hasta qué nivel se le avisó a cada persona (alcanceStock,
-- services/fechas.js). Si llega una entrega y el nivel baja, la marca baja con él.
CREATE TABLE IF NOT EXISTS avisos_stock (
  medicacion_id INT NOT NULL,
  usuario_id INT NOT NULL,
  nivel TINYINT NOT NULL,                  -- 1 = queda poco, 2 = no alcanza para la próxima dosis
  PRIMARY KEY (medicacion_id, usuario_id),
  CONSTRAINT fk_avs_medicacion FOREIGN KEY (medicacion_id)
    REFERENCES medicaciones(id) ON DELETE CASCADE,
  CONSTRAINT fk_avs_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Notificaciones push: una fila por navegador o celular donde el usuario las activó.
CREATE TABLE IF NOT EXISTS push_suscripciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  endpoint VARCHAR(700) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_push_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id) ON DELETE CASCADE,
  UNIQUE KEY uq_push_endpoint (endpoint(255))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Quién puede ver cada mascota: su dueño (es_dueno = 1) y sus cuidadores activos (0).
-- Toda consulta de "mis mascotas" filtra por acá, no por mascotas.usuario_id.
CREATE OR REPLACE VIEW acceso_mascotas AS
  SELECT m.id AS mascota_id, m.usuario_id, 1 AS es_dueno FROM mascotas m
  UNION
  SELECT c.mascota_id, u.id AS usuario_id, 0 AS es_dueno
  FROM cuidadores c
  JOIN mascotas m ON m.id = c.mascota_id
  JOIN usuarios u ON u.email = c.email AND u.id <> m.usuario_id
  WHERE c.activo = 1;
