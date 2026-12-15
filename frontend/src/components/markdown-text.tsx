import { Fragment, type ReactNode } from "react";

// Renders the small slice of markdown the AI writes in chat answers:
// paragraphs, "-"/"*"/"•" bullets, "1." numbered lists, "#" headings,
// **bold**, *italic* / _italic_ and `code`. It builds React elements, never
// HTML strings, so an answer can't inject markup. Unfinished syntax (common
// while an answer is still streaming in) simply shows as plain text.

type Block =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "heading"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "numbers"; items: string[]; start: number };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const last = () => blocks[blocks.length - 1];
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      blocks.push({ kind: "paragraph", lines: [] }); // a blank line ends the current block
      continue;
    }
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    const current = last();
    if (heading) {
      blocks.push({ kind: "heading", text: heading[1] ?? "" });
    } else if (bullet) {
      if (current?.kind === "bullets") current.items.push(bullet[1] ?? "");
      else blocks.push({ kind: "bullets", items: [bullet[1] ?? ""] });
    } else if (numbered) {
      if (current?.kind === "numbers") current.items.push(numbered[2] ?? "");
      else blocks.push({ kind: "numbers", items: [numbered[2] ?? ""], start: Number(numbered[1]) || 1 });
    } else if ((current?.kind === "bullets" || current?.kind === "numbers") && /^\s{2,}/.test(raw)) {
      // An indented line continues the previous list item.
      const items = current.items;
      items[items.length - 1] = `${items[items.length - 1]} ${line.trim()}`;
    } else if (current?.kind === "paragraph") {
      current.lines.push(line);
    } else {
      blocks.push({ kind: "paragraph", lines: [line] });
    }
  }
  return blocks.filter((block) => block.kind !== "paragraph" || block.lines.length > 0);
}

// **bold**, *italic* or _italic_, and `code`. Asterisks or underscores inside
// words (snake_case, 2*3) are left alone.
const INLINE = /(\*\*[^*\n]+?\*\*|`[^`\n]+`|(?<![\w*])\*(?![\s*])[^*\n]+?(?<!\s)\*(?![\w*])|(?<![\w_])_(?![\s_])[^_\n]+?(?<!\s)_(?![\w_]))/g;

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    if (token.startsWith("**")) nodes.push(<strong key={index} className="font-semibold text-foreground">{token.slice(2, -2)}</strong>);
    else if (token.startsWith("`")) nodes.push(<code key={index} className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[0.9em]">{token.slice(1, -1)}</code>);
    else nodes.push(<em key={index}>{token.slice(1, -1)}</em>);
    cursor = index + token.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="space-y-2.5 leading-relaxed">
      {parseBlocks(text).map((block, index) => {
        switch (block.kind) {
          case "heading":
            return <p key={index} className="font-semibold text-foreground">{renderInline(block.text)}</p>;
          case "bullets":
            return (
              <ul key={index} className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground">
                {block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}
              </ul>
            );
          case "numbers":
            return (
              <ol key={index} start={block.start} className="list-decimal space-y-1.5 pl-5 marker:text-muted-foreground">
                {block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}
              </ol>
            );
          default:
            return (
              <p key={index}>
                {block.lines.map((line, lineIndex) => (
                  <Fragment key={lineIndex}>
                    {lineIndex > 0 && <br />}
                    {renderInline(line)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
