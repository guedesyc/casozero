-- =====================================================================
-- CasoZero Saúde — esquema do banco (projeto Supabase "Caso Zero",
-- ref rlxaninumfevbectpbub). Rodar no SQL Editor. Idempotente.
--
-- Regras de acesso:
--   * Cada profissional só lê e escreve os próprios dados (RLS por auth.uid()).
--   * O visitante anônimo NÃO acessa tabelas. A página pública usa apenas as
--     funções get_public_profile, get_busy_slots e submit_triage_request,
--     que devolvem só o necessário (sem nomes de pacientes) e validam tudo.
--   * Grants explícitos em todas as tabelas (exigência do Supabase a partir
--     de 30/10/2026 para tabelas novas no schema public).
--   * Caderneta e pacientes não podem ser apagados (guarda do prontuário).
-- =====================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Sobras do CasoZero jurídico (sem clientes, autorizado remover)
-- ---------------------------------------------------------------------
drop table if exists public.case_messages cascade;
drop table if exists public.case_timeline cascade;
drop table if exists public.cases cascade;
drop table if exists public.profiles cascade;
drop table if exists public.law_firms cascade;
drop function if exists public.user_law_firm_id() cascade;

-- ---------------------------------------------------------------------
-- 2. Funções auxiliares
-- ---------------------------------------------------------------------
create or replace function public.is_reserved_slug(p_slug text)
returns boolean language sql immutable set search_path = '' as $$
  select p_slug = any (array[
    'app','api','admin','login','logout','entrar','sair','cadastro','cadastrar','precos','planos',
    'esqueci-senha','redefinir-senha','senha','conta','configuracoes','ajuda','suporte','contato',
    'termos','privacidade','sobre','blog','static','public','assets','casozero','www','_next',
    'agendar','pagina','perfil','equipe','pacientes','agenda','solicitacoes','disponibilidade','meu-link'
  ]);
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------------
-- 3. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.professionals (
  id             uuid primary key references auth.users (id) on delete cascade,
  slug           text not null unique
                 check (slug ~ '^[a-z0-9]{3,40}$' and not public.is_reserved_slug(slug)),
  name           text not null check (char_length(name) between 2 and 120),
  email          text check (email is null or char_length(email) <= 254),
  phone          text check (phone is null or char_length(phone) <= 30),
  profession     text not null check (profession in ('psicologia','psicanalise','fisioterapia','fonoaudiologia','nutricao','terapia_ocupacional','psicopedagogia','terapias_integrativas','educacao_fisica')),
  council_number text check (council_number is null or char_length(council_number) <= 40),
  specialties    text[] not null default '{}' check (cardinality(specialties) <= 30),
  categories     text[] not null default '{}' check (cardinality(categories) <= 40),
  modality       text not null default 'ambos' check (modality in ('online','presencial','ambos')),
  city           text check (city is null or char_length(city) <= 80),
  headline       text check (headline is null or char_length(headline) <= 200),
  bio            text check (bio is null or char_length(bio) <= 5000),
  -- Só imagens do próprio armazenamento do CasoZero.
  photo_url      text check (photo_url is null or photo_url like 'https://rlxaninumfevbectpbub.supabase.co/storage/v1/object/public/perfis/%'),
  cover_url      text check (cover_url is null or cover_url like 'https://rlxaninumfevbectpbub.supabase.co/storage/v1/object/public/perfis/%'),
  services       jsonb not null default '[]' check (jsonb_typeof(services) = 'array' and jsonb_array_length(services) <= 30),
  booking_title  text not null default 'O que você procura?' check (char_length(booking_title) <= 120),
  booking_intro  text not null default '' check (char_length(booking_intro) <= 1000),
  -- windows, triageMinutes, sessionMinutes, minNoticeHours, horizonDays, blocks
  availability   jsonb not null check (jsonb_typeof(availability) = 'object'),
  -- preferências da conta, equipe, aviso de boas-vindas visto
  settings       jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.triage_requests (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals (id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 120),
  age             smallint check (age between 0 and 120),
  phone           text not null check (char_length(regexp_replace(phone, '\D', '', 'g')) between 10 and 13),
  email           text check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  guardian_name   text check (guardian_name is null or char_length(guardian_name) <= 120),
  category        text not null check (char_length(category) between 1 and 80),
  service         text check (service is null or char_length(service) <= 120),
  concern         text not null default '' check (char_length(concern) <= 2000),
  expectation     text not null default '' check (char_length(expectation) <= 2000),
  modality        text check (modality in ('online','presencial')),
  requested_date  date not null,
  requested_time  time not null,
  scheduled_date  date,
  scheduled_time  time,
  status          text not null default 'pending' check (status in ('pending','proposed','awaiting_payment','confirmed','declined','continued','not_continued')),
  decline_reason  text check (decline_reason is null or char_length(decline_reason) <= 1000),
  outcome_note    text check (outcome_note is null or char_length(outcome_note) <= 5000),
  patient_id      uuid,
  consent_at      timestamptz,
  track_token     text unique,
  payment_reported_at timestamptz,
  paid_at         timestamptz,
  proposed_date   date,
  proposed_time   time,
  proposal_note   text,
  created_at      timestamptz not null default now(),
  unique (professional_id, id)
);
create index if not exists triage_requests_owner_idx on public.triage_requests (professional_id, status, requested_date);

create table if not exists public.patients (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals (id) on delete cascade,
  request_id      uuid,
  name            text not null check (char_length(name) between 2 and 120),
  age             smallint check (age between 0 and 120),
  phone           text not null check (char_length(phone) <= 30),
  email           text check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  guardian_name   text check (guardian_name is null or char_length(guardian_name) <= 120),
  category        text not null default '' check (char_length(category) <= 80),
  concern         text not null default '' check (char_length(concern) <= 2000),
  expectation     text not null default '' check (char_length(expectation) <= 2000),
  status          text not null default 'active' check (status in ('active','paused','discharged')),
  session_price   numeric(10,2) check (session_price is null or session_price between 0 and 100000),
  recurrence      jsonb check (recurrence is null or jsonb_typeof(recurrence) = 'object'),
  created_at      timestamptz not null default now(),
  unique (professional_id, id),
  foreign key (professional_id, request_id) references public.triage_requests (professional_id, id)
);
create index if not exists patients_owner_idx on public.patients (professional_id, status);

create table if not exists public.appointments (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals (id) on delete cascade,
  kind            text not null check (kind in ('triage','session')),
  date            date not null,
  time            time not null,
  minutes         smallint not null check (minutes between 10 and 240),
  status          text not null default 'scheduled' check (status in ('scheduled','done','missed','canceled')),
  request_id      uuid,
  patient_id      uuid,
  title           text not null default '' check (char_length(title) <= 120),
  reminded_at     timestamptz,
  starts_at       timestamp generated always as (date + time) stored,
  ends_at         timestamp generated always as (date + time + minutes * interval '1 minute') stored,
  unique (professional_id, id),
  foreign key (professional_id, request_id) references public.triage_requests (professional_id, id),
  foreign key (professional_id, patient_id) references public.patients (professional_id, id),
  -- Garantia final contra dois atendimentos sobrepostos da mesma profissional.
  constraint appointments_no_overlap exclude using gist (
    professional_id with =, tsrange(starts_at, ends_at) with &&
  ) where (status <> 'canceled')
);
create index if not exists appointments_owner_idx on public.appointments (professional_id, date);

create table if not exists public.session_notes (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals (id) on delete cascade,
  patient_id      uuid not null,
  appointment_id  uuid unique,
  number          smallint not null check (number >= 0),
  date            date not null,
  notes           text not null default '' check (char_length(notes) <= 20000),
  evolution       text not null default '' check (char_length(evolution) <= 1000),
  updated_at      timestamptz not null default now(),
  foreign key (professional_id, patient_id) references public.patients (professional_id, id),
  foreign key (professional_id, appointment_id) references public.appointments (professional_id, id)
);
create index if not exists session_notes_owner_idx on public.session_notes (professional_id, patient_id);

drop trigger if exists professionals_touch on public.professionals;
create trigger professionals_touch before update on public.professionals for each row execute function public.touch_updated_at();
drop trigger if exists session_notes_touch on public.session_notes;
create trigger session_notes_touch before update on public.session_notes for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 4. Limite do plano Grátis: 5 pacientes no total (alta não libera vaga)
-- ---------------------------------------------------------------------
create or replace function public.enforce_patient_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare paid boolean;
begin
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = new.professional_id and s.status = 'active'
      and s.plan_id in ('profissional','clinica','caso_um','caso_dois','caso_tres')
  ) into paid;
  if not paid and (select count(*) from public.patients p where p.professional_id = new.professional_id) >= 5 then
    raise exception 'LIMITE_PLANO_GRATIS' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists patients_limit on public.patients;
