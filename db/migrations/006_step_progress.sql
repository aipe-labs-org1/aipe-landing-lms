-- Daily lesson steps (#33): video, content, quiz, practical work and GitHub update, tracked per member.
-- `data` holds step details: quiz { score, total, answers }, practical { checked: [index] },
-- github { url, note }. A day counts as complete when every step the lesson defines is done.
create table step_progress (
  user_id      uuid not null references users(id) on delete cascade,
  lesson_slug  text not null,                 -- "<course>/<lesson>"
  step         text not null check (step in ('video', 'content', 'quiz', 'practical', 'github')),
  completed_at timestamptz,                   -- null while in progress (e.g. a quiz not yet passed)
  data         jsonb not null default '{}',
  updated_at   timestamptz not null default now(),
  primary key (user_id, lesson_slug, step)
);
create index step_progress_lesson_idx on step_progress (lesson_slug);
alter table step_progress enable row level security;
