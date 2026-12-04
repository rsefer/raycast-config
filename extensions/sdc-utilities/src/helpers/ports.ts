import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type Listener = {
  pid: number;
  /** Short process name, e.g. "node". */
  command: string;
  port: number;
  /** "localhost" if only this machine can reach it, otherwise "all interfaces" or the specific address. */
  scope: "local" | "network";
  address: string;
};

export type Project = {
  /** The project folder's name, e.g. "my-app". */
  name: string;
  /** Absolute path of the project folder. */
  root: string;
};

export type PortProcess = Listener & {
  /** Working directory of the process, which for a dev server is usually the project. */
  cwd: string | null;
  /** The project that directory belongs to; null when it isn't somewhere you keep projects. */
  project: Project | null;
  /** Full command line. */
  args: string | null;
  uptimeSeconds: number | null;
};

const LOOPBACK = new Set(["127.0.0.1", "[::1]", "localhost"]);

/** Splits "127.0.0.1:3000", "*:8080" or "[::1]:5173" into address and port; null if it isn't one. */
export function parseListenName(name: string): { address: string; port: number } | null {
  const match = /^(.*):(\d+)$/.exec(name.trim());
  if (!match) {
    return null;
  }
  const port = Number(match[2]);
  return port > 0 && port <= 65535 ? { address: match[1], port } : null;
}

/** Parses `lsof -F pcn` output into one listener per process and port (IPv4 and IPv6 sockets collapse into one). */
export function parseListeners(output: string): Listener[] {
  const listeners = new Map<string, Listener>();
  let pid = 0;
  let command = "";
  for (const line of output.split("\n")) {
    const value = line.slice(1);
    if (line.startsWith("p")) {
      pid = Number(value);
      command = "";
    } else if (line.startsWith("c")) {
      command = value;
    } else if (line.startsWith("n") && pid) {
      const parsed = parseListenName(value);
      if (!parsed) {
        continue;
      }
      const key = `${pid}:${parsed.port}`;
      const scope = LOOPBACK.has(parsed.address) ? "local" : "network";
      const existing = listeners.get(key);
      // A process listening on both loopback and everywhere is reachable from the network.
      if (existing && (existing.scope === "network" || scope === "local")) {
        continue;
      }
      listeners.set(key, { pid, command: unescapeLsof(command), port: parsed.port, scope, address: parsed.address });
    }
  }
  return [...listeners.values()].sort((a, b) => a.port - b.port || a.pid - b.pid);
}

