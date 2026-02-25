create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'tenant_settings_set_updated_at') then
    create trigger tenant_settings_set_updated_at
    before update on public.tenant_settings
    for each row
    execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'email_connections_set_updated_at') then
    create trigger email_connections_set_updated_at
    before update on public.email_connections
    for each row
    execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'twilio_connections_set_updated_at') then
    create trigger twilio_connections_set_updated_at
    before update on public.twilio_connections
    for each row
    execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'contacts_set_updated_at') then
    create trigger contacts_set_updated_at
    before update on public.contacts
    for each row
    execute function public.set_updated_at();
  end if;
end $$;

