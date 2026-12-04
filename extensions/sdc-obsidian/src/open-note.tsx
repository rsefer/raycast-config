import { List, Toast, showToast, Action, ActionPanel, Icon, popToRoot, closeMainWindow } from "@raycast/api";
import { useState, useEffect } from "react";
import { NoteDetail, TogglePreviewAction, useNotePreview, usePreviewToggle } from "./components/note-detail";
import { getCachedNotes, getObsidianNotes, openNoteInObsidian, ObsidianNote } from "./helpers/obsidian";

type ViewState = {
  isLoading: boolean;
  notes: ObsidianNote[];
  error?: string;
};

export default function OpenNoteCommand() {
  // Show the previous scan right away; the fresh scan below replaces it.
  const [state, setState] = useState<ViewState>(() => ({
    isLoading: true,
    notes: getCachedNotes() ?? [],
  }));

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { showPreview, setShowPreview } = usePreviewToggle();
  const { data: preview, isLoading: previewLoading } = useNotePreview(selectedId, showPreview);

  useEffect(() => {
    async function loadNotes() {
      try {
        const notes = await getObsidianNotes();
        setState({
          isLoading: false,
          notes,
          error: undefined,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setState((previous) => ({
          isLoading: false,
          notes: previous.notes,
          error: previous.notes.length === 0 ? message : undefined,
        }));
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to load notes",
          message,
        });
      }
    }

    loadNotes();
  }, []);

  const handleOpenNote = async (notePath: string) => {
    try {
      await openNoteInObsidian(notePath);
			await closeMainWindow();
			await popToRoot();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to open note",
        message,
      });
    }
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInMs = now.getTime() - date.getTime();
    const diffInMinutes = Math.floor(diffInMs / 60000);
    const diffInHours = Math.floor(diffInMs / 3600000);
    const diffInDays = Math.floor(diffInMs / 86400000);

    if (diffInMinutes < 1) {
      return "Just now";
    } else if (diffInMinutes < 60) {
      return `${diffInMinutes}m ago`;
    } else if (diffInHours < 24) {
      return `${diffInHours}h ago`;
    } else if (diffInDays < 7) {
      return `${diffInDays}d ago`;
    } else {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
      });
    }
  };

  return (
    <List
      isLoading={state.isLoading}
      searchBarPlaceholder="Search notes..."
      isShowingDetail={showPreview && state.notes.length > 0}
      onSelectionChange={setSelectedId}
    >
      {state.error ? (
        <List.EmptyView
          title="Error"
          description={state.error}
          icon={{ source: Icon.ExclamationMark }}
        />
      ) : state.notes.length === 0 && !state.isLoading ? (
        <List.EmptyView
          title="No notes found"
          description="Make sure your Obsidian vault exists in one of the expected locations"
          icon={{ source: Icon.Document }}
        />
      ) : (
        state.notes.map((note) => {
          const pathKeywords = [
            note.path,
            ...note.path
              .replace(/\//g, " ")
              .split(" ")
              .filter((keyword) => keyword.length > 0),
          ];
					const pathWithoutExtension = note.path.replace(/\.md$/, "");

          return (
            <List.Item
              key={note.id}
              id={note.id}
              title={pathWithoutExtension}
              icon={Icon.Document}
              keywords={pathKeywords}
              accessories={[{ text: formatDate(note.modifiedTime) }]}
              detail={
                showPreview ? (
                  <NoteDetail
                    note={note}
                    isLoading={selectedId === note.id && previewLoading}
                    markdown={selectedId === note.id ? preview?.markdown : undefined}
                    words={selectedId === note.id ? preview?.words : undefined}
                  />
                ) : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Open in Obsidian"
                    icon={Icon.ArrowRight}
                    onAction={() => handleOpenNote(note.path)}
                  />
                  <TogglePreviewAction showPreview={showPreview} onToggle={(show) => void setShowPreview(show)} />
                  <Action.CopyToClipboard
                    title="Copy Note Path"
                    content={note.path}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  <Action.CopyToClipboard
                    title="Copy Note Title"
                    content={note.title}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
