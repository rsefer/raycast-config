export type Preferences = {
	domain_frontend: string;
	apiDomain: string;
	version: "v1";
	accessToken: string;
	hoursFile: string;
	focusModeEnabled?: boolean;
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
	created_at?: string;
	lastEntryDateTime: string;
	archived?: boolean;
	accessories: Array<any>;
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