create trigger patients_limit before insert on public.patients for each row execute function public.enforce_patient_limit();

-- ---------------------------------------------------------------------
-- 5. RLS: cada profissional só enxerga o que é seu
-- ---------------------------------------------------------------------
alter table public.professionals   enable row level security;
alter table public.triage_requests enable row level security;
alter table public.patients        enable row level security;
alter table public.appointments    enable row level security;
alter table public.session_notes   enable row level security;

drop policy if exists professionals_own on public.professionals;
create policy professionals_own on public.professionals for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists requests_own on public.triage_requests;
create policy requests_own on public.triage_requests for all to authenticated
  using (professional_id = (select auth.uid())) with check (professional_id = (select auth.uid()));

drop policy if exists patients_own on public.patients;
create policy patients_own on public.patients for all to authenticated
  using (professional_id = (select auth.uid())) with check (professional_id = (select auth.uid()));

drop policy if exists appointments_own on public.appointments;
create policy appointments_own on public.appointments for all to authenticated
  using (professional_id = (select auth.uid())) with check (professional_id = (select auth.uid()));

drop policy if exists notes_own on public.session_notes;
create policy notes_own on public.session_notes for all to authenticated
  using (professional_id = (select auth.uid())) with check (professional_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 6. Grants explícitos. anon: nenhum acesso direto a tabelas.
--    Pacientes, pedidos e caderneta não têm DELETE (guarda do prontuário).
-- ---------------------------------------------------------------------
revoke all on public.professionals, public.triage_requests, public.patients, public.appointments, public.session_notes from anon, authenticated;
grant select, insert, update          on public.professionals   to authenticated;
grant select, insert, update          on public.triage_requests to authenticated;
grant select, insert, update          on public.patients        to authenticated;
grant select, insert, update, delete  on public.appointments    to authenticated;
grant select, insert, update          on public.session_notes   to authenticated;
grant all on public.professionals, public.triage_requests, public.patients, public.appointments, public.session_notes to service_role;

-- Assinaturas: só o webhook (service_role) escreve; o usuário só lê a própria.
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
drop policy if exists "users can read own subscription" on public.subscriptions;
drop policy if exists subscriptions_read_own on public.subscriptions;
create policy subscriptions_read_own on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 7. Funções da página pública (únicas portas de entrada do anônimo)
-- ---------------------------------------------------------------------

-- Perfil público: só campos de vitrine. Sem e-mail, telefone ou motivos de bloqueio.
create or replace function public.get_public_profile(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', p.slug, 'name', p.name, 'profession', p.profession, 'councilNumber', p.council_number,
    'specialties', p.specialties, 'categories', p.categories, 'modality', p.modality, 'city', p.city,
    'headline', p.headline, 'bio', p.bio, 'photo', p.photo_url, 'cover', p.cover_url,
    'services', p.services, 'bookingTitle', p.booking_title, 'bookingIntro', p.booking_intro,
    'availability', jsonb_build_object(
      'windows', p.availability -> 'windows',
      'triageMinutes', p.availability -> 'triageMinutes',
      'sessionMinutes', p.availability -> 'sessionMinutes',
      'minNoticeHours', p.availability -> 'minNoticeHours',
      'horizonDays', p.availability -> 'horizonDays',
      'blocks', coalesce((select jsonb_agg(jsonb_build_object('id', b ->> 'id', 'date', b ->> 'date', 'allDay', (b ->> 'allDay')::boolean, 'start', b ->> 'start', 'end', b ->> 'end'))
                          from jsonb_array_elements(coalesce(p.availability -> 'blocks', '[]')) b
                          where (b ->> 'date')::date >= (now() at time zone 'America/Sao_Paulo')::date), '[]'::jsonb)
    )
  )
  from public.professionals p where p.slug = lower(p_slug);
$$;

-- Horários ocupados (sem nomes): compromissos e pedidos pendentes.
create or replace function public.get_busy_slots(p_slug text, p_from date, p_to date)
returns table (date date, "time" time, minutes smallint)
language sql stable security definer set search_path = '' as $$
  with pro as (select id, (availability ->> 'triageMinutes')::smallint as triage from public.professionals where slug = lower(p_slug))
  select a.date, a.time, a.minutes from public.appointments a, pro
   where a.professional_id = pro.id and a.status <> 'canceled'
     and a.date between p_from and least(p_to, p_from + 62)
  union all
  select r.requested_date, r.requested_time, pro.triage from public.triage_requests r, pro
   where r.professional_id = pro.id and r.status = 'pending'
     and r.requested_date between p_from and least(p_to, p_from + 62);
$$;

-- Pedido de triagem com todas as validações no servidor.
drop function if exists public.submit_triage_request(text, text, int, text, text, text, text, text, text, date, time, text);
create or replace function public.submit_triage_request(
  p_slug text, p_name text, p_age int, p_phone text, p_guardian_name text, p_category text,
  p_concern text, p_expectation text, p_modality text, p_date date, p_time time, p_service text default null,
  p_email text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pro public.professionals%rowtype;
  win jsonb;
  triage int;
  local_now timestamp := now() at time zone 'America/Sao_Paulo';
  slot_start timestamp := p_date + p_time;
  slot_end timestamp;
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  mail text := nullif(lower(trim(coalesce(p_email, ''))), '');
  new_id uuid;
  new_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into pro from public.professionals where slug = lower(p_slug);
  if not found then raise exception 'PROFISSIONAL_NAO_ENCONTRADO' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext(pro.id::text));

  triage := coalesce((pro.availability ->> 'triageMinutes')::int, 30);
  slot_end := slot_start + triage * interval '1 minute';

  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'NOME_INVALIDO' using errcode = 'P0001'; end if;
  if char_length(digits) not between 10 and 13 then raise exception 'TELEFONE_INVALIDO' using errcode = 'P0001'; end if;
  if p_age is not null and p_age < 18 and char_length(trim(coalesce(p_guardian_name, ''))) < 2 then raise exception 'RESPONSAVEL_OBRIGATORIO' using errcode = 'P0001'; end if;
  if mail is not null and (char_length(mail) > 254 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then raise exception 'EMAIL_INVALIDO' using errcode = 'P0001'; end if;

  if slot_start < local_now + coalesce((pro.availability ->> 'minNoticeHours')::int, 12) * interval '1 hour'
     or p_date > local_now::date + coalesce((pro.availability ->> 'horizonDays')::int, 30) then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;

  select w into win from jsonb_array_elements(pro.availability -> 'windows') w
   where (w ->> 'weekday')::int = extract(dow from p_date)::int and (w ->> 'enabled')::boolean;
  if win is null or p_time < (win ->> 'start')::time or (p_time + triage * interval '1 minute') > (win ->> 'end')::time
     or (p_time + triage * interval '1 minute') <= p_time
     or (extract(epoch from (p_time - (win ->> 'start')::time)) / 60)::int % triage <> 0 then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;

  if exists (select 1 from jsonb_array_elements(coalesce(pro.availability -> 'blocks', '[]')) b
             where (b ->> 'date')::date = p_date
               and ((b ->> 'allDay')::boolean or ((b ->> 'start')::time < (p_time + triage * interval '1 minute') and p_time < (b ->> 'end')::time))) then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.appointments a where a.professional_id = pro.id and a.status <> 'canceled'
               and a.starts_at < slot_end and slot_start < a.ends_at)
     or exists (select 1 from public.triage_requests r where r.professional_id = pro.id and r.status = 'pending'
               and r.requested_date = p_date
               and r.requested_time < (p_time + triage * interval '1 minute') and p_time < (r.requested_time + triage * interval '1 minute')) then
    raise exception 'HORARIO_OCUPADO' using errcode = 'P0001';
  end if;

  if (select count(*) from public.triage_requests r where r.professional_id = pro.id and r.status = 'pending'
        and regexp_replace(r.phone, '\D', '', 'g') = digits) >= 2
     or (select count(*) from public.triage_requests r where r.professional_id = pro.id and r.status = 'pending') >= 100 then
    raise exception 'MUITOS_PEDIDOS' using errcode = 'P0001';
  end if;

  insert into public.triage_requests (professional_id, name, age, phone, email, guardian_name, category, service, concern, expectation, modality, requested_date, requested_time, consent_at, track_token)
  values (pro.id, trim(p_name), p_age, trim(p_phone), mail, nullif(trim(coalesce(p_guardian_name, '')), ''), left(coalesce(nullif(trim(p_category), ''), 'Outro assunto'), 80),
          nullif(left(trim(coalesce(p_service, '')), 120), ''),
          left(coalesce(p_concern, ''), 2000), left(coalesce(p_expectation, ''), 2000),
          case when p_modality in ('online','presencial') then p_modality end, p_date, p_time, now(), new_token)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'trackToken', new_token);
