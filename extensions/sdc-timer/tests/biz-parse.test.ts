import { describe, expect, it } from "vitest";
import { BizError, parseBizOutput, toHourEntry } from "../src/biz-parse";

describe("parseBizOutput", () => {
	it("returns the object when ok", () => {
		expect(parseBizOutput('{"ok":true,"entries":[]}')).toEqual({ ok: true, entries: [] });
	});

	it("throws the tool's own message and code on failure", () => {
		try {
			parseBizOutput('{"ok":false,"error":"No client matches \'zzz\'","code":"invalid_input"}');
			expect.unreachable();
		} catch (error) {
			expect(error).toBeInstanceOf(BizError);
			expect((error as BizError).code).toBe("invalid_input");
			expect((error as BizError).message).toBe("No client matches 'zzz'");
		}
	});

	it("rejects output that isn't one JSON object", () => {
		expect(() => parseBizOutput("not json")).toThrow(BizError);
		expect(() => parseBizOutput("[1]")).toThrow(BizError);
		expect(() => parseBizOutput("null")).toThrow(BizError);
	});
});

describe("toHourEntry", () => {
	it("maps biz's entry onto ours", () => {
		const entry = toHourEntry({
			id: "3a9f12bc",
			uuid: "3a9f12bc-0000",
			date: "2026-12-05",
			time: "14:05",
			client_id: 7,
			client: "Acme",
			minutes: 90,
			billable: true,
			archived: true,
			invoice: 12,
			description: "Homepage wireframes",
		});
		expect(entry).toEqual({
			id: "3a9f12bc",
			clientId: 7,
			clientName: "Acme",
			minutes: 90,
			date: "2026-12-05",
			time: "14:05",
			billable: true,
			archived: true,
			invoice: 12,
			description: "Homepage wireframes",
		});
	});

	it("tolerates a missing time and description", () => {
		const entry = toHourEntry({
			id: "a",
			uuid: "a",
			date: "2026-12-05",
			time: null,
			client_id: 1,
			client: "X",
			minutes: 5,
			billable: false,
			archived: false,
			invoice: null,
			description: undefined as unknown as string,
		});
		expect(entry.time).toBe("");
		expect(entry.description).toBe("");
		expect(entry.invoice).toBeNull();
	});
});
