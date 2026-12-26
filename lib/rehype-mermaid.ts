// Turns ```mermaid fences into <mermaid chart="..."> so they render as diagrams
// instead of highlighted code. Must run before rehype-pretty-code.
type Node = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: Node[]; value?: string };

function text(n: Node): string {
  return n.type === "text" ? (n.value ?? "") : (n.children ?? []).map(text).join("");
}

function walk(node: Node) {
  const kids = node.children;
  if (!kids) return;
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    const code = k.type === "element" && k.tagName === "pre" ? k.children?.find((c) => c.tagName === "code") : undefined;
    const cls = code?.properties?.className;
    if (code && Array.isArray(cls) && cls.includes("language-mermaid")) {
      kids[i] = { type: "element", tagName: "mermaid", properties: { chart: text(code).replace(/\n$/, "") }, children: [] };
    } else {
      walk(k);
    }
  }
}

export default function rehypeMermaid() {
  return (tree: Node) => walk(tree);
}
