import { HourEntry } from "./types";

// The pure half of the biz wrapper (no Raycast imports, so tests can load it): reading `biz --json` output.

/** A failed `biz` call. `code` is the tool's stable error code (`not_signed_in`, `offline`, `invalid_input`, ...). */
export class BizError extends Error {
	code: string;
	constructor(message: string, code: string) {
		super(message);
		this.name = "BizError";
		this.code = code;
	}
}

/** Reads the one JSON object `biz --json` prints, throwing a BizError when it reports a failure. */
export function parseBizOutput(stdout: string): Record<string, any> {
	let parsed: any;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		throw new BizError("biz printed something unexpected", "error");
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new BizError("biz printed something unexpected", "error");
	}
	if (parsed.ok !== true) {
		throw new BizError(String(parsed.error ?? "biz failed"), String(parsed.code ?? "error"));
	}
	return parsed;
}

export type RawEntry = {
	id: string;
	uuid: string;
	date: string;
	time: string | null;
	client_id: number;
	client: string;
	minutes: number;
	billable: boolean;
	archived: boolean;
	invoice: number | null;
	description: string;
};

export function toHourEntry(raw: RawEntry): HourEntry {
	return {
		id: raw.id,
		clientId: Number(raw.client_id),
		clientName: raw.client,
		minutes: Number(raw.minutes),
		date: raw.date,
		time: raw.time ?? "",
		billable: !!raw.billable,
		archived: !!raw.archived,
		invoice: raw.invoice ?? null,
		description: raw.description ?? "",
	};
}

/** Biz takes one entry at most this long. */
export const MAX_ENTRY_MINUTES = 24 * 60;

