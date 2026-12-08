export type Preferences = {
	domain_frontend: string;
	/** Full path to the biz command line tool; blank to look in the usual places. */
	bizPath?: string;
	focusModeEnabled?: boolean;
	staleTimerHours?: string;
	idleTimerMinutes?: string;
	invoiceReminderDays?: string;
	invoiceReminderAmount?: string;
};

/** A client as `biz clients` reports it. */
export type BizClient = {
	id: number;
	name: string;
	/** Hourly rate; null when none is set. */
	rate: number | null;
	/** Whether new time for this client starts out billable. */
	timeBillable: boolean;
	/** When the client was added; null or missing when biz doesn't know (a biz older than these fields). */
	createdAt?: string | null;
	/** When the client's newest invoice was created; null if it has none or biz doesn't know. */
	latestInvoiceAt?: string | null;
};

export type Client = BizClient & {
	/** Minutes not yet archived on an invoice, billable and unbillable. */
	minutes: number;
	timeFormatted: string;
	/** "YYYY-MM-DD HH:mm" of the client's newest entry, empty if there is none. */
	lastEntryDateTime: string;
};

export type Timer = {
	id: number;
	name: string | null;
	start: number;
	end: number | null;
	diff: number | null;
	diffMinutes: number | null;
	diffFormatted: {
		short: string | null;
		long: string | null;
	};
};

/** One time entry, as `biz list --json` reports it. */
export type HourEntry = {
	/** biz's short id (8 characters), used to edit or remove the entry. */
	id: string;
	clientId: number;
	clientName: string;
	minutes: number;
	/** YYYY-MM-DD */
	date: string;
	/** HH:mm (24-hour); empty when the entry has no time of day. */
	time: string;
	billable: boolean;
	/** True once an invoice has archived the entry. */
	archived: boolean;
	/** The invoice that archived it. */
	invoice: number | null;
	description: string;
};
