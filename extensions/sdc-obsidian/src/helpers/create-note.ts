import { promises as fsp } from "fs";
import path from "path";
import { findVaultPath, isInside } from "./obsidian";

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

/**
 * Creates `<folder>/<title>.md` in the vault and returns its vault-relative path. Never overwrites:
 * an existing note throws NoteExistsError.
 */
export async function createNote({ title, folder, content }: { title: string; folder: string; content: string }): Promise<string> {
  const vaultPath = requireVault();
  const safeTitle = sanitizeNoteTitle(title);
  if (!safeTitle) {
    throw new Error("Give the note a title.");
  }

  const directory = path.resolve(vaultPath, folder);
  if (!isInside(vaultPath, directory)) {
    throw new Error("That folder is outside the vault.");
  }
  await fsp.mkdir(directory, { recursive: true });

  const fullPath = path.join(directory, `${safeTitle}.md`);
  const notePath = path.relative(vaultPath, fullPath);
  try {
    // "wx" fails if the file exists, so this can never clobber a note.
    await fsp.writeFile(fullPath, content && !content.endsWith("\n") ? `${content}\n` : content, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new NoteExistsError(notePath);
    }
    throw error;
  }
  return notePath;
}
