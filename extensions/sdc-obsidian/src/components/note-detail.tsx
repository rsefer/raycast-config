import { Action, Icon, Keyboard, List } from "@raycast/api";
import { useLocalStorage, usePromise } from "@raycast/utils";
import path from "path";
import { readNotePreview } from "../helpers/preview";
import { ObsidianNote } from "../helpers/obsidian";

/** Whether the preview pane is on (remembered between launches, on by default). */
export function usePreviewToggle() {
  const { value, setValue } = useLocalStorage<boolean>("show-note-preview", true);
  const showPreview = value ?? true;
  return { showPreview, setShowPreview: setValue };
}

/** Loads the selected note's preview; skips reading anything while the pane is off. */
export function useNotePreview(selectedPath: string | null | undefined, enabled: boolean) {
  return usePromise(
    async (notePath: string | null | undefined, on: boolean) => (notePath && on ? readNotePreview(notePath) : null),
    [selectedPath, enabled],
  );
}

export function TogglePreviewAction(props: { showPreview: boolean; onToggle: (show: boolean) => void }) {
  return (
    <Action
      title={props.showPreview ? "Hide Preview" : "Show Preview"}
      icon={props.showPreview ? Icon.EyeDisabled : Icon.Eye}
      shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
      onAction={() => props.onToggle(!props.showPreview)}
    />
  );
}

/** The detail pane for a note. `markdown` is pre-rendered; pass `intro` to put extra markdown above it. */
export function NoteDetail(props: { note: ObsidianNote; markdown?: string; words?: number | null; isLoading?: boolean; intro?: string }) {
  const folder = path.dirname(props.note.path);
  const markdown = props.intro ? `${props.intro}\n\n---\n\n${props.markdown ?? ""}` : (props.markdown ?? "");
  return (
    <List.Item.Detail
      isLoading={props.isLoading}
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Folder" text={folder === "." ? "Vault root" : folder} />
          <List.Item.Detail.Metadata.Label
            title="Modified"
            text={new Date(props.note.modifiedTime).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
          />
          {props.words != null && <List.Item.Detail.Metadata.Label title="Words" text={props.words.toLocaleString("en-US")} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
