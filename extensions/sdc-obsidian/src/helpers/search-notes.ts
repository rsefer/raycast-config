import { ObsidianNote, getObsidianNotes } from "./obsidian";
import { readNoteContent } from "./preview";

export type NoteWithContent = ObsidianNote & { content: string };

export type SearchMatch = { line: number; text: string };

export type SearchHit = {
  note: NoteWithContent;
  titleMatch: boolean;
  /** Total occurrences across the note, which can exceed matches.length. */
  matchCount: number;
  /** The first few matching lines, with 1-based line numbers. */
  matches: SearchMatch[];
};

const MAX_FILE_BYTES = 1_000_000;
const READ_CONCURRENCY = 16;
const MAX_MATCHES_PER_NOTE = 5;
const SNIPPET_BEFORE = 60;
const SNIPPET_AFTER = 100;

/** Scans the vault and reads every note (up to 1MB each) so searches afterwards are instant and in memory. */
export async function loadNotesWithContent(): Promise<NoteWithContent[]> {
  const notes = await getObsidianNotes();
  const loaded: NoteWithContent[] = [];

  for (let i = 0; i < notes.length; i += READ_CONCURRENCY) {
    const batch = await Promise.all(
      notes.slice(i, i + READ_CONCURRENCY).map(async (note) => {
        try {
          const { content } = await readNoteContent(note.path, MAX_FILE_BYTES);
          return { ...note, content };
        } catch {
          return null; // deleted or unreadable since the scan
        }
      }),
    );
    loaded.push(...batch.filter((note): note is NoteWithContent => note !== null));
  }
  return loaded;
}

/** Words, or "quoted phrases" kept together. All of them must appear for a note to match. */
export function parseQuery(query: string): string[] {
  const terms: string[] = [];
  for (const match of query.matchAll(/"([^"]+)"|(\S+)/g)) {
    const term = (match[1] ?? match[2]).trim();
    if (term) {
      terms.push(term.toLowerCase());
    }
  }
  return [...new Set(terms)];
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  for (let index = haystack.indexOf(needle); index !== -1; index = haystack.indexOf(needle, index + needle.length)) {
    count++;
  }
  return count;
}

function snippetAround(line: string, terms: string[]): string {
  const lower = line.toLowerCase();
  const first = Math.min(...terms.map((term) => lower.indexOf(term)).filter((index) => index !== -1));
  const start = Math.max(0, first - SNIPPET_BEFORE);
  const end = Math.min(line.length, first + SNIPPET_AFTER);
  return `${start > 0 ? "…" : ""}${line.slice(start, end).trim()}${end < line.length ? "…" : ""}`;
}

/**
 * Notes containing every term (in the title, path or content, case-insensitively), best first:
 * title hits outrank path hits outrank content-only hits, then more occurrences, then newest.
 */
export function searchNotes(notes: NoteWithContent[], query: string): SearchHit[] {
  const terms = parseQuery(query);
  if (terms.length === 0) {
    return [];
  }

  const hits: (SearchHit & { score: number })[] = [];
  for (const note of notes) {
    const title = note.title.toLowerCase();
    const notePath = note.path.toLowerCase();
    const content = note.content.toLowerCase();

    if (!terms.every((term) => title.includes(term) || notePath.includes(term) || content.includes(term))) {
      continue;
    }

    const titleMatch = terms.some((term) => title.includes(term));
    const pathMatch = terms.some((term) => notePath.includes(term));
    const matchCount = terms.reduce((sum, term) => sum + countOccurrences(content, term), 0);

    const matches: SearchMatch[] = [];
    if (matchCount > 0) {
      const lines = note.content.split(/\r?\n/);
      for (let i = 0; i < lines.length && matches.length < MAX_MATCHES_PER_NOTE; i++) {
        const lineLower = lines[i].toLowerCase();
        if (terms.some((term) => lineLower.includes(term))) {
          matches.push({ line: i + 1, text: snippetAround(lines[i], terms) });
        }
      }
    }

    hits.push({
      note,
      titleMatch,
      matchCount,
      matches,
      score: (titleMatch ? 1000 : 0) + (pathMatch ? 200 : 0) + Math.min(matchCount, 50),
    });
  }

  return hits
    .sort((a, b) => b.score - a.score || b.note.modifiedTime - a.note.modifiedTime)
    .map(({ score: _score, ...hit }) => hit);
}

const MARKDOWN_SPECIAL = /([\\`*_{}[\]<>#|~])/g;

/** Snippet text that's safe to put in markdown, with each search term in bold. */
export function highlightSnippet(text: string, terms: string[]): string {
  if (terms.length === 0) {
    return text.replace(MARKDOWN_SPECIAL, "\\$1");
  }
  const escapedTerms = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(new RegExp(`(${escapedTerms.join("|")})`, "i"));
  // split() with a capture group alternates non-match / match.
  return parts.map((part, i) => (i % 2 === 1 ? `**${part.replace(MARKDOWN_SPECIAL, "\\$1")}**` : part.replace(MARKDOWN_SPECIAL, "\\$1"))).join("");
}
