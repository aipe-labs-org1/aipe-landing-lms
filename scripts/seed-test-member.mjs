// Creates (or repairs) a paid, onboarded test member: full member access, no application or payment step.
// Idempotent. Takes no seat (no application row).
// Local:      node --env-file=.env.local scripts/seed-test-member.mjs
// Production: only when the user asks: node --env-file=.env.production.local scripts/seed-test-member.mjs [email]
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set"); process.exit(1); }
const email = (process.argv[2] ?? "aipedemo1@aipelabs.com").trim().toLowerCase();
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
  });
  console.log(`  ✓ test member ready: ${email}`);
} finally {
  await sql.end();
}