end $$;

-- Dono da solicitação pede o código de acompanhamento (cria se ainda não existir).
create or replace function public.ensure_tracking_token(p_request_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  select r.track_token into t from public.triage_requests r
   where r.id = p_request_id and r.professional_id = (select auth.uid());
  if not found then raise exception 'NAO_ENCONTRADO' using errcode = 'P0001'; end if;
  if t is null then
    t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    update public.triage_requests set track_token = t where id = p_request_id;
  end if;
  return t;
end $$;

-- Paciente abre o link: só o necessário para acompanhar (sem dados de outros pacientes).
create or replace function public.get_request_by_token(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', r.status,
    'name', split_part(r.name, ' ', 1),
    'service', r.service,
    'category', r.category,
    'requestedDate', r.requested_date,
    'requestedTime', to_char(r.requested_time, 'HH24:MI'),
    'scheduledDate', r.scheduled_date,
    'scheduledTime', to_char(r.scheduled_time, 'HH24:MI'),
    'proposedDate', r.proposed_date,
    'proposedTime', to_char(r.proposed_time, 'HH24:MI'),
    'paymentReportedAt', r.payment_reported_at,
    'professional', p.name,
    'slug', p.slug,
    'pixKey', nullif(p.settings -> 'account' ->> 'pixKey', ''),
    'pixHolder', nullif(p.settings -> 'account' ->> 'pixHolder', ''),
    'signalAmount', nullif(p.settings -> 'account' ->> 'signalAmount', ''),
    'contactPhone', nullif(p.phone, '')
  )
  from public.triage_requests r join public.professionals p on p.id = r.professional_id
  where r.track_token = p_token and char_length(p_token) between 40 and 80;
$$;

revoke all on function public.submit_triage_request(text, text, int, text, text, text, text, text, text, date, time, text, text),
  public.ensure_tracking_token(uuid), public.get_request_by_token(text), public.report_payment(text), public.respond_proposal(text, date, time) from public, anon, authenticated;
grant execute on function public.submit_triage_request(text, text, int, text, text, text, text, text, text, date, time, text, text) to anon, authenticated;
grant execute on function public.ensure_tracking_token(uuid) to authenticated;
grant execute on function public.get_request_by_token(text) to anon, authenticated;
grant execute on function public.report_payment(text) to anon, authenticated;
grant execute on function public.respond_proposal(text, date, time) to anon, authenticated;


-- Paciente marca "já paguei" pelo link. Só altera a data do aviso, nada mais.
create or replace function public.report_payment(p_token text)
returns boolean language sql security definer set search_path = '' as $$
  with u as (
    update public.triage_requests set payment_reported_at = coalesce(payment_reported_at, now())
     where track_token = p_token and char_length(p_token) between 40 and 80 and status = 'awaiting_payment'
    returning 1
  )
  select exists (select 1 from u);
$$;

-- Paciente aceita o horário sugerido ou escolhe outro dia no calendário.
create or replace function public.respond_proposal(p_token text, p_date date default null, p_time time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.triage_requests%rowtype;
  pro public.professionals%rowtype;
  win jsonb;
  triage int;
  local_now timestamp := now() at time zone 'America/Sao_Paulo';
  d date; t time; slot_start timestamp; slot_end timestamp;
  new_status text;
begin
  select * into r from public.triage_requests
   where track_token = p_token and char_length(p_token) between 40 and 80 for update;
  if not found or r.status <> 'proposed' then raise exception 'SEM_PROPOSTA' using errcode = 'P0001'; end if;
  select * into pro from public.professionals where id = r.professional_id;
  perform pg_advisory_xact_lock(hashtext(pro.id::text));

  d := coalesce(p_date, r.proposed_date);
  t := coalesce(p_time, r.proposed_time);
  triage := coalesce((pro.availability ->> 'triageMinutes')::int, 30);
  slot_start := d + t;
  slot_end := slot_start + triage * interval '1 minute';

  if slot_start < local_now + coalesce((pro.availability ->> 'minNoticeHours')::int, 12) * interval '1 hour'
     or d > local_now::date + coalesce((pro.availability ->> 'horizonDays')::int, 30) then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;
  select w into win from jsonb_array_elements(pro.availability -> 'windows') w
   where (w ->> 'weekday')::int = extract(dow from d)::int and (w ->> 'enabled')::boolean;
  if win is null or t < (win ->> 'start')::time or (t + triage * interval '1 minute') > (win ->> 'end')::time
     or (extract(epoch from (t - (win ->> 'start')::time)) / 60)::int % triage <> 0 then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(pro.availability -> 'blocks', '[]')) b
             where (b ->> 'date')::date = d
               and ((b ->> 'allDay')::boolean or ((b ->> 'start')::time < (t + triage * interval '1 minute') and t < (b ->> 'end')::time))) then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.appointments a where a.professional_id = pro.id and a.status <> 'canceled'
               and a.starts_at < slot_end and slot_start < a.ends_at)
     or exists (select 1 from public.triage_requests o where o.professional_id = pro.id and o.status = 'pending'
               and o.id <> r.id and o.requested_date = d
               and o.requested_time < (t + triage * interval '1 minute') and t < (o.requested_time + triage * interval '1 minute')) then
    raise exception 'HORARIO_OCUPADO' using errcode = 'P0001';
  end if;

  -- Com chave PIX, a vaga só fica firmada depois do sinal.
  new_status := case when coalesce(pro.settings -> 'account' ->> 'pixKey', '') <> '' then 'awaiting_payment' else 'confirmed' end;
  update public.triage_requests
     set scheduled_date = d, scheduled_time = t, proposed_date = null, proposed_time = null, proposal_note = null, status = new_status
   where id = r.id;
  insert into public.appointments (professional_id, kind, date, time, minutes, status, request_id, title)
  values (pro.id, 'triage', d, t, triage, 'scheduled', r.id, r.name);
  return jsonb_build_object('status', new_status, 'date', d, 'time', to_char(t, 'HH24:MI'));
