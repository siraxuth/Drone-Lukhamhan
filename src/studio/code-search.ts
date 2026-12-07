// Text search for the Studio code editor: one file or every file.
export type SearchOptions = { caseSensitive: boolean; wholeWord: boolean; regex: boolean };
export type Match = { start: number; end: number; line: number; column: number; before: string; text: string; after: string };

export const MATCH_LIMIT = 5000;
// Thai vowels and tone marks are part of a word, which \b does not know about.
const WORD = '[\\p{L}\\p{M}\\p{N}_]';

export function buildPattern(query: string, options: SearchOptions): { pattern: RegExp | null; error: string } {
  if (!query) return { pattern: null, error: '' };
  const body = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const source = options.wholeWord ? `(?<!${WORD})(?:${body})(?!${WORD})` : body;
  const flags = options.caseSensitive ? 'gm' : 'gim';
  try {
    return { pattern: new RegExp(source, `${flags}u`), error: '' };
  } catch (error) {
    // The unicode flag rejects harmless escapes such as \- that people often type.
    if (!options.wholeWord) {
      try { return { pattern: new RegExp(source, flags), error: '' }; } catch { /* report the first message */ }
    }
    return { pattern: null, error: (error as Error).message.replace(/^Invalid regular expression: /, '') };
  }
}

export function findMatches(text: string, pattern: RegExp, limit = MATCH_LIMIT): Match[] {
  const matches: Match[] = [];
  let line = 0, lineStart = 0, scanned = 0;
  for (const found of text.matchAll(pattern)) {
    const start = found.index;
    const end = start + found[0].length;
    if (end === start) continue; // a pattern such as ^ or x* has nothing to show
    for (let next = text.indexOf('\n', scanned); next >= 0 && next < start; next = text.indexOf('\n', next + 1)) {
      line++;
      lineStart = next + 1;
    }
    scanned = lineStart;
    const lineEnd = text.indexOf('\n', start);
    const rest = text.slice(start, lineEnd < 0 ? text.length : lineEnd);
    matches.push({
      start, end, line, column: start - lineStart,
      before: text.slice(Math.max(lineStart, start - 40), start).replace(/^\s+/, ''),
      text: rest.slice(0, end - start),
      after: rest.slice(end - start, end - start + 80),
    });
    if (matches.length >= limit) break;
  }
  return matches;
}

/** Replaces every match, or only the one starting at `at`. `$1` works in regex mode only. */
export function replaceMatches(text: string, pattern: RegExp, replacement: string, options: SearchOptions, at?: number): string {
  const value = options.regex ? replacement : replacement.replaceAll('$', '$$$$');
  if (at === undefined) return text.replace(pattern, value);
  // replace() ignores lastIndex for non-global patterns in some engines, so splice the match ourselves.
  const single = new RegExp(pattern.source, `${pattern.flags.replace('g', '')}y`);
  single.lastIndex = at;
  const found = single.exec(text);
  if (!found) return text;
  const expanded = !options.regex ? replacement : replacement.replace(/\$(\$|&|\d{1,2})/g, (all, key: string) =>
    key === '$' ? '$' : key === '&' ? found[0] : Number(key) > 0 && Number(key) < found.length ? found[Number(key)] ?? '' : all);
  return text.slice(0, at) + expanded + text.slice(at + found[0].length);
}
