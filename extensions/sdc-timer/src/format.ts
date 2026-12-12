import { formatDuration, minutesToMilliseconds } from "./Timer";

export const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** "1h30m" style, for minutes. */
export const duration = (minutes: number) => formatDuration(minutesToMilliseconds(minutes), "short");
