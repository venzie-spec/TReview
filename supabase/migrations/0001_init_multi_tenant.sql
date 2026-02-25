-- Multi-tenant core schema for post-purchase reviews SaaS.
-- Tenant isolation is enforced via RLS on tenant-owned tables.

create extension if not exists pgcrypto;

-- ---------- Helpers ----------
create or replace function public.is_tenant_member(tid uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.tenant_memberships tm
    where tm.tenant_id = tid
      and tm.user_id = auth.uid()
  );
$$;

create or replace function public.is_tenant_admin(tid uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.tenant_memberships tm
    where tm.tenant_id = tid
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin')
  );
$$;

-- ---------- Tenants ----------
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.tenant_memberships (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create table if not exists public.tenant_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  business_name text not null,
  google_review_url text not null,
  sms_delay_minutes integer not null default 60 check (sms_delay_minutes between 0 and 10080),

  -- manager notifications (encrypted phone is stored by app; hash is used for suppression/lookup)
  manager_email text,
  manager_phone_ciphertext text,
  manager_phone_e164_hash text,
  notify_manager_via text[] not null default array['email']::text[] check (
    notify_manager_via <@ array['email','sms']::text[]
  ),

  -- SMS templates (tenant-editable)
  initial_sms_template text not null default 'Hi {{customer_name}}, thanks for your purchase at {{business_name}}. How was your experience? {{survey_link}}',
  good_rating_followup_template text not null default 'Thanks {{customer_name}}! Would you leave us a quick review? {{google_review_link}}',
  low_rating_alert_template text not null default 'Low rating {{rating}} received from {{customer_name}}.',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tenant_memberships_user_id_idx on public.tenant_memberships(user_id);

-- ---------- Provider connections ----------
create table if not exists public.email_connections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  provider text not null check (provider in ('gmail','outlook','inbound_parse')),
  status text not null default 'active' check (status in ('active','disabled','error')),
  email_address text,

  -- encrypted tokens/secret material handled by app
  oauth_access_token_ciphertext text,
  oauth_refresh_token_ciphertext text,
  oauth_expires_at timestamptz,

  -- provider-specific metadata (watch resource ids, subscription ids, etc)
  metadata jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists email_connections_tenant_id_idx on public.email_connections(tenant_id);

create table if not exists public.twilio_connections (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  status text not null default 'disabled' check (status in ('active','pending_port','disabled','error')),

  account_sid text,
  auth_token_ciphertext text,
  sending_phone_e164 text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Contacts + surveys ----------
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text,
  phone_ciphertext text,
  phone_e164_hash text not null,
  opt_out boolean not null default false,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, phone_e164_hash)
);

create index if not exists contacts_tenant_id_idx on public.contacts(tenant_id);

create table if not exists public.survey_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  token text not null unique,
  sent_at timestamptz,
  delivered_at timestamptz,
  delivery_status text not null default 'queued' check (delivery_status in ('queued','sent','delivered','failed')),
  twilio_message_sid text,
  created_at timestamptz not null default now()
);

create index if not exists survey_requests_tenant_id_idx on public.survey_requests(tenant_id);
create index if not exists survey_requests_contact_id_idx on public.survey_requests(contact_id);

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  survey_request_id uuid not null references public.survey_requests(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  responded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (survey_request_id)
);

create index if not exists survey_responses_tenant_id_idx on public.survey_responses(tenant_id);

-- redirect link tracking for Google review click-through
create table if not exists public.review_redirect_tokens (
  token text primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  survey_request_id uuid not null references public.survey_requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  clicked_at timestamptz
);

create index if not exists review_redirect_tokens_tenant_id_idx on public.review_redirect_tokens(tenant_id);

-- ---------- Events / alerts (KPIs) ----------
create table if not exists public.events (
  id bigserial primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  type text not null,
  occurred_at timestamptz not null default now(),
  dimensions jsonb not null default '{}'::jsonb
);

