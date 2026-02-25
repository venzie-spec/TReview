alter table public.email_connections
  add constraint email_connections_tenant_provider_unique unique (tenant_id, provider);