end $$;

-- Endereço livre para o link (para o cadastro e a troca em "Meu link").
create or replace function public.slug_available(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select lower(p_slug) ~ '^[a-z0-9]{3,40}$' and not public.is_reserved_slug(lower(p_slug))
     and not exists (select 1 from public.professionals p where p.slug = lower(p_slug) and p.id <> (select auth.uid()));
$$;

revoke all on function public.get_public_profile(text), public.get_busy_slots(text, date, date),
  public.submit_triage_request(text, text, int, text, text, text, text, text, text, date, time, text, text),
  public.slug_available(text), public.enforce_patient_limit(), public.is_reserved_slug(text), public.touch_updated_at(),
  public.ensure_tracking_token(uuid), public.get_request_by_token(text), public.report_payment(text), public.respond_proposal(text, date, time) from public, anon, authenticated;
grant execute on function public.get_public_profile(text) to anon, authenticated;
grant execute on function public.get_busy_slots(text, date, date) to anon, authenticated;
grant execute on function public.submit_triage_request(text, text, int, text, text, text, text, text, text, date, time, text, text) to anon, authenticated;
grant execute on function public.slug_available(text) to authenticated;
grant execute on function public.ensure_tracking_token(uuid) to authenticated;
grant execute on function public.get_request_by_token(text) to anon, authenticated;
grant execute on function public.report_payment(text) to anon, authenticated;
grant execute on function public.respond_proposal(text, date, time) to anon, authenticated;
grant execute on function public.is_reserved_slug(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 8. Armazenamento de foto e capa (leitura pública, escrita só na própria pasta)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('perfis', 'perfis', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists perfis_select_own on storage.objects;
drop policy if exists perfis_insert_own on storage.objects;
drop policy if exists perfis_update_own on storage.objects;
drop policy if exists perfis_delete_own on storage.objects;
-- Listar/apagar exige ler a própria pasta; a leitura pública da foto é pelo link público do bucket.
create policy perfis_select_own on storage.objects for select to authenticated
  using (bucket_id = 'perfis' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy perfis_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'perfis' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy perfis_update_own on storage.objects for update to authenticated
  using (bucket_id = 'perfis' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy perfis_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'perfis' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- 9. Registro de acesso à caderneta (LGPD / guarda do prontuário)
--    Só se acrescenta: ninguém edita nem apaga. Criar e editar são
--    registrados por gatilho; abrir e exportar, pela função log_note_access.
-- ---------------------------------------------------------------------
create table if not exists public.note_access_log (
  id              bigint generated always as identity primary key,
  professional_id uuid not null references public.professionals (id) on delete cascade,
  actor_id        uuid not null,
  patient_id      uuid not null,
  note_id         uuid,
  action          text not null check (action in ('view','create','edit','export')),
  at              timestamptz not null default now()
);
create index if not exists note_access_log_owner_idx on public.note_access_log (professional_id, patient_id, at desc);

alter table public.note_access_log enable row level security;
revoke all on public.note_access_log from anon, authenticated;
grant select on public.note_access_log to authenticated;
grant all on public.note_access_log to service_role;
drop policy if exists note_access_log_read_own on public.note_access_log;
create policy note_access_log_read_own on public.note_access_log for select to authenticated
  using (professional_id = (select auth.uid()));

create or replace function public.log_note_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.notes is not distinct from old.notes and new.evolution is not distinct from old.evolution then
    return new;
  end if;
  insert into public.note_access_log (professional_id, actor_id, patient_id, note_id, action)
  values (new.professional_id, coalesce(auth.uid(), new.professional_id), new.patient_id, new.id,
          case when tg_op = 'INSERT' then 'create' else 'edit' end);
  return new;
end $$;
drop trigger if exists session_notes_log on public.session_notes;
create trigger session_notes_log after insert or update on public.session_notes
  for each row execute function public.log_note_change();

-- Abrir a caderneta/evolução ('view') ou baixar o PDF da evolução ('export').
create or replace function public.log_note_access(p_patient_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_action not in ('view','export') then raise exception 'ACAO_INVALIDA' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.patients where id = p_patient_id and professional_id = auth.uid()) then
    raise exception 'PACIENTE_NAO_ENCONTRADO' using errcode = 'P0001';
  end if;
  insert into public.note_access_log (professional_id, actor_id, patient_id, action)
  values (auth.uid(), auth.uid(), p_patient_id, p_action);
end $$;
revoke all on function public.log_note_access(uuid, text), public.log_note_change() from public, anon, authenticated;
grant execute on function public.log_note_access(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Eventos recebidos da Stripe (cada evento é processado uma vez só)
--     Só o webhook (service_role) acessa.
-- ---------------------------------------------------------------------
create table if not exists public.stripe_webhook_events (
  id           text primary key check (id like 'evt_%'),
  type         text not null,
  livemode     boolean not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  error        text
);
alter table public.stripe_webhook_events enable row level security;
revoke all on public.stripe_webhook_events from anon, authenticated;
grant all on public.stripe_webhook_events to service_role;

-- ---------------------------------------------------------------------
-- 11. Painel de admin (/admin): só leitura, só para quem está em
--     platform_admins e entrou com o código do autenticador (aal2).
--     Dos pacientes saem só contagens.
-- ---------------------------------------------------------------------
create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant all on public.platform_admins to service_role;

insert into public.platform_admins (user_id)
select id from auth.users where lower(email) = 'guedesymc@gmail.com'
on conflict (user_id) do nothing;

-- A tela usa para decidir se pede o código; não revela dado nenhum.
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    raise exception 'SEM_ACESSO' using errcode = 'P0001';
  end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'CODIGO_NECESSARIO' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'createdAt') desc) from (
      select jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'name', coalesce(p.name, u.raw_user_meta_data ->> 'name', ''),
        'profession', p.profession,
        'slug', p.slug,
        'createdAt', u.created_at,
        'lastSignInAt', u.last_sign_in_at,
        'emailConfirmed', u.email_confirmed_at is not null,
        'hasProfile', p.id is not null,
        'hasPhoto', p.photo_url is not null,
        'services', coalesce(jsonb_array_length(p.services), 0),
        'openDays', coalesce((select count(*) from jsonb_array_elements(p.availability -> 'windows') w where (w ->> 'enabled')::boolean), 0),
        'requests', (select count(*) from public.triage_requests r where r.professional_id = u.id),
        'lastRequestAt', (select max(r.created_at) from public.triage_requests r where r.professional_id = u.id),
        'patients', (select count(*) from public.patients pa where pa.professional_id = u.id),
        'sessionsDone', (select count(*) from public.appointments a where a.professional_id = u.id and a.kind = 'session' and a.status = 'done'),
        'plan', s.plan_id,
        'planStatus', s.status,
        'complimentary', s.status = 'active' and s.stripe_subscription_id is null,
        'isAdmin', exists (select 1 from public.platform_admins pa2 where pa2.user_id = u.id)
      ) as item
      from auth.users u
      left join public.professionals p on p.id = u.id
      left join lateral (
        select plan_id, status, stripe_subscription_id from public.subscriptions s
         where s.user_id = u.id order by (s.status = 'active') desc, (s.status = 'past_due') desc, s.updated_at desc limit 1
      ) s on true
    ) rows
  ), '[]'::jsonb);
end $$;

revoke all on function public.is_platform_admin(), public.admin_overview() from public, anon, authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.admin_overview() to authenticated;

-- ---------------------------------------------------------------------
-- 12. Aviso por e-mail de pedido novo: marca o pedido avisado para a
--     rota /api/notify/new-request não mandar o mesmo e-mail duas vezes.
-- ---------------------------------------------------------------------
alter table public.triage_requests add column if not exists notified_at timestamptz;

-- ---------------------------------------------------------------------
-- 13. Lembrete por e-mail ao paciente cerca de 1h antes do atendimento.
--     O pg_cron chama /api/notify/reminders a cada 5 minutos; a rota usa
--     claim_due_reminders (só service_role), que marca e devolve os
--     atendimentos da próxima hora uma única vez.
-- ---------------------------------------------------------------------
alter table public.triage_requests add column if not exists email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
alter table public.patients add column if not exists email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
alter table public.appointments add column if not exists reminded_at timestamptz;

create or replace function public.claim_due_reminders()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  with due as (
    select a.id from public.appointments a
      left join public.patients p on p.id = a.patient_id
      left join public.triage_requests r on r.id = a.request_id
     where a.status = 'scheduled' and a.reminded_at is null
       and ((a.date + a.time) at time zone 'America/Sao_Paulo') > now()
       and ((a.date + a.time) at time zone 'America/Sao_Paulo') <= now() + interval '65 minutes'
       and ((a.kind = 'session' and p.status = 'active' and p.email is not null)
         or (a.kind = 'triage' and r.status = 'confirmed' and coalesce(p.email, r.email) is not null))
     for update of a skip locked
  ), marked as (
    update public.appointments a set reminded_at = now() from due where a.id = due.id
    returning a.id, a.professional_id, a.kind, a.date, a.time, a.patient_id, a.request_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'kind', m.kind, 'date', m.date, 'time', to_char(m.time, 'HH24:MI'),
    'email', coalesce(p.email, r.email),
    'name', split_part(coalesce(p.name, r.name), ' ', 1),
    'professional', pro.name, 'profession', pro.profession,
    'phone', nullif(pro.phone, ''), 'trackToken', r.track_token
  )), '[]'::jsonb) into result
  from marked m
  join public.professionals pro on pro.id = m.professional_id
  left join public.patients p on p.id = m.patient_id
  left join public.triage_requests r on r.id = m.request_id;
  return result;
