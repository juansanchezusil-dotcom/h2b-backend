-- Cada miembro solo ve su propia fila de accesos (RLS), pero la veía completa, incluida la nota privada del
-- administrador. La app solo lee estas cuatro columnas; el servidor usa la llave de servicio y no cambia.
-- OJO: si la app empieza a leer otra columna con la sesión del miembro, hay que agregarla aquí.
revoke select on public.accesos from anon, authenticated;
grant select (email, activo, vence_el, created_at) on public.accesos to authenticated;
