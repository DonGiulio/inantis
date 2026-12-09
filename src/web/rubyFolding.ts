// Ruby keywords are only useful folding hints outside literals. Mask literal bodies,
// including their continuation lines, before matching conventional block headers.
const paired: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>' };
const percentLiteral = /%(?!=)([qQwWiIrxs]?)([^\s\w])/y;
const heredoc = /<<([-~]?)(?:(['"`])(.+?)\2|([A-Za-z_]\w*))/y;
const simpleInterpolation = /#\{(?:[^{}'"`#\\/%]|'(?:\\.|[^'\\])*'|"(?:\\.|[^"#\\])*")*\}/y;

type Literal = { open: string; close: string; depth: number; interpolate: boolean };

function* codeLines(lines: string[]): Generator<[number, string]> {
  let literal: Literal | undefined;
  let documentation = false;
  const heredocs: { end: string; indented: boolean }[] = [];
  for (let row = 0; row < lines.length; row++) {
    const line = lines[row];
    if (heredocs.length) {
      const { end, indented } = heredocs[0];
      if ((indented ? line.trimStart() : line) === end) heredocs.shift();
      continue;
    }
    if (!literal) {
      if (/^=begin(?:\s|$)/.test(line)) documentation = true;
      if (documentation) {
        if (/^=end(?:\s|$)/.test(line)) documentation = false;
        continue;
      }
      if (line === '__END__') break;
    }

    const continuation = !!literal;
    let code = '';
    let start = 0;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (literal) {
        if (c === '\\') i++;
        else if (literal.interpolate && line.startsWith('#{', i)) {
          simpleInterpolation.lastIndex = i;
          // Complex interpolation needs a recursive Ruby parser. Don't guess
          // where its string ends and accidentally fold the literal's contents.
          if (!simpleInterpolation.test(line)) return;
          i = simpleInterpolation.lastIndex - 1;
        } else if (c === literal.close && --literal.depth === 0) literal = undefined;
        else if (c === literal.open) literal.depth++;
        start = i + 1;
        continue;
      }
      if (c === '#') { code += line.slice(start, i); start = line.length; break; }
      if (c === '<' && line[i + 1] === '<') {
        heredoc.lastIndex = i;
        const match = heredoc.exec(line);
        if (match) {
          heredocs.push({ end: match[3] ?? match[4], indented: !!match[1] });
          i = heredoc.lastIndex - 1;
        }
        continue;
      }
      let delimiter = c;
      let interpolate = c !== "'";
      let last = i;
      if (c === '%') {
        percentLiteral.lastIndex = i;
        const match = percentLiteral.exec(line);
        if (!match) continue;
        delimiter = match[2];
        interpolate = !/^[qwsi]$/.test(match[1]);
        last = percentLiteral.lastIndex - 1;
      } else if (c === '/') {
        // A slash after an operand is normally division. Also allow a regexp
        // passed as a command argument (e.g. `grep /pattern/`).
        let prev = i - 1;
        while (prev >= 0 && /\s/.test(line[prev])) prev--;
        const commandArg = prev < i - 1 && line[i + 1] && !/[\s=]/.test(line[i + 1]);
        if (prev >= 0 && !commandArg && !/[=~!:,;([{&|?]/.test(line[prev]) &&
            !/\b(?:if|unless|when|return|yield)$/.test(line.slice(Math.max(0, prev - 6), prev + 1))) continue;
      } else if (c !== '"' && c !== "'" && c !== '`') continue;
      code += line.slice(start, i) + '0';
      literal = { open: delimiter, close: paired[delimiter] ?? delimiter, depth: 1, interpolate };
      i = last;
      start = i + 1;
    }
    if (!continuation) yield [row, code + line.slice(start)];
  }
}

// Only offer folds for complete, aligned blocks. A new statement at the
// header's indentation discards an unfinished candidate (common in diff hunks).
export function rubyFolds(lines: string[]): Map<number, number> {
  const folds = new Map<number, number>();
  const stack: { row: number; indent: number }[] = [];
  for (const [row, line] of codeLines(lines)) {
    const indent = line.search(/\S/);
    if (indent < 0) continue;
    const code = line.slice(indent).trimEnd();
    while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
    if (stack.length && stack[stack.length - 1].indent === indent) {
      if (/^(?:else|elsif|when|in|rescue|ensure)\b/.test(code)) continue;
      const header = stack.pop()!;
      if (code === 'end') folds.set(header.row, row);
    }
    // Recognize a single statement, not modifiers, inline `...; end` or
    // endless `def name = expression`. More involved signatures are skipped.
    if (code.includes(';')) continue;
    if (/^(?:(?:public|protected|private)\s+)?def\s+(?:self\.)?[a-zA-Z_]\w*[?!=]?(?:\s*\([^()]*\)|\s+[\w*, :&]+)?$/.test(code) ||
        /^(?:class|module|if|unless|case|begin|while|until|for)(?:\s|$)/.test(code) ||
        /\sdo(?:\s*\|[^|]*\|)?$/.test(code)) {
      stack.push({ row, indent });
    }
  }
  return folds;
}