end $$;

-- Se o e-mail falhar, a rota devolve o atendimento para a próxima rodada.
create or replace function public.release_reminder(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.appointments set reminded_at = null where id = p_id;
$$;

revoke all on function public.claim_due_reminders(), public.release_reminder(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(), public.release_reminder(uuid) to service_role;

create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.unschedule('casozero-lembretes') where exists (select 1 from cron.job where jobname = 'casozero-lembretes');
select cron.schedule('casozero-lembretes', '*/5 * * * *', $cron$
  select net.http_post(url := 'https://casozero.com.br/api/notify/reminders', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb);
$cron$);

-- ---------------------------------------------------------------------
-- 14. Financeiro: valor da sessão de cada paciente (sem ele vale o padrão
--     da conta, guardado em professionals.settings.account.sessionPrice).
-- ---------------------------------------------------------------------
alter table public.patients add column if not exists session_price numeric(10,2) check (session_price is null or session_price between 0 and 100000);

-- ---------------------------------------------------------------------
-- 15. Profissão Educador Físico (conselho CREF).
-- ---------------------------------------------------------------------
-- Remove a regra antiga da profissão, qualquer que seja o nome que o banco deu a ela.
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.professionals'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%profession = ANY%' loop
    execute format('alter table public.professionals drop constraint %I', c);
  end loop;
end $$;
alter table public.professionals add constraint professionals_profession_check
  check (profession in ('psicologia','psicanalise','fisioterapia','fonoaudiologia','nutricao','terapia_ocupacional','psicopedagogia','terapias_integrativas','educacao_fisica'));

-- ---------------------------------------------------------------------
-- 16. Formulário de triagem por paciente (arquivo privado, uma pasta por
--     profissional: <uid>/<paciente>/<arquivo>). Só a dona lê, envia e apaga.
--     O link de abertura é temporário (createSignedUrl, 5 minutos).
-- ---------------------------------------------------------------------
alter table public.patients add column if not exists triage_form jsonb
  check (triage_form is null or jsonb_typeof(triage_form) = 'object');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('triagem', 'triagem', false, 10485760,
        array['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

drop policy if exists triagem_select_own on storage.objects;
drop policy if exists triagem_insert_own on storage.objects;
drop policy if exists triagem_update_own on storage.objects;
drop policy if exists triagem_delete_own on storage.objects;
create policy triagem_select_own on storage.objects for select to authenticated
  using (bucket_id = 'triagem' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy triagem_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'triagem' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy triagem_update_own on storage.objects for update to authenticated
  using (bucket_id = 'triagem' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy triagem_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'triagem' and (storage.foldername(name))[1] = (select auth.uid())::text);

select 'TRIAGEM_OK' as info;


-- ---------------------------------------------------------------------
-- 17. Ajustes da revisão de dezembro/2026:
--     a) Horário sugerido a um paciente (status 'proposed') fica ocupado na
--        página pública até ele responder.
--     b) Remarcar uma triagem com sinal já pago não pede o PIX de novo.
--     c) O paciente consegue aceitar o horário sugerido mesmo que esteja
--        dentro da antecedência mínima do link (foi a profissional quem sugeriu).
-- ---------------------------------------------------------------------
create or replace function public.get_busy_slots(p_slug text, p_from date, p_to date)
returns table (date date, "time" time, minutes smallint)
language sql stable security definer set search_path = '' as $$
  with pro as (select id, (availability ->> 'triageMinutes')::smallint as triage from public.professionals where slug = lower(p_slug))
  select a.date, a.time, a.minutes from public.appointments a, pro
   where a.professional_id = pro.id and a.status <> 'canceled'
     and a.date between p_from and least(p_to, p_from + 62)
  union all
  select r.requested_date, r.requested_time, pro.triage from public.triage_requests r, pro
   where r.professional_id = pro.id and r.status = 'pending'
     and r.requested_date between p_from and least(p_to, p_from + 62)
  union all
  select r.proposed_date, r.proposed_time, pro.triage from public.triage_requests r, pro
   where r.professional_id = pro.id and r.status = 'proposed' and r.proposed_date is not null and r.proposed_time is not null
     and r.proposed_date between p_from and least(p_to, p_from + 62);
$$;

create or replace function public.respond_proposal(p_token text, p_date date default null, p_time time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.triage_requests%rowtype;
  pro public.professionals%rowtype;
  win jsonb;
  triage int;
  local_now timestamp := now() at time zone 'America/Sao_Paulo';
  d date; t time; slot_start timestamp; slot_end timestamp;
  new_status text;
begin
  select * into r from public.triage_requests
   where track_token = p_token and char_length(p_token) between 40 and 80 for update;
  if not found or r.status <> 'proposed' then raise exception 'SEM_PROPOSTA' using errcode = 'P0001'; end if;
  select * into pro from public.professionals where id = r.professional_id;
  perform pg_advisory_xact_lock(hashtext(pro.id::text));

  d := coalesce(p_date, r.proposed_date);
  t := coalesce(p_time, r.proposed_time);
  triage := coalesce((pro.availability ->> 'triageMinutes')::int, 30);
  slot_start := d + t;
  slot_end := slot_start + triage * interval '1 minute';

  -- Aceitar o horário que a profissional sugeriu: basta ainda estar no futuro.
  -- Escolher outro dia pelo link segue as regras do link (antecedência e horizonte).
  if slot_start <= local_now
     or (p_date is not null and (slot_start < local_now + coalesce((pro.availability ->> 'minNoticeHours')::int, 12) * interval '1 hour'
         or d > local_now::date + coalesce((pro.availability ->> 'horizonDays')::int, 30))) then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;
  select w into win from jsonb_array_elements(pro.availability -> 'windows') w
   where (w ->> 'weekday')::int = extract(dow from d)::int and (w ->> 'enabled')::boolean;
  if win is null or t < (win ->> 'start')::time or (t + triage * interval '1 minute') > (win ->> 'end')::time
     or (extract(epoch from (t - (win ->> 'start')::time)) / 60)::int % triage <> 0 then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(pro.availability -> 'blocks', '[]')) b
             where (b ->> 'date')::date = d
               and ((b ->> 'allDay')::boolean or ((b ->> 'start')::time < (t + triage * interval '1 minute') and t < (b ->> 'end')::time))) then
    raise exception 'HORARIO_INDISPONIVEL' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.appointments a where a.professional_id = pro.id and a.status <> 'canceled'
               and a.starts_at < slot_end and slot_start < a.ends_at)
     or exists (select 1 from public.triage_requests o where o.professional_id = pro.id and o.status = 'pending'
               and o.id <> r.id and o.requested_date = d
               and o.requested_time < (t + triage * interval '1 minute') and t < (o.requested_time + triage * interval '1 minute'))
     or exists (select 1 from public.triage_requests o where o.professional_id = pro.id and o.status = 'proposed'
               and o.id <> r.id and o.proposed_date = d
               and o.proposed_time < (t + triage * interval '1 minute') and t < (o.proposed_time + triage * interval '1 minute')) then
    raise exception 'HORARIO_OCUPADO' using errcode = 'P0001';
  end if;

  -- Com chave PIX, a vaga só fica firmada depois do sinal (sinal já pago não é cobrado de novo).
  new_status := case when r.paid_at is null and coalesce(pro.settings -> 'account' ->> 'pixKey', '') <> '' then 'awaiting_payment' else 'confirmed' end;
  update public.triage_requests
     set scheduled_date = d, scheduled_time = t, proposed_date = null, proposed_time = null, proposal_note = null, status = new_status
   where id = r.id;
  insert into public.appointments (professional_id, kind, date, time, minutes, status, request_id, title)
  values (pro.id, 'triage', d, t, triage, 'scheduled', r.id, r.name);
  return jsonb_build_object('status', new_status, 'date', d, 'time', to_char(t, 'HH24:MI'));
