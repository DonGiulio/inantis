import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';

export interface Anchor {
  fileHash: string;
  lineText: string;
  rangeText?: string[];
  // Both lists run from the selection outwards. An empty list means a file edge.
  before?: string[];
  after?: string[];
  // Strongest contextual evidence also present at another original exact copy.
  sharedContext?: number;
  // Evidence that also bounded a different span (not necessarily exact text).
  sharedBorders?: number;
}

const contextLines = 3;
const maxResize = 2;

function fileLines(contents: Buffer): string[] {
  const lines = contents.toString('utf8').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

// Search whole lines; the prefix table keeps overlapping/repetitive ranges linear.
function* occurrences(lines: string[], target: string[], from = 0, until = lines.length): Generator<number> {
  if (until - from < target.length) return;
  if (target.length === 1) {
    for (let i = from; i < until; i++) if (lines[i] === target[0]) yield i;
    return;
  }
  const prefix = new Uint32Array(target.length);
  for (let i = 1, n = 0; i < target.length; i++) {
    while (n && target[i] !== target[n]) n = prefix[n - 1];
    if (target[i] === target[n]) n++;
    prefix[i] = n;
  }
  for (let i = from, n = 0; i < until; i++) {
    while (n && lines[i] !== target[n]) n = prefix[n - 1];
    if (lines[i] === target[n]) n++;
    if (n === target.length) {
      yield i + 1 - n;
      n = prefix[n - 1];
    }
  }
}

// -1: missing boundary; 0: a file edge or only punctuation/whitespace.
// Such boundaries can constrain a span but cannot identify it by themselves.
function evidence(lines: string[], at: number, step: 1 | -1, context: string[]): number {
  if (!context.length) return at < 0 || at >= lines.length ? 0 : -1;
  let score = -1;
  for (let i = 0; i < context.length && lines[at] === context[i]; i++, at += step) {
    if (score < 0) score = 0;
    if (/[\p{L}\p{N}_]/u.test(context[i])) score = i + 1;
  }
  return score;
}

function support(lines: string[], start: number, end: number, before: string[], after: string[]): number {
  return Math.max(0, evidence(lines, start - 1, -1, before)) + Math.max(0, evidence(lines, end, 1, after));
}

export function captureAnchor(contents: Buffer, line: number, startLine: number): Anchor | null {
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(startLine) || startLine < 1 || startLine > line) return null;
  if (contents.includes(0) || !isUtf8(contents)) return null;
  const lines = fileLines(contents);
  if (line > lines.length) return null;
  const start = startLine - 1;
  const target = lines.slice(start, line);
  const before = lines.slice(Math.max(0, start - contextLines), start).reverse();
  const after = lines.slice(line, line + contextLines);
  const anchor: Anchor = { fileHash: createHash('sha256').update(contents).digest('hex'), lineText: lines[line - 1], before, after };
  if (target.length > 1) anchor.rangeText = target;
  const rival = boundedSpan(lines, target.length, before, after, start);
  if (rival.score > 0) anchor.sharedBorders = rival.score;
  for (const pos of occurrences(lines, target)) {
    if (pos === start) continue;
    const shared = support(lines, pos, pos + target.length, before, after);
    anchor.sharedContext = Math.max(anchor.sharedContext ?? 0, shared);
    if (shared === before.length + after.length) break;
  }
  return anchor;
}

// Half-open, zero-based internally; one-based inclusive coordinates on the wire.
function location(start: number, end: number): { line: number; startLine?: number } {
  return end === start + 1 ? { line: end } : { startLine: start + 1, line: end };
}

class BestSpan {
  score = -1;
  start = -1;
  end = -1;
  tied = false;

  offer(start: number, end: number, score: number): void {
    if (score > this.score) {
      this.score = score;
      this.start = start;
      this.end = end;
      this.tied = false;
    } else if (score === this.score) {
      // Intersection: an intact target here is compatible with every best span.
      this.start = Math.max(this.start, start);
      this.end = Math.min(this.end, end);
      this.tied = true;
    }
  }
}

function boundedSpan(lines: string[], width: number, before: string[], after: string[], originalStart?: number): BestSpan {
  const best = new BestSpan();
  function offer(start: number, end: number, left: number): void {
    // At capture, a different block can later become the first/last block
    // through deletion. Count its textual flank even though it isn't at an edge.
    if (originalStart !== undefined && (!before.length || start === originalStart) && (!after.length || end === originalStart + width)) return;
    const right = originalStart !== undefined && !after.length ? 0 : evidence(lines, end, 1, after);
    if (right >= 0 && left + right > 0) best.offer(start, end, left + right);
  }
  for (let start = 0; start <= lines.length; start++) {
    const left = originalStart !== undefined && !before.length ? 0 : evidence(lines, start - 1, -1, before);
    if (left < 0) continue;
    offer(start, start, left); // Adjacent surviving borders indicate a deletion.
    const first = start + Math.max(1, width - maxResize);
    const last = Math.min(lines.length, start + width + maxResize);
    for (let end = first; end <= last; end++) offer(start, end, left);
  }
  return best;
}

export function locateAnchor(contents: Buffer, anchor: Anchor, line: number, startLine?: number): { line: number; startLine?: number } | null {
  if (contents.includes(0) || !isUtf8(contents)) return null;
  if (createHash('sha256').update(contents).digest('hex') === anchor.fileHash) return startLine === undefined ? { line } : { line, startLine };
  const target = startLine === undefined ? [anchor.lineText] : anchor.rangeText;
  if (!target?.length) return null;
  const lines = fileLines(contents);
  const { before, after } = anchor;
  const shared = anchor.sharedContext ?? -1;
  if (before && after) {
    // Locate the surviving borders before trusting a copy of the old text.
    const bounded = boundedSpan(lines, target.length, before, after);
    if (bounded.score > (anchor.sharedBorders ?? 0)) {
      if (bounded.score <= shared) return null;
      const deleted = !bounded.tied && bounded.start === bounded.end;
      if (deleted && shared >= 0) return null;
      // If the gap closed, only text unique in both files establishes a move.
      // Tied borders also require a unique intact target supported by them.
      const searchFile = deleted || bounded.tied;
      let intact = -1;
      for (const pos of occurrences(lines, target, searchFile ? 0 : bounded.start, searchFile ? lines.length : bounded.end)) {
        if (intact !== -1) return null;
        const end = pos + target.length;
        if (bounded.tied && (pos < bounded.start || end > bounded.end)) {
          const left = evidence(lines, pos - 1, -1, before);
          const right = evidence(lines, end, 1, after);
          if (left < 0 || right < 0 || left + right !== bounded.score) return null;
        }
        intact = pos;
      }
      if (intact !== -1) return location(intact, intact + target.length);
      return searchFile ? null : location(bounded.start, bounded.end);
    }
  }

  // With no bounded edit, require exact text. Legacy anchors have no context,
  // so their candidates all tie unless the text occurs exactly once.
  const exact = new BestSpan();
  for (const start of occurrences(lines, target)) {
    const end = start + target.length;
    exact.offer(start, end, before && after ? support(lines, start, end, before, after) : 0);
    if ((!before || !after) && exact.tied) return null;
  }
  return exact.score > shared && !exact.tied ? location(exact.start, exact.end) : null;
}
