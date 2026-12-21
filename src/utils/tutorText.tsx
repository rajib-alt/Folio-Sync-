import type { ReactNode } from 'react';

function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${i}`}
          className="font-mono text-[12px] px-1 py-0.5 rounded bg-[#EFEDE8] dark:bg-[#2A2824] text-[#1B5E63] dark:text-[#5EB5BC]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyPrefix}-t-${i}`}>{part}</span>;
  });
}

/**
 * Safe plain-JSX formatter for AI tutor responses (headings, bullets, numbered lists, bold, inline code).
 * Never injects raw HTML.
 */
export function FormattedTutorText({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;

  const flushList = (idx: number) => {
    if (!listItems) return;
    if (listItems.ordered) {
      blocks.push(
        <ol key={`ol-${idx}`} className="list-decimal pl-5 space-y-1">
          {listItems.items.map((item, j) => (
            <li key={`oli-${idx}-${j}`} className="leading-relaxed">
              {renderInline(item, `ol-${idx}-${j}`)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${idx}`} className="list-disc pl-5 space-y-1">
          {listItems.items.map((item, j) => (
            <li key={`uli-${idx}-${j}`} className="leading-relaxed">
              {renderInline(item, `ul-${idx}-${j}`)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList(idx);
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="font-semibold text-[13px] text-[#1C1B18] dark:text-[#ECEAE4] pt-1"
        >
          {renderInline(headingMatch[1], `h-${idx}`)}
        </h4>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listItems || listItems.ordered) {
        flushList(idx);
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(bulletMatch[1]);
      return;
    }

    const numMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (numMatch) {
      if (!listItems || !listItems.ordered) {
        flushList(idx);
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(numMatch[1]);
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-2 text-[14px] leading-relaxed">{blocks}</div>;
}
