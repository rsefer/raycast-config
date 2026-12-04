import { Clipboard, showHUD } from "@raycast/api";

const latinParagraphs = [
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
  "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut perspiciatis unde omnis iste natus error sit voluptatem.",
  "Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit. Sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
  "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut quid ex ea commodi consequatur. Quis autem vel eum iure reprehenderit qui in ea voluptate velit esse quam nihil molestiae consequatur. Vel illum qui dolorem eum fugiat quo voluptas nulla pariatur et harum quidem rerum facilis est et expedita distinctio.",
];

function getRandomParagraph(): string {
  return latinParagraphs[Math.floor(Math.random() * latinParagraphs.length)];
}

export default async function Command() {
  try {
    const paragraph = getRandomParagraph();
		// paste() inserts into the frontmost app without touching the clipboard,
		// so there's no need to copy first (which would overwrite what you had copied).
		await Clipboard.paste(paragraph);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await showHUD(`Failed to paste latin text: ${message}`);
  }
}
