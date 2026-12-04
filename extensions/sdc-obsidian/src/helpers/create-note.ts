import { promises as fsp } from "fs";
import path from "path";
import { findVaultPath, isInside, openNoteInObsidian } from "./obsidian";

export class NoteExistsError extends Error {
  notePath: string;

  constructor(notePath: string) {
    super(`A note named "${notePath}" already exists.`);
    this.name = "NoteExistsError";
    this.notePath = notePath;
  }
}

// Obsidian refuses \ / : * ? " < > | in file names and # ^ [ ] break [[links]]. Separators (/ \ :) become
// "-" so "Q4/Q1" stays readable; the rest are dropped so "Why?" doesn't become "Why-".
const SEPARATOR_CHARACTERS = /[\\/:]/g;
const DROPPED_CHARACTERS = /[*?"<>|#^[\]]/g;
const MAX_TITLE_LENGTH = 200;

/** Turns what you typed into a safe note title: separators become "-", other illegal characters are dropped, whitespace is tidied. */
export function sanitizeNoteTitle(title: string): string {
  return title
    .replace(SEPARATOR_CHARACTERS, "-")
    .replace(DROPPED_CHARACTERS, "")
    .replace(/\s+/g, " ")
    .replace(/\.md$/i, "")
    .trim()
    .replace(/^\.+/, "") // a leading dot would make it a hidden file Obsidian ignores
    .replace(/[. ]+$/, "") // trailing dots/spaces break syncing to some systems
    .slice(0, MAX_TITLE_LENGTH)
    .trim();
}

function requireVault(): string {
  const vaultPath = findVaultPath();
  if (!vaultPath) {
    throw new Error("Obsidian vault not found. Set the Vault Folder preference, or open a vault in Obsidian.");
  }
  return vaultPath;
}

/** Every folder in the vault as vault-relative paths, shallowest first; hidden folders and symlinks are skipped. */
export async function getVaultFolders(): Promise<string[]> {
  const vaultPath = requireVault();
  const folders: string[] = [];

  async function walk(dir: string) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") {
          return;
        }
        const full = path.join(dir, entry.name);
        folders.push(path.relative(vaultPath, full));
        await walk(full);
      }),
    );
  }

  await walk(vaultPath);
  return folders.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.localeCompare(b));
}

/** The folder Obsidian itself is set to put new notes in ("" for the vault root). */
export async function getDefaultNewNoteFolder(): Promise<string> {
  try {
    const config = JSON.parse(await fsp.readFile(path.join(requireVault(), ".obsidian", "app.json"), "utf8")) as {
      newFileLocation?: string;
      newFileFolderPath?: string;
    };
    return config.newFileLocation === "folder" ? (config.newFileFolderPath ?? "") : "";
  } catch {
    return "";
  }
}

type NoteTarget = { directory: string; fullPath: string; notePath: string };

function resolveTarget({ title, folder }: { title: string; folder: string }): NoteTarget {
  const vaultPath = requireVault();
  const safeTitle = sanitizeNoteTitle(title);
  if (!safeTitle) {
    throw new Error("Give the note a title.");
  }

  const directory = path.resolve(vaultPath, folder);
  if (!isInside(vaultPath, directory)) {
    throw new Error("That folder is outside the vault.");
  }

  const fullPath = path.join(directory, `${safeTitle}.md`);
  return { directory, fullPath, notePath: path.relative(vaultPath, fullPath) };
}

const withTrailingNewline = (content: string) => (content && !content.endsWith("\n") ? `${content}\n` : content);

/**
 * Creates `<folder>/<title>.md` in the vault and returns its vault-relative path. Never overwrites:
 * an existing note throws NoteExistsError.
 */
export async function createNote({ title, folder, content }: { title: string; folder: string; content: string }): Promise<string> {
  const { directory, fullPath, notePath } = resolveTarget({ title, folder });
  await fsp.mkdir(directory, { recursive: true });
  try {
    // "wx" fails if the file exists, so this can never clobber a note.
    await fsp.writeFile(fullPath, withTrailingNewline(content), { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new NoteExistsError(notePath);
    }
    throw error;
  }
  return notePath;
}

// Obsidian only indexes a new file once it notices it on disk, and opening it before that opens nothing
// (or the wrong note). Give it a moment, and nudge once more in case it was still launching.
const INDEX_DELAY_MS = 1000;
const REOPEN_DELAY_MS = 2500;

/** Creates the note, then opens that specific note in Obsidian. Returns the vault-relative path. */
export async function createNoteAndOpen(note: { title: string; folder: string; content: string }): Promise<string> {
  const notePath = await createNote(note);
  await new Promise((resolve) => setTimeout(resolve, INDEX_DELAY_MS));
  await openNoteInObsidian(notePath);
  // Opening an already-open note just focuses it, so this is harmless when the first open worked.
  await new Promise((resolve) => setTimeout(resolve, REOPEN_DELAY_MS));
  await openNoteInObsidian(notePath);
  return notePath;
}
