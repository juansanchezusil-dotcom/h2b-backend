-- Costo de IA de sistemas externos a la app (el setter del CRM): total por día y origen.
-- Solo el backend (service role) lee y escribe aquí: RLS activado y sin políticas.

create table if not exists public.ai_cost_external (
  day date not null,
  source text not null,
  calls integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, source)
);

alter table public.ai_cost_external enable row level security;
