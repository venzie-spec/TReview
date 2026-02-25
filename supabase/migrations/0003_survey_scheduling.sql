alter table public.survey_requests
  add column if not exists scheduled_for timestamptz,
  add column if not exists last_error text;

-- Backfill for existing rows
update public.survey_requests
set scheduled_for = coalesce(scheduled_for, sent_at, created_at)
where scheduled_for is null;

alter table public.survey_requests
  alter column scheduled_for set not null;

create index if not exists survey_requests_scheduled_idx
  on public.survey_requests(scheduled_for)
  where delivery_status = 'queued';

