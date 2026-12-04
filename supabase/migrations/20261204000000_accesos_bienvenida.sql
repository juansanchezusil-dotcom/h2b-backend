-- Seguimiento del correo de bienvenida para el panel de administración.
-- Las columnas quedan privadas: los miembros solo tienen permiso sobre las de 20261203000000_accesos_columnas.sql.
alter table public.accesos
  add column if not exists bienvenida_id text,
  add column if not exists bienvenida_estado text,
  add column if not exists bienvenida_at timestamptz;
