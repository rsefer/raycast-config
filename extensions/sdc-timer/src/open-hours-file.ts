import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { Preferences } from "./types";
import { execFile } from "child_process";

export function openHoursFile() {
	const preferences = getPreferenceValues<Preferences>();
	// execFile avoids the shell, so paths with spaces or special characters work.
	execFile("open", ["-a", "TextEdit", preferences.hoursFile], (error) => {
		if (error) {
			showToast({
				style: Toast.Style.Failure,
				title: "Failed to open hours file",
				message: "Please check the file path in preferences"
			});
		}
	});
}
