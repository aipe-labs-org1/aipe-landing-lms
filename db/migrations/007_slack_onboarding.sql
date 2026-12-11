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

-- Per-member Slack state, so the admin can see and retry each step.
--   slack_invite_status: pending (not in the workspace yet, has the invite link), invited (API workspace
--   invite sent, Enterprise Grid only), joined (in the workspace and both channels), failed (see slack_error).
alter table applications
  add column if not exists slack_user_id text,
  add column if not exists slack_invite_status text check (slack_invite_status in ('pending', 'invited', 'joined', 'failed')),
  add column if not exists slack_community_status text check (slack_community_status in ('added', 'already', 'failed')),
  add column if not exists slack_cohort_status text check (slack_cohort_status in ('added', 'already', 'failed', 'removed')),
  add column if not exists slack_last_attempt_at timestamptz,
  add column if not exists slack_error text;

-- Rollback (the migration runner only goes forward; run by hand if ever needed):
--   alter table applications drop column slack_user_id, drop column slack_invite_status,
--     drop column slack_community_status, drop column slack_cohort_status,
--     drop column slack_last_attempt_at, drop column slack_error;
--   drop table slack_channels;
--   update applications set status = 'refund_needed' where status = 'refunded';
--   update enrollments set status = 'pending' where status = 'refunded';
--   then restore the two status checks without 'refunded'.
