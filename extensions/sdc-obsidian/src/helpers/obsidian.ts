import { Cache, getPreferenceValues, open } from "@raycast/api";
import fs from "fs";
import { promises as fsp } from "fs";
import path from "path";
import { homedir } from "os";

export interface ObsidianNote {
  id: string;
  title: string;
  path: string;
  modifiedTime: number;
}

const OBSIDIAN_CONFIG_PATH = path.join(homedir(), "Library", "Application Support", "obsidian", "obsidian.json");

function isDirectory(location: string | undefined): location is string {
  try {
    return Boolean(location) && fs.statSync(location as string).isDirectory();
  } catch {
    return false;
  }
}

// Obsidian records every vault it knows about; prefer the one that's open, then the most recently added.
function findVaultFromObsidianConfig(): string | null {
  try {
    const config = JSON.parse(fs.readFileSync(OBSIDIAN_CONFIG_PATH, "utf8")) as {
      vaults?: Record<string, { path?: string; ts?: number; open?: boolean }>;
    };
    const vaults = Object.values(config.vaults ?? {}).filter((vault) => isDirectory(vault.path));
    vaults.sort((a, b) => Number(b.open ?? false) - Number(a.open ?? false) || (b.ts ?? 0) - (a.ts ?? 0));
    return vaults[0]?.path ?? null;
  } catch {
    return null;
  }
}

export function findVaultPath(): string | null {
  // 1. An explicit preference always wins.
  const { vaultPath } = getPreferenceValues<Preferences>();
  if (isDirectory(vaultPath)) {
    return vaultPath;
  }

  // 2. Whatever vault Obsidian itself has registered.
  const fromConfig = findVaultFromObsidianConfig();
  if (fromConfig) {
    return fromConfig;
  }

  // 3. Common locations, as a last resort.
  const homeDir = homedir();
  const possibleLocations = [
    path.join(homeDir, "Vault"),
    path.join(homeDir, "Documents", "Vault"),
    path.join(homeDir, "Documents", "Obsidian"),
    path.join(homeDir, "Obsidian"),
    path.join(homeDir, "Library", "Mobile Documents", "com~apple~CloudDocs", "Notes"),
  ];

  return possibleLocations.find(isDirectory) ?? null;
}

const SKIPPED_DIRECTORIES = new Set(["node_modules"]);

type WalkContext = {
  baseDir: string;
  /** Real path of the vault root, to tell symlinks that point back into the vault from ones that leave it. */
  rootReal: string;
  /** Real paths of linked-in folders already walked, so link cycles terminate. */
  visitedLinks: Set<string>;
};

export function isInside(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

// Walks the vault asynchronously. Each entry is handled on its own, so one unreadable file or
// broken symlink only drops itself rather than the rest of its folder. Real folders are always
// walked under their real path. A symlinked folder is followed only if it leads outside the vault
// (inside-vault links would just list the same notes twice under a second path), once per target.
async function getMarkdownFiles(dir: string, context: WalkContext): Promise<ObsidianNote[]> {
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch (error) {
    console.error(`Error reading directory ${dir}:`, error);
    return [];
  }

  const perEntry = await Promise.all(
    names.map(async (name): Promise<ObsidianNote[]> => {
      if (name.startsWith(".") || SKIPPED_DIRECTORIES.has(name)) {
        return [];
      }

      const filePath = path.join(dir, name);
      try {
        const isLink = (await fsp.lstat(filePath)).isSymbolicLink();
        const stat = await fsp.stat(filePath); // follows symlinks; throws if broken

        if (stat.isDirectory()) {
          if (isLink) {
            const target = await fsp.realpath(filePath);
            if (isInside(context.rootReal, target) || context.visitedLinks.has(target)) {
              return [];
            }
            context.visitedLinks.add(target);
          }
          return await getMarkdownFiles(filePath, context);
        }
        if (name.endsWith(".md")) {
          const relativePath = path.relative(context.baseDir, filePath);
          return [
            {
              id: relativePath,
              title: name.replace(/\.md$/, ""),
              path: relativePath,
              modifiedTime: stat.mtimeMs,
            },
          ];
        }
      } catch (error) {
        console.error(`Skipping ${filePath}:`, error);
      }
      return [];
    }),
  );

  return perEntry.flat();
}

const cache = new Cache();
const NOTES_CACHE_KEY = "obsidian-notes";

type NotesCache = { vaultPath: string; notes: ObsidianNote[] };

/** The last scan's notes, if any, for showing something immediately while a fresh scan runs. */
export function getCachedNotes(): ObsidianNote[] | null {
  try {
    const raw = cache.get(NOTES_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const cached = JSON.parse(raw) as NotesCache;
    return cached.vaultPath === findVaultPath() ? cached.notes : null;
  } catch {
    return null;
  }
}

export async function getObsidianNotes(): Promise<ObsidianNote[]> {
  const vaultPath = findVaultPath();
  if (!vaultPath) {
    throw new Error(
      "Obsidian vault not found. Set the Vault Folder preference, or open a vault in Obsidian so it can be detected."
    );
  }
  const notes = await getMarkdownFiles(vaultPath, {
    baseDir: vaultPath,
    rootReal: await fsp.realpath(vaultPath),
    visitedLinks: new Set(),
  });
  notes.sort((a, b) => b.modifiedTime - a.modifiedTime);
  cache.set(NOTES_CACHE_KEY, JSON.stringify({ vaultPath, notes } satisfies NotesCache));
  return notes;
}

export async function openNoteInObsidian(notePath: string): Promise<void> {
  const vaultPath = findVaultPath();
  if (!vaultPath) {
    throw new Error("Obsidian vault not found");
  }

  const fullPath = path.join(vaultPath, notePath);
  // encodeURIComponent so &, #, ? and spaces in a filename can't truncate or split the URL.
  const noteUri = `obsidian://open?path=${encodeURIComponent(fullPath)}`;

  try {
    // Raycast's open() hands the URL to macOS directly, with no shell involved.
    await open(noteUri);
  } catch (error) {
    console.error("Error opening note:", error);
    throw new Error("Failed to open note in Obsidian");
  }
}
