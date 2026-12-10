-- El Reto de 30 días empieza cuando la persona termina su perfil y el CV de su ruta principal (Ruta A),
-- no en una fecha fija. La fecha la pone la base una sola vez y nadie puede cambiarla desde la app.
alter table public.profiles add column if not exists reto_inicio_el timestamptz;

create or replace function public.set_reto_inicio() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.reto_inicio_el is not null then
    new.reto_inicio_el := old.reto_inicio_el;
  elsif coalesce(new.perfil_completado, false) and length(trim(coalesce(new.base_cv_text, ''))) >= 30 then
    new.reto_inicio_el := now();
  else
    new.reto_inicio_el := null;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_reto_inicio on public.profiles;
create trigger profiles_reto_inicio
  before insert or update on public.profiles
  for each row execute function public.set_reto_inicio();

-- Quien ya tiene perfil y CV empieza el día que se aplica esta migración
update public.profiles
   set reto_inicio_el = now()
 where reto_inicio_el is null
   and coalesce(perfil_completado, false)
   and length(trim(coalesce(base_cv_text, ''))) >= 30;