/** lsof escapes unusual bytes in names as \xNN (a space in a command name, for one). */
function unescapeLsof(value: string): string {
  return value.replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/** Parses `lsof -d cwd -F pn` output into a pid → directory map. */
export function parseCwds(output: string): Map<number, string> {
  const cwds = new Map<number, string>();
  let pid = 0;
  for (const line of output.split("\n")) {
    if (line.startsWith("p")) {
      pid = Number(line.slice(1));
    } else if (line.startsWith("n") && pid) {
      cwds.set(pid, line.slice(1));
    }
  }
  return cwds;
}

/** Seconds from ps's elapsed time, "[[dd-]hh:]mm:ss". */
export function parseElapsed(etime: string): number | null {
  const match = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime.trim());
  if (!match) {
    return null;
  }
  const [, days = "0", hours = "0", minutes, seconds] = match;
  return Number(days) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/** Parses `ps -o pid=,etime=,command=` rows. */
export function parsePs(output: string): Map<number, { uptimeSeconds: number | null; args: string }> {
  const rows = new Map<number, { uptimeSeconds: number | null; args: string }>();
  for (const line of output.split("\n")) {
    const match = /^\s*(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (match) {
      rows.set(Number(match[1]), { uptimeSeconds: parseElapsed(match[2]), args: match[3].trim() });
    }
  }
  return rows;
}

// lsof exits 1 when it finds nothing, which isn't a failure for us.
async function run(file: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync(file, args, { timeout: 10_000, maxBuffer: 10 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    const failure = error as { stdout?: string; code?: number | string };
    if (failure.code === 1 && typeof failure.stdout === "string") {
      return failure.stdout;
    }
    throw error;
  }
}

/** Everything of yours that is listening on a TCP port. (lsof can't see other users' processes, which you couldn't stop anyway.) */
export async function listPortProcesses(): Promise<PortProcess[]> {
  const listeners = parseListeners(await run("/usr/sbin/lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"]));
  if (listeners.length === 0) {
    return [];
  }
  const pids = [...new Set(listeners.map((listener) => listener.pid))].join(",");
  const [cwdOutput, psOutput] = await Promise.all([
    run("/usr/sbin/lsof", ["-a", "-p", pids, "-d", "cwd", "-F", "pn"]).catch(() => ""),
    run("/bin/ps", ["-o", "pid=,etime=,command=", "-p", pids]).catch(() => ""),
  ]);
  const cwds = parseCwds(cwdOutput);
  const processes = parsePs(psOutput);
  const projects = new Map<string, Promise<Project | null>>();
  const projectFor = (cwd: string | null) => {
    if (!cwd) {
      return Promise.resolve(null);
    }
    if (!projects.has(cwd)) {
      projects.set(cwd, findProject(cwd));
    }
    return projects.get(cwd)!;
  };
  return Promise.all(listeners.map(async (listener) => ({
    ...listener,
    cwd: cwds.get(listener.pid) ?? null,
    project: await projectFor(cwds.get(listener.pid) ?? null),
    args: processes.get(listener.pid)?.args ?? null,
    uptimeSeconds: processes.get(listener.pid)?.uptimeSeconds ?? null,
  })));
}

// Files that mark the top of a project, for when there's no git repository around it.
const PROJECT_MARKERS = ["package.json", "composer.json", "pyproject.toml", "Gemfile", "go.mod", "Cargo.toml"];

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * The project a directory belongs to, so a server started in `my-app/web` is still "my-app". Walks up to the
 * enclosing git repository (so a monorepo's servers group together); without one, to the nearest folder that
 * looks like a project; failing both, the directory itself. Never leaves your home folder.
 */
export async function findProject(cwd: string | null, home: string = os.homedir()): Promise<Project | null> {
  if (!cwd || !isProjectDirectory(cwd, home)) {
    return null;
  }
  const ancestors: string[] = [];
  for (let dir = cwd; dir.startsWith(`${home}/`); dir = path.dirname(dir)) {
    ancestors.push(dir);
  }
  for (const dir of ancestors) {
    if (await exists(path.join(dir, ".git"))) {
      return { name: path.basename(dir), root: dir };
    }
  }
  for (const dir of ancestors) {
    for (const marker of PROJECT_MARKERS) {
      if (await exists(path.join(dir, marker))) {
        return { name: path.basename(dir), root: dir };
      }
    }
  }
  return { name: path.basename(cwd), root: cwd };
}

/** One entry per process (not per port) that belongs to the project, in port order. */
export function processesInProject(processes: PortProcess[], project: Project): PortProcess[] {
  const seen = new Set<number>();
  return processes.filter((item) => {
    if (item.project?.root !== project.root || seen.has(item.pid)) {
      return false;
    }
    seen.add(item.pid);
    return true;
  });
}

/** "my-app" or, for a server started in a subfolder, "my-app/web". */
export function projectLabel(project: Project, cwd: string | null): string {
  const subpath = cwd ? path.relative(project.root, cwd) : "";
  return subpath && !subpath.startsWith("..") ? `${project.name}/${subpath}` : project.name;
}

/** A project-ish directory: somewhere under your home folder, and not a Library/app-support location. */
export function isProjectDirectory(cwd: string | null, home: string = os.homedir()): boolean {
  if (!cwd || !cwd.startsWith(`${home}/`)) {
    return false;
  }
  return !cwd.startsWith(`${home}/Library/`);
}

export function formatUptime(seconds: number | null): string | undefined {
  if (seconds === null) {
    return undefined;
  }
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ${minutes % 60}m`;
  }
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** "~/Sites/app" for display. */
export function tildify(directory: string, home: string = os.homedir()): string {
  return directory === home ? "~" : directory.startsWith(`${home}/`) ? `~${directory.slice(home.length)}` : directory;
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means it exists but isn't ours.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Sends SIGTERM (or SIGKILL), then reports whether the process is gone, waiting a moment for it to exit. */
export async function stopProcess(pid: number, force = false): Promise<boolean> {
  if (pid <= 1 || pid === process.pid) {
    throw new Error("Refusing to stop that process.");
  }
  process.kill(pid, force ? "SIGKILL" : "SIGTERM");
  for (let attempt = 0; attempt < 10; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (!isAlive(pid)) {
      return true;
    }
  }
  return !isAlive(pid);
}
