export type Preferences = {
	domain_frontend: string;
	apiDomain: string;
	version: "v1";
	accessToken: string;
	hoursFile: string;
	focusModeEnabled?: boolean;
	staleTimerHours?: string;
	idleTimerMinutes?: string;
	invoiceReminderDays?: string;
	invoiceReminderAmount?: string;
};

export type Client = {
	id: number;
	name: string;
	contact: string;
	logo: string;
	currentrate: number;
	site_url: string;
	minutes: number;
	timeFormatted: string;
	mostRecentActivityDate: string;
	/** created_at of the client's newest invoice; null if never invoiced, undefined in older caches. */
	latestInvoiceDate?: string | null;
	created_at?: string;
	lastEntryDateTime: string;
	archived?: boolean;
};

export type CacheClients = {
	timestamp: number;
	clients: Array<Client>;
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

/** One row of the hours CSV (client id, client name, minutes, timestamp, date). */
export type HourEntry = {
	clientId: number;
	clientName: string;
	/** Negative values are corrections. */
	minutes: number;
	/** HH:mm:ss */
	time: string;
	/** YYYY-MM-DD */
	date: string;
	/** The exact line as stored, used to find the row again when editing or deleting. */
	raw: string;
	/** Position in the file (line index), a tiebreaker when identical lines exist. */
	lineIndex: number;
};
