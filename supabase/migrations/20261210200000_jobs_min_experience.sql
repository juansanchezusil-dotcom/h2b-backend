-- Experiencia mínima que pide la oferta, en meses (campo jobMinexpmonths del DOL). 0 = no pide; null = no se sabe.
alter table public.jobs add column if not exists min_experience_months integer;
