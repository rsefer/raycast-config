import { Action, ActionPanel, Icon, List, Toast, closeMainWindow, popToRoot, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { NoteDetail, TogglePreviewAction, usePreviewToggle } from "./components/note-detail";
import { openNoteInObsidian } from "./helpers/obsidian";
import { countWords, renderPreviewMarkdown } from "./helpers/preview";
import { SearchHit, highlightSnippet, loadNotesWithContent, parseQuery, searchNotes } from "./helpers/search-notes";

const MAX_RESULTS = 100;
const RECENT_NOTES = 25;

export default function SearchNotesCommand() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { showPreview, setShowPreview } = usePreviewToggle();
  const { data: notes, isLoading, revalidate } = usePromise(loadNotesWithContent);

  const terms = useMemo(() => parseQuery(query), [query]);
  const hits: SearchHit[] = useMemo(() => {
    if (!notes) {
      return [];
    }
    if (terms.length === 0) {
      // Nothing typed yet: show what you touched most recently.
      return notes.slice(0, RECENT_NOTES).map((note) => ({ note, titleMatch: false, matchCount: 0, matches: [] }));
    }
    return searchNotes(notes, query).slice(0, MAX_RESULTS);
  }, [notes, query, terms]);

  const openNote = async (notePath: string) => {
    try {
      await openNoteInObsidian(notePath);
      await closeMainWindow();
      await popToRoot();
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Failed to open note", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      searchBarPlaceholder="Search note contents… (use quotes for an exact phrase)"
      onSearchTextChange={setQuery}
      isShowingDetail={showPreview && hits.length > 0}
      onSelectionChange={setSelectedId}
    >
      {hits.map((hit) => {
        const { note } = hit;
        const isSelected = selectedId === note.id;
        return (
          <List.Item
            key={note.id}
            id={note.id}
            title={note.path.replace(/\.md$/, "")}
            icon={Icon.Document}
            accessories={
              hit.matchCount > 0 ? [{ text: `${hit.matchCount} ${hit.matchCount === 1 ? "match" : "matches"}` }] : hit.titleMatch ? [{ text: "title" }] : []
            }
            detail={
              showPreview && isSelected ? (
                <NoteDetail
                  note={note}
                  words={countWords(note.content)}
                  intro={
                    hit.matches.length > 0
                      ? [
                          `**${hit.matchCount} ${hit.matchCount === 1 ? "match" : "matches"}**`,
                          ...hit.matches.map((match) => `- *line ${match.line}:* ${highlightSnippet(match.text, terms)}`),
                          ...(hit.matchCount > hit.matches.length ? [`- *…and ${hit.matchCount - hit.matches.length} more*`] : []),
                        ].join("\n")
                      : undefined
                  }
                  markdown={renderPreviewMarkdown(note.content)}
                />
              ) : undefined
            }
            actions={
              <ActionPanel>
                <Action title="Open in Obsidian" icon={Icon.ArrowRight} onAction={() => openNote(note.path)} />
                <TogglePreviewAction showPreview={showPreview} onToggle={(show) => void setShowPreview(show)} />
                <Action.CopyToClipboard title="Copy Note Path" content={note.path} shortcut={{ modifiers: ["cmd"], key: "c" }} />
                <Action title="Reload Notes" icon={Icon.RotateClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        );
      })}
      <List.EmptyView
        title={terms.length > 0 ? "No matching notes" : "No notes found"}
        description={terms.length > 0 ? "Every word has to appear somewhere in the note." : "Check the Vault Folder preference."}
      />
    </List>
  );
}
