// Creates (or repairs) the two demo/test members: paid enrollment + finished onboarding, so they have full
// member access with no application, payment or email step. Idempotent. No seat is taken (no application row).
// Local:      node --env-file=.env.local scripts/seed-demo-users.mjs
// Production: only when the user asks: node --env-file=.env.production.local scripts/seed-demo-users.mjs
// Logging in needs DEMO_LOGIN_PASSWORD set on the app (see lib/demo.ts), or Google if the email is a Google account.
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set"); process.exit(1); }
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
const COHORT = "cohort-1";
const DEMO = [
  ["Demo User 1", "aipedemouser1@aipelabs.com", "demo-user-1"],
  ["Demo User 2", "aipedemouser2@aipelabs.com", "demo-user-2"],
];

try {
  await sql.begin(async (tx) => {
    await tx.unsafe("set local search_path to cohort, public");
    for (const [name, email, gh] of DEMO) {
      const [u] = await tx`insert into users (name, email) values (${name}, ${email})
                           on conflict (email) do update set name = excluded.name returning id`;
      await tx`insert into enrollments (user_id, cohort, status, payment_id) values (${u.id}, ${COHORT}, 'paid', ${"demo_" + gh})
               on conflict (user_id, cohort) do update set status = 'paid'`;
      await tx`insert into onboarding (user_id, cohort, github_username, background, idea, stage, ai_tool, stack, os, ai_plan)
               values (${u.id}, ${COHORT}, ${gh}, 'some-code', 'Demo account for testing the LMS', 'prototype', 'both', 'vercel-supabase', 'mac', 'both')
               on conflict (user_id) do nothing`;
    }
  });
  console.log(`  ✓ demo members ready: ${DEMO.map((d) => d[1]).join(", ")}`);
} finally {
  await sql.end();
}
