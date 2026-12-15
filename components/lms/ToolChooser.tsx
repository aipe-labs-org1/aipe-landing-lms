import { chooseTool } from "@/app/learn/path/actions";
import { TOOL_LABEL, TOOLS, type Tool } from "@/lib/path-logic";

/** Pick Claude Code or Codex. Both routes lead to the same daily outcomes. Works without JavaScript. */
export function ToolChooser({ current, source }: { current: Tool | null; source: "chosen" | "onboarding" | "none" }) {
  return (
    <section className="card tool-chooser" id="route" aria-labelledby="route-h">
      <h2 id="route-h" style={{ fontSize: 17 }}>{current ? `Your agent: ${TOOL_LABEL[current]}` : "Choose your coding agent"}</h2>
      <p className="muted small" style={{ marginTop: 4 }}>
        {current
          ? source === "onboarding" ? "You picked this when you signed up. You can switch any time; your progress stays." : "You can switch any time; your progress stays."
          : "You said \"both\" or didn't pick one. Choose the one you will build with. You can switch any time."}
        {" "}Both routes reach the same outcome each day.
      </p>
      <div className="tool-options">
        {TOOLS.map((t) => (
          <form key={t} action={chooseTool}>
            <input type="hidden" name="tool" value={t} />
            <button type="submit" className={`btn${current === t ? " done" : " ghost"}`} aria-pressed={current === t}>
              {current === t ? `✓ ${TOOL_LABEL[t]}` : TOOL_LABEL[t]}
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}
