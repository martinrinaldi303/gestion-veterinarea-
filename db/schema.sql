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
  ultimo_ingreso DATETIME NULL,
  -- Preferencias de avisos por correo de cada usuario (services/avisos.js)
  aviso_activo TINYINT(1) NOT NULL DEFAULT 1,
  aviso_email VARCHAR(255) NULL,           -- NULL = el correo de la cuenta
  aviso_hora CHAR(5) NULL,                 -- 'HH:MM' en TZ_CRON; NULL = NOTIF_HORA
  aviso_dias INT NULL,                     -- días de anticipación; NULL = NOTIF_DIAS_ANTICIPACION
  aviso_ultimo DATE NULL,                  -- último día en que se le mandó el aviso (uno por día)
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
  notificado TINYINT(1) NOT NULL DEFAULT 0,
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
