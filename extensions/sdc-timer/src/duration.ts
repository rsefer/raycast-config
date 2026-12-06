import { MAX_ENTRY_MINUTES } from "./biz-parse";

/**
 * Whole minutes for a duration the way biz reads one: `90` (minutes), `30m`, `1.5h`, `1h30m`, `1:30`.
 * Null when it isn't one, is zero, or is over a day (one entry is at most 24 hours).
 */
export function parseDuration(text: string): number | null {
	const value = text.trim().toLowerCase();
	let minutes: number;
	const clock = value.match(/^(\d+):(\d{1,2})$/);
	const units = value.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m?)?$/);
	if (clock) {
		minutes = +clock[1] * 60 + +clock[2];
	} else if (units && (units[1] || units[2])) {
		minutes = (units[1] ? +units[1] * 60 : 0) + (units[2] ? +units[2] : 0);
	} else {
		return null;
	}
	minutes = Math.round(minutes);
	return minutes >= 1 && minutes <= MAX_ENTRY_MINUTES ? minutes : null;
}
