import { getPreferenceValues } from "@raycast/api";
import { promises as fs } from "fs";
import { HourEntry, Preferences } from "./types";

type HoursFile = {
	eol: string;
	/** Every line of the file, header included. */
	lines: string[];
	/** Whether the file ended with a newline. */
	trailingEol: boolean;
};

async function readHoursFile(): Promise<HoursFile> {
	const { hoursFile } = getPreferenceValues<Preferences>();
	const content = await fs.readFile(hoursFile, "utf8");
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const trailingEol = lines[lines.length - 1] === "";
	if (trailingEol) {
		lines.pop();
	}
	return { eol, lines, trailingEol };
}

// Rolling backup first, then write to a temp file and rename, so a crash mid-write
// can't leave the only copy of your hours truncated.
async function writeHoursFile(file: HoursFile) {
	const { hoursFile } = getPreferenceValues<Preferences>();
	const content = file.lines.join(file.eol) + (file.trailingEol ? file.eol : "");
	await fs.copyFile(hoursFile, `${hoursFile}.bak`);
	const temp = `${hoursFile}.tmp-${process.pid}`;
	await fs.writeFile(temp, content, "utf8");
	await fs.rename(temp, hoursFile);
}

/** Splits one CSV line, honoring double-quoted fields. */
export function parseCsvLine(line: string): string[] {
	const fields: string[] = [];
	let current = "";
	let quoted = false;
	for (let i = 0; i < line.length; i++) {
		const char = line[i];
		if (quoted) {
			if (char === '"' && line[i + 1] === '"') {
				current += '"';
				i++;
			} else if (char === '"') {
				quoted = false;
			} else {
				current += char;
			}
		} else if (char === '"') {
			quoted = true;
		} else if (char === ",") {
			fields.push(current);
			current = "";
		} else {
			current += char;
		}
	}
	fields.push(current);
	return fields;
}

function quoteField(value: string): string {
	return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function parseEntry(raw: string, lineIndex: number): HourEntry | null {
	const [clientId, clientName, minutes, time, date] = parseCsvLine(raw);
	if (date === undefined || !Number.isFinite(+clientId) || !Number.isFinite(+minutes) || !minutes.trim()) {
		return null;
	}
	return { clientId: +clientId, clientName, minutes: +minutes, time, date, raw, lineIndex };
}

function formatEntry(entry: Pick<HourEntry, "clientId" | "clientName" | "minutes" | "time" | "date">): string {
	return [entry.clientId, quoteField(entry.clientName), entry.minutes, entry.time, entry.date].join(",");
}

/** All entries in file order (oldest first). The header and unparseable lines are skipped. */
export async function readHourEntries(): Promise<HourEntry[]> {
	const { lines } = await readHoursFile();
	const entries: HourEntry[] = [];
	for (let i = 1; i < lines.length; i++) {
		const entry = parseEntry(lines[i], i);
		if (entry) {
			entries.push(entry);
		}
	}
	return entries;
}

// Re-read the file and find the row again by its exact text (nearest to where we saw it), so an
// entry the timer appended in the meantime can't make us edit or delete the wrong line.
function locate(file: HoursFile, entry: HourEntry): number {
	let found = -1;
	for (let i = 1; i < file.lines.length; i++) {
		if (file.lines[i] === entry.raw && (found === -1 || Math.abs(i - entry.lineIndex) < Math.abs(found - entry.lineIndex))) {
			found = i;
		}
	}
	if (found === -1) {
		throw new Error("That entry changed since it was loaded. Refresh and try again.");
	}
	return found;
}

export async function deleteHourEntry(entry: HourEntry) {
	const file = await readHoursFile();
	file.lines.splice(locate(file, entry), 1);
	await writeHoursFile(file);
}

export async function updateHourEntry(entry: HourEntry, changes: { minutes: number; date: string }) {
	const file = await readHoursFile();
	file.lines[locate(file, entry)] = formatEntry({ ...entry, ...changes });
	await writeHoursFile(file);
}
