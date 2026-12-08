-- Member onboarding and Slack (#31)

-- Slack channels the app created or found, by name. One community channel for everyone and one per cohort.
create table slack_channels (
  name        text primary key,                 -- e.g. aipelabs-community, aipelabs-cohort-01
  kind        text not null check (kind in ('community', 'cohort')),
  cohort      text,                             -- set for kind = 'cohort'
  channel_id  text not null,
  created_at  timestamptz not null default now()
);
alter table slack_channels enable row level security;

-- Revoking a paid member (refund) is its own status, so seats and logins stop counting them.
-- Per-member Slack state lives in application_events (slack_added / slack_pending / slack_failed / slack_removed).
alter table applications drop constraint if exists applications_status_check;
alter table applications add constraint applications_status_check
  check (status in ('submitted', 'waitlist', 'accepted', 'rejected', 'expired', 'paid', 'refund_needed', 'refunded'));

alter table enrollments drop constraint if exists enrollments_status_check;
alter table enrollments add constraint enrollments_status_check
  check (status in ('pending', 'paid', 'refunded'));
