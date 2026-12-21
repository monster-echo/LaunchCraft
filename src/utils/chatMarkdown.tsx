import React from 'react';

export type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'hr' }
  | { type: 'paragraph'; lines: string[] };

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

export function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // GFM Table: header row + separator row + 0..N body rows
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes('|')) break;
        rows.push(splitTableRow(rowLine));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list
    if (/^(?:[-*•])\s+(.+)$/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(/^(?:[-*•])\s+(.+)$/);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+(.+)$/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(/^\d+[.)]\s+(.+)$/);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        /^(#{1,4})\s+/.test(curTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        /^(?:[-*•])\s+/.test(curTrim) ||
        /^\d+[.)]\s+/.test(curTrim) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    }
  }

  return blocks;
}

function renderInlineSegment(text: string, keyPrefix: string): React.ReactNode[] {
  // Handle <br> / <br/> inside markdown cells or paragraphs first
  const brParts = text.split(/<br\s*\/?>/gi);
  if (brParts.length > 1) {
    const out: React.ReactNode[] = [];
    brParts.forEach((part, idx) => {
      if (idx > 0) out.push(<br key={`${keyPrefix}_br_${idx}`} />);
      out.push(...renderInlineSegment(part, `${keyPrefix}_p${idx}`));
    });
    return out;
  }

  const tokens: React.ReactNode[] = [];
  const pattern =
    /(`[^`\n]+`|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}_${idx++}`;
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      tokens.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (match[2] && match[3]) {
      tokens.push(
        <a key={key} href={match[3]} target="_blank" rel="noopener noreferrer">
          {match[2]}
        </a>
      );
    } else {
      tokens.push(token);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function ChatMarkdown({ text }: { text: string }) {
  const blocks = parseMarkdownBlocks(text);
  if (blocks.length === 0) return null;

  return (
    <div className="chat-markdown">
      {blocks.map((block, bIdx) => {
        const key = `b_${bIdx}`;
        if (block.type === 'hr') {
          return <hr key={key} />;
        }
        if (block.type === 'heading') {
          if (block.level <= 2) {
            return <h4 key={key}>{renderInlineSegment(block.text, key)}</h4>;
          }
          return <h5 key={key}>{renderInlineSegment(block.text, key)}</h5>;
        }
        if (block.type === 'table') {
          return (
            <div className="chat-md-table-wrap" key={key}>
              <table className="chat-md-table">
                <thead>
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th key={`${key}_h_${hIdx}`}>{renderInlineSegment(h, `${key}_h_${hIdx}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={`${key}_r_${rIdx}`}>
                      {block.headers.map((_, cIdx) => (
                        <td key={`${key}_c_${rIdx}_${cIdx}`}>
                          {renderInlineSegment(row[cIdx] || '', `${key}_c_${rIdx}_${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={key}>
              {block.items.map((item, iIdx) => (
                <li key={`${key}_li_${iIdx}`}>{renderInlineSegment(item, `${key}_li_${iIdx}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={key}>
              {block.items.map((item, iIdx) => (
                <li key={`${key}_li_${iIdx}`}>{renderInlineSegment(item, `${key}_li_${iIdx}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={key}>
            {block.lines.map((line, lIdx) => (
              <React.Fragment key={`${key}_l_${lIdx}`}>
                {lIdx > 0 && <br />}
                {renderInlineSegment(line, `${key}_l_${lIdx}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
