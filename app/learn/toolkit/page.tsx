import { getToolkit } from "@/lib/toolkit";

export const metadata = { title: "Toolkit" };

const KIND_LABEL = { skill: "Skill", prompt: "Prompt", agent: "Agent", template: "Template" } as const;

export default async function ToolkitPage() {
  const items = await getToolkit();
  return (
    <main className="page" id="main" tabIndex={-1}>
      <div className="label">AIPE Labs · Toolkit</div>
      <h1>Skills, prompts and agents</h1>
      <p className="muted" style={{ marginBottom: 24 }}>
        The set we use to build with Claude Code and Codex. Download what you need and drop it into your project.
      </p>
      {items.length === 0 ? (
        <div className="card">The toolkit is being prepared. We&apos;ll announce in Slack when each item lands.</div>
      ) : (
        <div className="course-grid">
          {items.map((i) => (
            <a key={i.file} className="course-card" href={`/learn/toolkit/${encodeURIComponent(i.file)}`} download>
              <span className="small dim" style={{ fontFamily: "var(--mono)" }}>{KIND_LABEL[i.kind].toUpperCase()}</span>
              <h3>{i.title}</h3>
              <p className="outcome">{i.description}</p>
              <span className="small" style={{ marginTop: "auto" }}>Download ↓</span>
            </a>
          ))}
        </div>
      )}
    </main>
  );
}
