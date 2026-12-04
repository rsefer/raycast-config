import { promises as fsp } from "fs";
import path from "path";
import { findVaultPath, isInside } from "./obsidian";

const MAX_PREVIEW_BYTES = 100_000;
const MAX_PREVIEW_CHARS = 20_000;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|svg|webp|bmp|heic|avif)$/i;

/** Frontmatter, if present, and the rest of the note. */
export function splitFrontmatter(content: string): { frontmatter: string | null; body: string } {
  const match = content.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  return match ? { frontmatter: match[1], body: content.slice(match[0].length) } : { frontmatter: null, body: content };
}

/**
 * Obsidian markdown -> markdown Raycast can show: drops the frontmatter and %%comments%%, turns
 * [[wikilinks]] into plain text and ![[embeds]] (which Raycast can't resolve) into a labeled placeholder,
 * and trims very long notes.
 */
export function renderPreviewMarkdown(content: string, maxChars = MAX_PREVIEW_CHARS): string {
  let text = splitFrontmatter(content.replace(/\r\n/g, "\n")).body;

  text = text
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/!\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g, (_match, target: string) =>
      IMAGE_EXTENSIONS.test(target.trim()) ? `*[image: ${target.trim()}]*` : `*[embedded: ${target.trim()}]*`,
    )
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2") // [[target|alias]] -> alias
    .replace(/\[\[([^\]#]+)#([^\]]+)\]\]/g, "$1 › $2") // [[note#heading]] -> note › heading
    .replace(/\[\[([^\]]+)\]\]/g, "$1");

  text = text.trim();
  if (text.length > maxChars) {
    const cut = text.lastIndexOf("\n", maxChars);
    text = `${text.slice(0, cut > maxChars / 2 ? cut : maxChars).trimEnd()}\n\n*… preview truncated*`;
  }
  return text || "*Empty note*";
}

export function countWords(content: string): number {
  const { body } = splitFrontmatter(content);
  return body.split(/\s+/).filter(Boolean).length;
}

/** Reads the start of a note (at most `maxBytes`, ~100KB by default); paths outside the vault are refused. */
export async function readNoteContent(notePath: string, maxBytes = MAX_PREVIEW_BYTES): Promise<{ content: string; truncated: boolean }> {
  const vaultPath = findVaultPath();
  if (!vaultPath) {
    throw new Error("Obsidian vault not found");
  }
  const fullPath = path.resolve(vaultPath, notePath);
  if (!isInside(vaultPath, fullPath)) {
    throw new Error("That note is outside the vault.");
  }

  const handle = await fsp.open(fullPath, "r");
  try {
    const { size } = await handle.stat();
    const buffer = Buffer.alloc(Math.min(size, maxBytes));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return { content: buffer.toString("utf8", 0, bytesRead), truncated: size > maxBytes };
  } finally {
    await handle.close();
  }
}

export async function readNotePreview(notePath: string): Promise<{ markdown: string; words: number | null }> {
  const { content, truncated } = await readNoteContent(notePath);
  const markdown = renderPreviewMarkdown(content);
  return { markdown: truncated && !markdown.endsWith("*… preview truncated*") ? `${markdown}\n\n*… preview truncated*` : markdown, words: truncated ? null : countWords(content) };
}
