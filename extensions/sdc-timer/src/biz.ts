import { getPreferenceValues } from "@raycast/api";
import { execFile } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { BizError, MAX_ENTRY_MINUTES, parseBizOutput, RawEntry, toHourEntry } from "./biz-parse";
import { BizClient, HourEntry, Preferences } from "./types";

export { BizError, MAX_ENTRY_MINUTES };

// The `biz` command line tool (see docs/cli.md in the Biz repo). Every call below is `biz <command> --json`, which
// prints exactly one JSON object on stdout: `{"ok": true, ...}` or `{"ok": false, "error": "...", "code": "..."}`.
// The tool keeps time in a local CSV and syncs in the background, so reads and writes here never wait on the network.

const RUN_TIMEOUT_MS = 30_000;
const MAX_BUFFER = 20 * 1024 * 1024;
// Raycast starts extensions with a bare PATH, so look where `biz` normally lands before trusting PATH.
const CANDIDATE_PATHS = [
	join(process.env.CARGO_HOME ?? join(homedir(), ".cargo"), "bin", "biz"),
	"/opt/homebrew/bin/biz",
	"/usr/local/bin/biz",
];

export function bizExecutable(): string {
	const configured = getPreferenceValues<Preferences>().bizPath?.trim();
	if (configured) {
		return configured;
	}
	return CANDIDATE_PATHS.find((path) => existsSync(path)) ?? "biz";
}

/** Runs `biz <args> --json`. execFile skips the shell, so descriptions with quotes or spaces pass through untouched. */
export function runBiz(args: string[]): Promise<Record<string, any>> {
	return new Promise((resolve, reject) => {
		execFile(
			bizExecutable(),
			[...args, "--json"],
			{ timeout: RUN_TIMEOUT_MS, maxBuffer: MAX_BUFFER },
			(error, stdout) => {
				// A failure still prints its JSON on stdout (exit status 1), so try that before the exit error.
				if (stdout && stdout.trim()) {
					try {
						resolve(parseBizOutput(stdout));
					} catch (parseError) {
						reject(parseError);
					}
					return;
				}
				if (error && (error as NodeJS.ErrnoException).code === "ENOENT") {
					reject(new BizError("The biz command wasn't found. Install it (see the Biz docs) or set its path in preferences.", "not_installed"));
					return;
				}
				reject(new BizError(error?.message ?? "biz failed", "error"));
			},
		);
	});
}

/** What to show for a failure, with a nudge for the ones the user can act on. */
export function bizErrorMessage(error: unknown): string {
	if (error instanceof BizError) {
		if (error.code === "not_signed_in" || error.code === "unauthorized") {
			return `${error.message} Run \`biz login\` in a terminal.`;
		}
		return error.message;
	}
	return error instanceof Error ? error.message : String(error);
}

export async function listEntries(options: { limit?: number } = {}): Promise<HourEntry[]> {
	const args = ["list", "--all"];
	if (options.limit) {
		args.push("--limit", String(options.limit));
	}
	const result = await runBiz(args);
	return ((result.entries ?? []) as RawEntry[]).map(toHourEntry);
}

/** A client as `biz clients --json` prints it. The two dates are missing from a biz that predates them. */
type RawClient = {
	id: number;
	name: string;
	rate: number | null;
	time_billable: boolean;
	created_at?: string | null;
	latest_invoice_at?: string | null;
};

export async function listClients(): Promise<BizClient[]> {
	const result = await runBiz(["clients"]);
	return ((result.clients ?? []) as RawClient[]).map((client) => ({
		id: Number(client.id),
		name: client.name,
		rate: client.rate ?? null,
		timeBillable: client.time_billable !== false,
		createdAt: client.created_at ?? null,
		latestInvoiceAt: client.latest_invoice_at ?? null,
	}));
}

export type NewEntry = {
	clientId: number | string;
	minutes: number;
	description?: string;
	/** YYYY-MM-DD; today when left out. */
	date?: string;
	/** HH:mm; now when left out. */
	time?: string;
};

export async function logEntry(entry: NewEntry): Promise<HourEntry> {
	const args = ["log", String(entry.clientId), `${Math.round(entry.minutes)}m`];
	if (entry.date) { args.push("--date", entry.date); }
	if (entry.time) { args.push("--time", entry.time); }
	if (entry.description?.trim()) { args.push(entry.description.trim()); }
	const result = await runBiz(args);
	return toHourEntry(result.entry);
}

/** `duration` is anything biz accepts: 90, 30m, 1.5h, 1h30m, 1:30. */
export async function editEntry(id: string, changes: { duration?: string; date?: string; description?: string }): Promise<HourEntry> {
	const args = ["edit", id];
	if (changes.duration !== undefined) { args.push("--duration", changes.duration); }
	if (changes.date !== undefined) { args.push("--date", changes.date); }
	if (changes.description !== undefined) { args.push("--description", changes.description); }
	const result = await runBiz(args);
	return toHourEntry(result.entry);
}

export async function removeEntry(id: string): Promise<void> {
	await runBiz(["rm", id, "--yes"]);
}

/** Exchanges changes with the server; picks up time logged on another computer or in the web app. */
export async function syncBiz(): Promise<Record<string, any>> {
	return runBiz(["sync"]);
}

export async function timeFilePath(): Promise<string> {
	const result = await runBiz(["path"]);
	return String(result.time_file);
}
