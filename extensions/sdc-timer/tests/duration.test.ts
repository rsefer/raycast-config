import { describe, expect, it } from "vitest";
import { parseDuration } from "../src/duration";

describe("parseDuration", () => {
	it.each([
		["90", 90],
		["30m", 30],
		["1.5h", 90],
		["1h30m", 90],
		["1h 30m", 90],
		["2h", 120],
		["1:30", 90],
		[" 45 ", 45],
		["1H", 60],
	])("reads %s as %i minutes", (text, minutes) => {
		expect(parseDuration(text)).toBe(minutes);
	});

	it.each(["", "abc", "0", "0m", "-5", "1h-5m", "25h", "1441", "1:", "h"])("rejects %j", (text) => {
		expect(parseDuration(text)).toBeNull();
	});

	it("allows exactly a day", () => {
		expect(parseDuration("24h")).toBe(1440);
	});
});
