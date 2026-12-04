import { getPreferenceValues, open } from "@raycast/api";
import fs from "fs";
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

function findVaultPath(): string | null {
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

function getMarkdownFiles(dir: string, baseDir: string = dir): ObsidianNote[] {
  let notes: ObsidianNote[] = [];

  try {
    const files = fs.readdirSync(dir);

    for (const file of files) {
      if (file.startsWith(".")) {
        continue;
      }

      const filePath = path.join(dir, file);
      const stat = fs.statSync(filePath);

      if (stat.isDirectory()) {
        notes = notes.concat(getMarkdownFiles(filePath, baseDir));
      } else if (file.endsWith(".md")) {
        const relativePath = path.relative(baseDir, filePath);
        const title = file.replace(/\.md$/, "");

        notes.push({
          id: relativePath,
          title,
          path: relativePath,
          modifiedTime: stat.mtimeMs,
        });
      }
    }
  } catch (error) {
    console.error(`Error reading directory ${dir}:`, error);
  }

  return notes;
}

export async function getObsidianNotes(): Promise<ObsidianNote[]> {
  const vaultPath = findVaultPath();
  if (!vaultPath) {
    throw new Error(
      "Obsidian vault not found. Set the Vault Folder preference, or open a vault in Obsidian so it can be detected."
    );
  }
  const notes = getMarkdownFiles(vaultPath);
  notes.sort((a, b) => b.modifiedTime - a.modifiedTime);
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
