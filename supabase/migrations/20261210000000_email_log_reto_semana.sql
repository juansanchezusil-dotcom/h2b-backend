-- Aviso semanal del Reto de 30 días (víspera y semanas 1 a 3): se agrega el tipo 'reto_semana'.
alter table public.email_log drop constraint if exists email_log_kind_check;
alter table public.email_log
  add constraint email_log_kind_check
  check (kind in ('renewal_7', 'renewal_3', 'renewal_after', 'reengage', 'reto_30', 'ofertas', 'primer_ingreso', 'reto_semana'));
