-- Resend delivery webhooks (#29) look up the application by the Resend email id stored on email_sent:* events.
create index application_events_email_id_idx on application_events ((detail->>'id')) where action like 'email_sent:%';