create index if not exists events_tenant_time_idx on public.events(tenant_id, occurred_at desc);
create index if not exists events_type_idx on public.events(type);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  type text not null,
  status text not null default 'open' check (status in ('open','acknowledged','closed')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists alerts_tenant_time_idx on public.alerts(tenant_id, created_at desc);

-- ---------- RLS ----------
alter table public.tenants enable row level security;
alter table public.tenant_memberships enable row level security;
alter table public.tenant_settings enable row level security;
alter table public.email_connections enable row level security;
alter table public.twilio_connections enable row level security;
alter table public.contacts enable row level security;
alter table public.survey_requests enable row level security;
alter table public.survey_responses enable row level security;
alter table public.review_redirect_tokens enable row level security;
alter table public.events enable row level security;
alter table public.alerts enable row level security;

-- Tenants
drop policy if exists tenants_select_member on public.tenants;
create policy tenants_select_member on public.tenants
  for select to authenticated
  using (public.is_tenant_member(id));

drop policy if exists tenants_update_admin on public.tenants;
create policy tenants_update_admin on public.tenants
  for update to authenticated
  using (public.is_tenant_admin(id))
  with check (public.is_tenant_admin(id));

-- Memberships
drop policy if exists memberships_select_self_or_admin on public.tenant_memberships;
create policy memberships_select_self_or_admin on public.tenant_memberships
  for select to authenticated
  using (user_id = auth.uid() or public.is_tenant_admin(tenant_id));

drop policy if exists memberships_insert_admin on public.tenant_memberships;
create policy memberships_insert_admin on public.tenant_memberships
  for insert to authenticated
  with check (public.is_tenant_admin(tenant_id));

drop policy if exists memberships_update_admin on public.tenant_memberships;
create policy memberships_update_admin on public.tenant_memberships
  for update to authenticated
  using (public.is_tenant_admin(tenant_id))
  with check (public.is_tenant_admin(tenant_id));

drop policy if exists memberships_delete_admin on public.tenant_memberships;
create policy memberships_delete_admin on public.tenant_memberships
  for delete to authenticated
  using (public.is_tenant_admin(tenant_id));

-- Tenant-owned tables: member can read; admin can write (for settings/connections), member can write contacts/surveys/events via server
-- Settings
drop policy if exists settings_select_member on public.tenant_settings;
create policy settings_select_member on public.tenant_settings
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists settings_upsert_admin on public.tenant_settings;
create policy settings_upsert_admin on public.tenant_settings
  for insert to authenticated
  with check (public.is_tenant_admin(tenant_id));

drop policy if exists settings_update_admin on public.tenant_settings;
create policy settings_update_admin on public.tenant_settings
  for update to authenticated
  using (public.is_tenant_admin(tenant_id))
  with check (public.is_tenant_admin(tenant_id));

-- Connections
drop policy if exists email_conn_member_rw on public.email_connections;
create policy email_conn_member_rw on public.email_connections
  for all to authenticated
  using (public.is_tenant_admin(tenant_id))
  with check (public.is_tenant_admin(tenant_id));

drop policy if exists twilio_conn_member_rw on public.twilio_connections;
create policy twilio_conn_member_rw on public.twilio_connections
  for all to authenticated
  using (public.is_tenant_admin(tenant_id))
  with check (public.is_tenant_admin(tenant_id));

-- Contacts
drop policy if exists contacts_member_select on public.contacts;
create policy contacts_member_select on public.contacts
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists contacts_admin_write on public.contacts;
create policy contacts_admin_write on public.contacts
  for insert to authenticated
  with check (public.is_tenant_admin(tenant_id));

drop policy if exists contacts_admin_update on public.contacts;
create policy contacts_admin_update on public.contacts
  for update to authenticated
  using (public.is_tenant_admin(tenant_id))
  with check (public.is_tenant_admin(tenant_id));

-- Survey tables (dashboard read)
drop policy if exists survey_requests_select_member on public.survey_requests;
create policy survey_requests_select_member on public.survey_requests
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists survey_responses_select_member on public.survey_responses;
create policy survey_responses_select_member on public.survey_responses
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists review_redirect_tokens_select_member on public.review_redirect_tokens;
create policy review_redirect_tokens_select_member on public.review_redirect_tokens
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- Events / alerts read
drop policy if exists events_select_member on public.events;
create policy events_select_member on public.events
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists alerts_select_member on public.alerts;
create policy alerts_select_member on public.alerts
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

