// Creates (or repairs) a paid, onboarded test member: full member access, no application or payment step.
// Idempotent. Takes no seat (no application row) unless --application is passed.
// --application also adds a paid application row, which is what the Slack onboarding and the admin
// "Sync Slack" / "Retry Slack invite" buttons work on (a test row: it does not count toward the cohort's seats, so the demo member is an extra user).
// Local:      node --env-file=.env.local scripts/seed-test-member.mjs [email] [--application]
// Production: only when the user asks: node --env-file=.env.production.local scripts/seed-test-member.mjs [email] [--application]
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set"); process.exit(1); }
const args = process.argv.slice(2);
const withApplication = args.includes("--application");
const email = (args.find((a) => !a.startsWith("--")) ?? "aipedemo1@aipelabs.com").trim().toLowerCase();
const name = "AIPE Demo";
const gh = email.split("@")[0];
const COHORT = "cohort-1";
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });

try {
  await sql.begin(async (tx) => {
    await tx.unsafe("set local search_path to cohort, public");
    const [u] = await tx`insert into users (name, email) values (${name}, ${email})
                         on conflict (email) do update set email = excluded.email returning id`;
    await tx`insert into enrollments (user_id, cohort, status, payment_id) values (${u.id}, ${COHORT}, 'paid', ${"test_" + gh})
             on conflict (user_id, cohort) do update set status = 'paid'`;
    await tx`insert into onboarding (user_id, cohort, github_username, background, idea, stage, ai_tool, stack, os, ai_plan)
             values (${u.id}, ${COHORT}, ${gh}, 'some-code', 'Test account for the LMS', 'prototype', 'both', 'vercel-supabase', 'mac', 'both')
             on conflict (user_id) do nothing`;
    if (withApplication) {
      await tx`insert into applications (cohort, name, email, phone, building, status, paid_at, decided_by)
               values (${COHORT}, ${name}, ${email}, '+910000000000', 'Test account for the LMS and Slack onboarding', 'paid', now(), 'seed-test-member')
               on conflict (cohort, email) do update set status = 'paid', paid_at = coalesce(applications.paid_at, now())`;
    }
  });
  console.log(`  ✓ test member ready: ${email}${withApplication ? " (with a paid application row for Slack)" : ""}`);
} finally {
  await sql.end();
}
