// Notion day page (Notion-flavoured or plain markdown) → LMS lesson (#40).
// Pure: text in, { mdx, assets, warnings, meta } out. scripts/notion-to-lesson.mjs does the file I/O.
// Heading rules are documented in docs/notion-import.md.

const OBJECTIVES_RE = /learning (outcomes?|objectives)/i;
const QUIZ_RE = /(knowledge (assessment|check)|\bquiz\b)/i;
const PRACTICAL_RE = /(practical (project|work|task|execution)|\bdeliverable\b|must-?dos?|interactive exercise|hands-on exercise|learner checks|\bchecklist\b|definition of done|\bevidence\b)/i;
const DROP_CALLOUT_RE = /(LMS Lesson|Diagram viewing|COURSE\\?_STATUS|^\*\*Published:)/i;

export function slugify(s) {
  return s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/** Splits markdown into alternating text and fenced-code chunks. Fences may be indented (code inside lists). */
function chunk(md) {
  const out = [];
  let cur = [], code = false, fenceIndent = "";
  for (const line of md.split("\n")) {
    const m = line.match(/^(\s*)```/);
    if (m && !code) {
      if (cur.length) out.push({ code: false, text: cur.join("\n") });
      cur = [line]; code = true; fenceIndent = m[1];
    } else if (m && code && m[1].length <= fenceIndent.length + 3) {
      cur.push(line);
      out.push({ code: true, text: cur.join("\n") });
      cur = []; code = false;
    } else cur.push(line);
  }
  if (cur.length) out.push({ code, text: cur.join("\n") });
  return out;
}

// Notion escapes { } | and similar inside code blocks too. In code they are literal characters.
const unescapeCode = (t) => t.replace(/\\([{}|\[\]<>*_#~`])/g, "$1");

const mapText = (md, fn) => chunk(md).map((c) => (c.code ? unescapeCode(c.text) : fn(c.text))).join("\n");

/** Notion's HTML-ish inline tags → markdown. */
function inlineTags(t) {
  return t
    .replace(/<\/?(b|strong)>/g, "**")
    .replace(/<\/?(i|em)>/g, "*")
    .replace(/<code>([\s\S]*?)<\/code>/g, (_, c) => "`" + c.replace(/`/g, "'") + "`")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/?(u|mark|span|p|font)(\s[^>]*)?>/g, "")
    // [README.md](http://README.md): Notion auto-linked a file name. Make it code.
    .replace(/\[([^\]\s]+\.[a-z]{2,4})\]\(https?:\/\/\1\)/gi, "`$1`");
}

/** Escapes what MDX would read as JSX or expressions, outside code. */
function escapeMdx(t) {
  return t
    .split(/(`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/<(?!\/?Note[ >])/g, "&lt;").replace(/\{/g, "\\{").replace(/\}/g, "\\}")))
    .join("");
}

const yamlStr = (s) => JSON.stringify(s);
const yamlJson = (v) => JSON.stringify(v, null, 2).replace(/\n/g, "\n  ");

/** Notion `<table>` blocks → GitHub pipe tables (outside code fences). */
function tablesToMarkdown(md) {
  return mapText(md, (t) => t.replace(/<table[^>]*>([\s\S]*?)<\/table>/g, (_, body) => {
    const rows = [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) =>
      [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => inlineTags(c[1]).replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim()));
    if (!rows.length) return "";
    const w = Math.max(...rows.map((r) => r.length));
    const line = (r) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? "").join(" | ")} |`;
    return "\n" + [line(rows[0]), line(Array(w).fill("---")), ...rows.slice(1).map(line)].join("\n") + "\n";
  }));
}

/** Day pages in the Full Stack course use `#` for sections and `##` inside them: shift down one level. */
function shiftHeadings(md) {
  return mapText(md, (t) => t.split("\n").map((l) => (/^#{1,5} /.test(l) ? "#" + l : l)).join("\n"));
}

export function convert(input, opts = {}) {
  const warnings = [];
  let md = input.replace(/\r\n/g, "\n");
  const wrapped = md.match(/<content>([\s\S]*)<\/content>/);
  if (wrapped) md = wrapped[1];
  if (opts.layout === "fullstack") {
    // Notion export: `# Day37-Title` first line, <aside>emoji\n\nbody</aside> callouts. Connector fetch has neither.
    md = md.replace(/^# Day\s*\d+[^\n]*\n/, "");
    md = md.replace(/<aside>\s*\n?[^\n\w*]{1,4}\s*\n([\s\S]*?)<\/aside>/g, (_, body) => `<callout>${body}</callout>`);
    // Later pages (Day39+) are plain: bold metadata lines and `##` as the top level.
    md = md.replace(/^\*\*Published:\*\*.*\n/m, "").replace(/^\*\*COURSE\\?_STATUS:[^\n]*\n/m, "");
    if (!/<callout>[\s\S]*?Timebox/.test(md)) md = md.replace(/^\*\*Timebox:\*\*\s*([\d–-]+)\s*minutes?\.?\s*\n\*\*(?:Main|One) concept:\*\*\s*(.+)$/m, (_, m, c) => `<callout>**Timebox:** ${m} minutes. **One concept:** ${c}</callout>`);
    // `#` sections need shifting down one level; pages that already use `##` at the top do not.
    if (chunk(md).some((c) => !c.code && /^# /m.test(c.text))) md = shiftHeadings(md);
  }
  md = tablesToMarkdown(md);

  // ---- Title (from options, or the first H1) ----
  let title = opts.title ?? "";
  const h1 = opts.layout === "fullstack" ? null : md.match(/^# (.+)$/m);
  if (!title && h1) title = h1[1].trim();
  if (h1) md = md.replace(h1[0], "");
  title = title.replace(/^Day\s*\d+\s*[—–:-]\s*/i, "").trim();
  const day = opts.day ?? Number((opts.title ?? h1?.[1] ?? "").match(/Day\s*(\d+)/i)?.[1] ?? 0);

  // ---- Callouts: LMS header carries metadata and is dropped, the rest become <Note> ----
  const meta = {};
  md = md.replace(/<callout[^>]*>([\s\S]*?)<\/callout>/g, (_, body) => {
    const text = inlineTags(body).trim();
    // Full Stack day pages: "Estimated time: 35–45 minutes" or "Timebox: … One/Main concept: …", often with the Published line.
    const tm = text.match(/(?:Estimated time|Timebox):\*{0,2}\s*(\d+(?:\s*[–-]\s*\d+)?)\s*min/i);
    const cc = text.match(/(?:One|Main) concept:\*{0,2}\s*([\s\S]+?)\s*$/i);
    if (tm) { meta.duration = `${tm[1].replace(/\s+/g, "")} min`; if (cc) meta.summary = cc[1].replace(/\s+/g, " ").trim(); return ""; }
    if (DROP_CALLOUT_RE.test(text)) {
      const mins = text.match(/Estimated study:?\*{0,2}\s*(\d+)\s*min/i);
      if (mins) meta.duration = `${mins[1]} min`;
      const t = text.match(/\*\*Title:\*\*\s*(.+)/);
      if (t) meta.summary = t[1].trim();
      const lvl = text.match(/\*\*Level:\*\*\s*([^|\n]+?)\s*(\\?\||\n|$)/);
      if (lvl) meta.level = lvl[1].trim();
      return "";
    }
    return `\n<Note>\n\n${text}\n\n</Note>\n`;
  });

  // ---- Images can't be fetched from Notion's expiring links; keep the caption ----
  md = md.replace(/<image\s+source="([^"]*)"[^>]*>([\s\S]*?)<\/image>/g, (_, src, cap) => {
    const name = decodeURIComponent(src.match(/name=([^&"]+)/)?.[1] ?? "image");
    warnings.push(`Image not imported: ${name}. Add it to public/ and reference it by hand.`);
    return cap.trim() ? `\n*Figure: ${cap.trim()}*\n` : "";
  });

  // ---- Toggles: the quiz answer key is lifted out below; others become <details> ----
  const toggles = [];
  md = md.replace(/<toggle[^>]*>([\s\S]*?)<\/toggle>/g, (_, body) => {
    const [first, ...rest] = body.trim().split("\n");
    toggles.push({ title: first.trim(), body: rest.join("\n").trim() });
    return `\n@@TOGGLE${toggles.length - 1}@@\n`;
  });

  // ---- LMS import hints line (module id, thresholds) is for us, not learners ----
  md = md.replace(/^\s*<b>LMS import hints:<\/b>.*$/gim, "").replace(/^\s*\*\*LMS import hints:\*\*.*$/gim, "");

  // ---- Split into ## sections (outside code fences) ----
  const sections = [];
  let current = { heading: null, lines: [] };
  for (const c of chunk(md)) {
    if (c.code) { current.lines.push(c.text); continue; }
    for (const line of c.text.split("\n")) {
      const h = line.match(/^## (.+)$/);
      if (h) { sections.push(current); current = { heading: h[1].trim(), lines: [] }; }
      else current.lines.push(line);
    }
  }
  sections.push(current);

  let objectives = [];
  let quiz = [];
  const checklist = [];
  const contentParts = [];
  const practicalParts = [];
  const prompts = [];

  const clean = (heading) => heading.replace(/^\d+[.)]\s*/, "");

  for (const s of sections) {
    const body = s.lines.join("\n").trim();
    if (s.heading === null) { if (body) contentParts.push(body); continue; }
    const h = clean(s.heading);

    if (OBJECTIVES_RE.test(h)) {
      const items = [...body.matchAll(/^\s*(?:\d+[.)]|[-*])\s+(.+)$/gm)].map((m) => inlineTags(m[1]).trim());
      objectives = items.length ? items : [inlineTags(body).replace(/\s+/g, " ").trim()].filter(Boolean);
      if (!items.length) continue;
      const rest = body.split("\n").filter((l) => !/^\s*(\d+[.)]|[-*])\s+/.test(l)).join("\n").trim();
      if (rest) contentParts.push(rest);
      continue;
    }

    if (QUIZ_RE.test(h)) {
      const parsed = parseQuiz(body, toggles, warnings);
      if (parsed.questions.length) { quiz = parsed.questions; if (parsed.tail) contentParts.push(parsed.tail); continue; }
      warnings.push(`Section "${h}" looks like a quiz but no questions were parsed; kept as text.`);
    }

    if (PRACTICAL_RE.test(h)) {
      const withoutChecks = body.split("\n").filter((l) => {
        const m = l.match(/^\s*- \[[ xX]\]\s+(.+)$/);
        if (m) { checklist.push(inlineTags(m[1]).trim()); return false; }
        return true;
      }).join("\n").trim();
      if (withoutChecks) practicalParts.push(`## ${h}\n\n${withoutChecks}`);
      continue;
    }

    contentParts.push(`## ${h}\n\n${body}`);
  }

  // ---- Prompts become a downloadable pack ----
  const assets = {};
  const all = contentParts.concat(practicalParts).join("\n\n");
  let lastHeading = "";
  for (const c of chunk(all)) {
    if (!c.code) {
      for (const l of c.text.split("\n")) { const m = l.match(/^#{3,4} (.+)$/); if (m) lastHeading = m[1].trim(); }
    } else if (/^\s*```(txt|text|prompt)\b/.test(c.text) && /^Prompt\b/i.test(lastHeading)) {
      prompts.push({ heading: lastHeading, code: c.text.replace(/^\s*```\w*\n?/, "").replace(/\n?\s*```\s*$/, "") });
      lastHeading = ""; // one prompt per heading: later code blocks under it are examples, not prompts
    }
  }
  const frontAssets = [];
  if (prompts.length >= 2) {
    const file = `day-${day || "x"}-prompts.md`;
    assets[file] = `# ${title}: prompt pack\n\n` + prompts.map((p) => `## ${p.heading}\n\n\`\`\`txt\n${p.code}\n\`\`\`\n`).join("\n");
    frontAssets.push({ title: "Prompt pack", file, kind: "prompt", description: `${prompts.length} prompts from today's lesson` });
  }

  // ---- Convert text: tags, escapes, toggles ----
  const finish = (text) => {
    let t = mapText(text, (x) => escapeMdx(inlineTags(x)));
    t = t.replace(/@@TOGGLE(\d+)@@/g, (_, i) => {
      const tg = toggles[Number(i)];
      const inner = mapText(tg.body, (x) => escapeMdx(inlineTags(x)));
      return `<details>\n<summary>${escapeMdx(inlineTags(tg.title)).replace(/\*\*/g, "")}</summary>\n\n${inner}\n\n</details>`;
    });
    return t.replace(/\n{3,}/g, "\n\n").trim();
  };

  const content = finish(contentParts.join("\n\n"));
  const practical = finish(practicalParts.join("\n\n"));

  const front = [
    "---",
    `title: ${yamlStr(title)}`,
    ...(day ? [`day: ${day}`] : []),
    "type: video",
    ...(opts.order !== undefined ? [`order: ${opts.order}`] : []),
    'videoId: ""',
    ...(meta.duration ? [`duration: ${yamlStr(meta.duration)}`] : []),
    ...(meta.summary ? [`summary: ${yamlStr(meta.summary)}`] : []),
    "status: draft",
    ...(objectives.length ? [`objectives: ${yamlJson(objectives.map((o) => inlineTags(o)))}`] : []),
    ...(quiz.length ? [`quiz: ${yamlJson(quiz)}`] : []),
    ...(checklist.length ? [`checklist: ${yamlJson(checklist)}`] : []),
    ...(frontAssets.length ? [`assets: ${yamlJson(frontAssets)}`] : []),
    "---",
    "",
  ].join("\n");

  const mdx = front + content + "\n" + (practical ? `\n<Section name="practical">\n\n${practical}\n\n</Section>\n` : "");

  if (!quiz.length) warnings.push("No quiz found: the daily quiz step will not appear until questions are added.");
  if (!practical && !checklist.length) warnings.push("No practical work or checklist found.");
  return { mdx, assets, warnings, title, day, slug: slugify(title), counts: { objectives: objectives.length, quiz: quiz.length, checklist: checklist.length, prompts: prompts.length } };
}

/** Strips every bold marker and turns auto-linked file names (`[AGENTS.md](http://AGENTS.md)`) into code. */
function plain(t) {
  return inlineTags(t).replace(/\*\*/g, "").replace(/\[([^\]\s]+\.[a-z]{2,4})\]\(https?:\/\/\1\)/gi, "`$1`").replace(/\s+/g, " ").trim();
}

/**
 * Questions are lines like `**Q1. text**` (Notion may split the bold into pieces) followed by `- A. option`
 * lines. The answer key is text like `Q1 **B** (why); Q2 **A** — why; …`, usually inside a toggle.
 */
function parseQuiz(body, toggles, warnings) {
  const keyIdx = body.search(/@@TOGGLE\d+@@/);
  const qText = keyIdx >= 0 ? body.slice(0, keyIdx) : body;
  const after = keyIdx >= 0 ? body.slice(keyIdx) : "";
  const keyToggle = after.match(/@@TOGGLE(\d+)@@/);
  const keyText = keyToggle ? inlineTags(toggles[Number(keyToggle[1])].body) : inlineTags(body);
  const tail = keyToggle ? after.replace(keyToggle[0], "").trim() : "";

  const answers = {};
  const keyBody = keyText.replace(/^[\s\S]*?(?=Q1\b)/, "");
  for (const part of keyBody.split(/(?:;\s*|\n+)(?=Q\d)/)) {
    const m = part.match(/^Q(\d+)\s*\*\*([A-Z]):?\*\*:?\s*(?:[—–-]\s*|\()?([\s\S]*)$/);
    if (!m) continue;
    let explain = m[3].replace(/\s+/g, " ").trim();
    explain = explain.replace(/\)?\s*$/, "").split(/\.\s+[A-Z]/)[0].replace(/[.)]+$/, "").trim();
    answers[Number(m[1])] = { letter: m[2], explain: explain || undefined };
  }

  const questions = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    const key = answers[cur.n];
    const idx = key ? cur.options.findIndex((o) => o.letter === key.letter) : -1;
    if (idx < 0 || cur.options.length < 2) warnings.push(`Quiz Q${cur.n}: no usable answer or options found; question skipped.`);
    else questions.push({ q: cur.q, options: cur.options.map((o) => o.text), answer: idx, ...(key.explain ? { explain: key.explain } : {}) });
    cur = null;
  };
  for (const line of qText.split("\n")) {
    const q = line.match(/^\s*(?:<b>|\*\*)\s*Q(\d+)[.)]\s*(.*)$/);
    if (q) { flush(); cur = { n: Number(q[1]), q: plain(q[2]), options: [] }; continue; }
    const o = cur && line.match(/^\s*[-*]\s*([A-Z])[.)]\s+(.+)$/);
    if (o) cur.options.push({ letter: o[1], text: plain(o[2]) });
  }
  flush();

  // Second layout: `1. Question? A) one B) two C) three` on a single line, key lines like `1. **B** — why`.
  if (questions.length === 0) {
    const key2 = {};
    for (const m of keyText.matchAll(/^\s*(\d+)\.\s*\*\*([A-Z])\*\*\s*(?:[—–-]\s*)?(.*)$/gm)) {
      key2[Number(m[1])] = { letter: m[2], explain: m[3].replace(/\s+/g, " ").trim().replace(/\.$/, "") || undefined };
    }
    for (const line of qText.split("\n")) {
      const q = line.match(/^\s*(\d+)\.\s+(.*?)\s+A\)\s+(.*)$/);
      if (!q) continue;
      const n = Number(q[1]);
      const options = [...`A) ${q[3]}`.matchAll(/([A-Z])\)\s*(.*?)(?=\s+[A-Z]\)\s|$)/g)].map((o) => ({ letter: o[1], text: plain(o[2]).replace(/\.$/, "") }));
      const key = key2[n];
      const idx = key ? options.findIndex((o) => o.letter === key.letter) : -1;
      if (idx < 0 || options.length < 2) { warnings.push(`Quiz Q${n}: no usable answer or options found; question skipped.`); continue; }
      questions.push({ q: plain(q[2]), options: options.map((o) => o.text), answer: idx, ...(key.explain ? { explain: key.explain } : {}) });
    }
  }

  // Third layout: `Q1. Question? A. one B. two C. three.` on one line (plain, no bold); key from the same `answers`.
  if (questions.length === 0) {
    for (const line of qText.split("\n")) {
      const q = line.match(/^\s*Q(\d+)[.)]\s+(.*?)\s+A\.\s+(.*)$/);
      if (!q) continue;
      const n = Number(q[1]);
      const options = [...`A. ${q[3]}`.matchAll(/([A-Z])\.\s+(.*?)(?=\s+[A-Z]\.\s|$)/g)].map((o) => ({ letter: o[1], text: plain(o[2]).replace(/\.$/, "") }));
      const key = answers[n];
      const idx = key ? options.findIndex((o) => o.letter === key.letter) : -1;
      if (idx < 0 || options.length < 2) { warnings.push(`Quiz Q${n}: no usable answer or options found; question skipped.`); continue; }
      questions.push({ q: plain(q[2]), options: options.map((o) => o.text), answer: idx, ...(key.explain ? { explain: key.explain } : {}) });
    }
  }
  return { questions, tail };
}
