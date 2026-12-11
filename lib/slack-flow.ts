import {
  addUserToChannel,
  adminInviteToWorkspace,
  describeSlackError,
  getSlackUserByEmail,
  removeUserFromChannel,
  type SlackOpts,
} from "./slack.ts";

// Slack onboarding and offboarding steps for one member (#31), with no database: storage comes in
// through `deps`, so the whole flow is unit tested with a fake Slack. lib/slack-onboarding.ts wires
// it to Postgres. Never throws: a Slack problem is saved on the member, logged, and returned.

/** pending: not in the workspace yet, has the invite link. invited: API workspace invite sent.
 *  joined: in the workspace and in both channels. failed: see slack_error. */
export type InviteStatus = "pending" | "invited" | "joined" | "failed";
export type ChannelStatus = "added" | "already" | "failed" | "removed";
export type SlackStep = "invite" | "community" | "cohort";

export type SlackMember = {
  id: string;
  email: string;
  slack_user_id: string | null;
  slack_invite_status: InviteStatus | null;
  slack_community_status: ChannelStatus | null;
  slack_cohort_status: ChannelStatus | null;
};

export type SlackPatch = {
  slack_user_id?: string;
  slack_invite_status?: InviteStatus;
  slack_community_status?: ChannelStatus;
  slack_cohort_status?: ChannelStatus;
  slack_error?: string | null;
};

export type FlowDeps = {
  slack?: SlackOpts;
  /** Community and cohort channel ids; creates the channels if they don't exist yet. */
  channels: () => Promise<{ community: string; cohort: string }>;
  /** Saves Slack fields on the member and stamps the attempt time. */
  save: (patch: SlackPatch) => Promise<void>;
  log: (action: string, detail: Record<string, unknown>) => Promise<void>;
  /** Workspace invite link (SLACK_INVITE_URL), sent in the welcome email. */
  inviteLink?: string;
  /** Enterprise Grid only: org-admin token for admin.users.invite. */
  admin?: { token: string; teamId: string };
};

