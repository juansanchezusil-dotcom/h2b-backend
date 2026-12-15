-- Precio anual que pagó cada miembro (259 o 297). Si tiene valor, el panel lo cuenta como plan anual
-- a ese precio dividido entre 12, sin importar cuántos días de acceso se le dieron. Vacío = el panel lo deduce
-- por la duración del acceso, como hasta ahora.
alter table public.accesos add column if not exists precio_anual numeric(6, 2) check (precio_anual is null or precio_anual > 0);
