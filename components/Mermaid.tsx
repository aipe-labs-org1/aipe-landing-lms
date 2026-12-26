"use client";

import { useEffect, useId, useState } from "react";

/** Renders a Mermaid diagram in the browser. Falls back to the source if it fails to parse. */
export function Mermaid({ chart }: { chart: string }) {
  const id = "mmd-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({ startOnLoad: false, theme: "default", securityLevel: "strict", fontFamily: "inherit" });
        const out = await mermaid.render(id, chart);
        if (!cancelled) { setSvg(out.svg); setFailed(false); }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [chart, id]);

  if (failed) {
    return <pre className="mermaid-fallback"><code>{chart}</code></pre>;
  }
  return (
    <div
      className="mermaid-diagram"
      role="img"
      aria-label="Diagram"
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    >
      {svg ? undefined : <span className="mermaid-loading">Loading diagram…</span>}
    </div>
  );
}
