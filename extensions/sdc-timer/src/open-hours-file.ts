import { showToast, Toast } from "@raycast/api";
import { execFile } from "child_process";
import { bizErrorMessage, timeFilePath } from "./biz";

/** Opens biz's time CSV (`~/.biz/time.csv`) in TextEdit. Edits sync the next time biz syncs. */
export async function openHoursFile() {
	try {
		const file = await timeFilePath();
		// execFile avoids the shell, so paths with spaces or special characters work.
		execFile("open", ["-a", "TextEdit", file], (error) => {
			if (error) {
				void showToast({ style: Toast.Style.Failure, title: "Failed to open time file", message: file });
			}
		});
	} catch (error) {
		await showToast({ style: Toast.Style.Failure, title: "Failed to find time file", message: bizErrorMessage(error) });
	}
}