export type FlowResult =
  | { ok: true; status: InviteStatus }
  | { ok: false; status: "failed"; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const done = (s: ChannelStatus | null | undefined) => s === "added" || s === "already";

/** Wraps deps so a database hiccup while recording can't turn into a thrown error. */
function quiet(deps: FlowDeps) {
  return {
    save: (p: SlackPatch) => deps.save(p).catch((e) => console.error("[slack] save failed", e)),
    log: (a: string, d: Record<string, unknown>) => deps.log(a, d).catch((e) => console.error(`[slack] log ${a} failed`, e)),
  };
}

/**
 * Onboards one paid member into Slack. Idempotent: an existing invitation is never re-sent, and adding
 * someone already in a channel counts as success. `steps` limits a retry to one part (admin buttons).
 * 1. Look the email up in the workspace.
 * 2. Not there: API invite on Enterprise Grid, else rely on the invite link (status pending). The
 *    team_join event runs this again once they join.
 * 3. There: add to the community channel and the cohort channel, each on its own, so one failing
 *    doesn't stop the other. Joined only when both are done.
 */
export async function runSlackOnboarding(
  m: SlackMember,
  deps: FlowDeps,
  opts: { steps?: SlackStep[]; knownUserId?: string } = {},
): Promise<FlowResult> {
  const { save, log } = quiet(deps);
  const steps = new Set<SlackStep>(opts.steps ?? ["invite", "community", "cohort"]);
  await log("onboard_slack", { steps: [...steps], previous: m.slack_invite_status });

  const fail = async (error: string, step: string): Promise<FlowResult> => {
    await save({ slack_invite_status: "failed", slack_error: error });
    await log("slack_failed", { step, error });
    return { ok: false, status: "failed", error };
  };

  try {
    if (!EMAIL_RE.test(m.email)) return await fail(`"${m.email}" isn't a valid email address, so Slack can't look it up.`, "lookup");

    const userId = opts.knownUserId ?? m.slack_user_id ?? (await getSlackUserByEmail(m.email, deps.slack));
    if (!userId) {
      // Not in the workspace yet.
      if (deps.admin && m.slack_invite_status !== "invited") {
        const ch = await deps.channels();
        const r = await adminInviteToWorkspace(m.email, [ch.community, ch.cohort], deps.admin, deps.slack);
        if (r !== "unsupported") {
          await save({ slack_invite_status: "invited", slack_error: null });
          await log("slack_invited", { via: "admin.users.invite", result: r });
          return { ok: true, status: "invited" };
        }
        await log("slack_invite_fallback", { reason: "admin.users.invite not available on this workspace or token" });
      }
      if (m.slack_invite_status === "invited") {
        await save({ slack_error: null });
        return { ok: true, status: "invited" }; // invited already; never send a second invitation
      }
      const error = deps.inviteLink
        ? null
        : "Not in the Slack workspace, and SLACK_INVITE_URL isn't set, so the welcome email had no way to join. Set it, then resend the welcome email.";
      await save({ slack_invite_status: "pending", slack_error: error });
      await log("slack_pending", { via: deps.inviteLink ? "invite_link" : "none", email: m.email });
      return { ok: true, status: "pending" };
    }

    await save({ slack_user_id: userId });
    const ch = await deps.channels();
    const status: { community: ChannelStatus | null; cohort: ChannelStatus | null } = {
      community: m.slack_community_status,
      cohort: m.slack_cohort_status === "removed" ? null : m.slack_cohort_status,
    };
    const errors: string[] = [];
    for (const which of ["community", "cohort"] as const) {
      // "invite" (the default retry) also re-checks both channels; a channel step retries just that one.
      if (!steps.has(which) && !(steps.has("invite") && !done(status[which]))) continue;
      try {
        status[which] = await addUserToChannel(userId, ch[which], deps.slack);
        await log("slack_channel_added", { channel: which, channel_id: ch[which], user_id: userId, result: status[which] });
      } catch (err) {
        status[which] = "failed";
        const error = `${which === "community" ? "Community" : "Cohort"} channel: ${describeSlackError(err)}`;
        errors.push(error);
        await log("slack_failed", { step: which, user_id: userId, error });
      }
    }

    const joined = done(status.community) && done(status.cohort);
    await save({
      slack_invite_status: joined ? "joined" : "failed",
      ...(status.community ? { slack_community_status: status.community } : {}),
      ...(status.cohort ? { slack_cohort_status: status.cohort } : {}),
      slack_error: errors.length ? errors.join(" ") : null,
    });
    if (joined) {
      await log("slack_added", { user_id: userId, community: status.community, cohort: status.cohort });
      return { ok: true, status: "joined" };
    }
    return { ok: false, status: "failed", error: errors.join(" ") || "Not in both channels yet." };
  } catch (err) {
    return await fail(describeSlackError(err), "lookup");
  }
}

/**
 * Refund or revoke: removes the member from the cohort channel only. They stay in the workspace and
 * in the community channel (alumni). Safe to repeat: "not in channel" counts as removed.
 */
export async function runSlackOffboarding(m: SlackMember, deps: FlowDeps): Promise<FlowResult | { ok: true; status: "removed" | "not_in_slack" }> {
  const { save, log } = quiet(deps);
  try {
    const userId = m.slack_user_id ?? (EMAIL_RE.test(m.email) ? await getSlackUserByEmail(m.email, deps.slack) : null);
    if (!userId) {
      await log("slack_removed", { cohort: "not_in_workspace" });
      return { ok: true, status: "not_in_slack" };
    }
    const ch = await deps.channels();
    const result = await removeUserFromChannel(userId, ch.cohort, deps.slack);
    await save({ slack_user_id: userId, slack_cohort_status: "removed", slack_error: null });
    await log("slack_removed", { user_id: userId, cohort: result, community: "kept" });
    return { ok: true, status: "removed" };
  } catch (err) {
    const error = `Removing from the cohort channel: ${describeSlackError(err)}`;
    await save({ slack_error: error });
    await log("slack_failed", { step: "remove", error });
    return { ok: false, status: "failed", error };
  }
}
