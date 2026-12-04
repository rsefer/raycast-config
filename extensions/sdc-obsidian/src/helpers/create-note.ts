import { promises as fsp } from "fs";
import path from "path";
import { open } from "@raycast/api";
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

// Beyond this the URI gets unwieldy, so big notes are written directly instead.
const MAX_URI_LENGTH = 50_000;
const OBSIDIAN_CREATE_TIMEOUT_MS = 20_000; // covers launching Obsidian and loading the vault
const POLL_INTERVAL_MS = 150;

async function exists(filePath: string): Promise<boolean> {
  try {
    await fsp.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates the note and opens it in Obsidian. Rather than writing the file and then asking Obsidian to open
 * it (which can race Obsidian noticing the new file), hand Obsidian an obsidian://new request so Obsidian
 * itself creates and opens that exact note. We still check for a collision first and create the folders,
 * and wait for the file to appear so a failure is reported instead of lost. Very large notes fall back to
 * writing the file and then opening it.
 */
export async function createNoteAndOpen({ title, folder, content }: { title: string; folder: string; content: string }): Promise<string> {
  const { directory, fullPath, notePath } = resolveTarget({ title, folder });
  if (await exists(fullPath)) {
    throw new NoteExistsError(notePath);
  }
  await fsp.mkdir(directory, { recursive: true });

  // `path` is a global absolute path (it picks the vault for us); the .md extension is left off, as in Obsidian's examples.
  const params = [`path=${encodeURIComponent(fullPath.replace(/\.md$/, ""))}`];
  if (content) {
    params.push(`content=${encodeURIComponent(withTrailingNewline(content))}`);
  }
  const uri = `obsidian://new?${params.join("&")}`;

  if (uri.length > MAX_URI_LENGTH) {
    const written = await createNote({ title, folder, content });
    await openNoteInObsidian(written);
    return written;
  }

  await open(uri);

  const deadline = Date.now() + OBSIDIAN_CREATE_TIMEOUT_MS;
  while (!(await exists(fullPath))) {
    if (Date.now() > deadline) {
      throw new Error("Obsidian didn't create the note. Make sure Obsidian can open your vault. Your text is still in the form.");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return notePath;
}