end $$;

revoke all on function public.get_busy_slots(text, date, date), public.respond_proposal(text, date, time) from public, anon, authenticated;
grant execute on function public.get_busy_slots(text, date, date) to anon, authenticated;
grant execute on function public.respond_proposal(text, date, time) to anon, authenticated;

select 'REVISAO_OK' as info;

-- ---------------------------------------------------------------------
-- 18. Prospecção (/admin/prospeccao): perfis públicos do Instagram
--     achados pela busca, com o status do contato. Só o admin, com o
--     código do autenticador (aal2), lê e escreve.
-- ---------------------------------------------------------------------
create table if not exists public.prospects (
  username          text primary key check (username ~ '^[a-z0-9._]{2,30}$'),
  name              text not null default '',
  profile_url       text not null,
  bio               text not null default '',
  city              text not null default '',
  region            text not null default '',
  professions       text[] not null default '{}',
  searched_as       text not null default '',
  signal            text not null default '',
  whatsapp_link     text not null default '',
  phone             text not null default '',
  source            text not null default 'perfil',
  status            text not null default 'pendente' check (status in ('pendente', 'enviado', 'respondeu', 'descartado')),
  sent_at           timestamptz,
  found_at          timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists prospects_status_idx on public.prospects (status, region);
alter table public.prospects enable row level security;
revoke all on public.prospects from anon, authenticated;
grant select, insert, update, delete on public.prospects to authenticated;
grant all on public.prospects to service_role;

drop policy if exists prospects_admin on public.prospects;
create policy prospects_admin on public.prospects for all to authenticated
  using (public.is_platform_admin() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
  with check (public.is_platform_admin() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2');

-- ---------------------------------------------------------------------
-- 19. Lembrete no WhatsApp, sessão remarcada e pagamento por atendimento.
--     RODAR ANTES de publicar o código que usa estas colunas (o código
--     antigo continua funcionando com elas).
-- ---------------------------------------------------------------------
alter table public.appointments add column if not exists whatsapp_at timestamptz;
alter table public.appointments add column if not exists moved_to date;
alter table public.appointments add column if not exists paid_amount numeric(10,2) check (paid_amount is null or paid_amount between 0 and 100000);
-- Até aqui o Financeiro contava todo atendimento realizado como recebido: os
-- antigos entram como pagos, uma única vez, para ninguém aparecer devendo.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'appointments' and column_name = 'paid_at') then
    alter table public.appointments add column paid_at timestamptz;
    update public.appointments set paid_at = starts_at at time zone 'America/Sao_Paulo' where status = 'done';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 20. Tarefas automáticas (lembretes e cópia de segurança): quando rodaram
--     pela última vez. /api/health usa para avisar se algo parou. Só o servidor acessa.
-- ---------------------------------------------------------------------
create table if not exists public.system_jobs (
  name          text primary key check (name in ('lembretes', 'backup')),
  last_started  timestamptz,
  last_ok       timestamptz,
  last_error    text,
  last_error_at timestamptz
);
alter table public.system_jobs enable row level security;
revoke all on public.system_jobs from anon, authenticated;
grant all on public.system_jobs to service_role;
insert into public.system_jobs (name) values ('lembretes'), ('backup') on conflict (name) do nothing;

-- Libera uma cópia por dia; depois de uma falha, nova tentativa na hora seguinte.
create or replace function public.claim_backup()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.system_jobs set last_started = now()
   where name = 'backup'
     and (last_ok is null or last_ok < now() - interval '23 hours')
     and (last_started is null or last_started < now() - interval '50 minutes');
  return found;
end $$;
revoke all on function public.claim_backup() from public, anon, authenticated;
grant execute on function public.claim_backup() to service_role;

select cron.unschedule('casozero-backup') where exists (select 1 from cron.job where jobname = 'casozero-backup');
select cron.schedule('casozero-backup', '10 * * * *', $cron$
  select net.http_post(url := 'https://casozero.com.br/api/backup', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 60000);
$cron$);

select 'MELHORIAS_OK' as info;
