import { Action, ActionPanel, Clipboard, Form, Toast, getSelectedText, showHUD, showToast } from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { NoteExistsError, createNote, createNoteAndOpen, getDefaultNewNoteFolder, getVaultFolders, sanitizeNoteTitle } from "./helpers/create-note";
import { openNoteInObsidian } from "./helpers/obsidian";

type FormValues = {
  title: string;
  folder: string;
  content: string;
  open: boolean;
};

// Form.Dropdown can't use an empty string as a value, so the vault root gets a sentinel.
const ROOT = "/";

async function loadFolders() {
  const [folders, defaultFolder] = await Promise.all([getVaultFolders(), getDefaultNewNoteFolder()]);
  return { folders, defaultFolder: folders.includes(defaultFolder) ? defaultFolder : ROOT };
}

export default function NewNoteCommand() {
  const { data, isLoading } = usePromise(loadFolders);

  const { handleSubmit, itemProps, setValue, values } = useForm<FormValues>({
    initialValues: { title: "", folder: ROOT, content: "", open: true },
    validation: {
      title: (value) => {
        if (!value || !sanitizeNoteTitle(value)) {
          return "Give the note a title.";
        }
      },
      folder: FormValidation.Required,
    },
    async onSubmit(form) {
      try {
        const note = { title: form.title, folder: form.folder === ROOT ? "" : form.folder, content: form.content };
        let notePath: string;
        if (form.open) {
          const toast = await showToast({ style: Toast.Style.Animated, title: "Creating note in Obsidian…" });
          try {
            notePath = await createNoteAndOpen(note);
          } finally {
            await toast.hide();
          }
        } else {
          notePath = await createNote(note);
        }
        await showHUD(`Created ${notePath}`);
      } catch (error) {
        if (error instanceof NoteExistsError) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Note already exists",
            message: error.notePath,
            primaryAction: { title: "Open Existing Note", onAction: () => openNoteInObsidian(error.notePath) },
          });
          return;
        }
        await showToast({ style: Toast.Style.Failure, title: "Couldn't create note", message: error instanceof Error ? error.message : String(error) });
      }
    },
  });

  // Quick capture: start with whatever text is selected in the frontmost app.
  useEffect(() => {
    getSelectedText()
      .then((text) => text && setValue("content", text))
      .catch(() => undefined); // nothing selected, or no accessibility access
  }, []);

  // Land on the folder Obsidian itself uses for new notes once the list has loaded.
  useEffect(() => {
    if (data) {
      setValue("folder", data.defaultFolder);
    }
  }, [data]);

  const safeTitle = sanitizeNoteTitle(values.title);

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="New Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Note" onSubmit={handleSubmit} />
          <Action
            title="Insert Clipboard"
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={async () => {
              const text = await Clipboard.readText();
              if (text) {
                setValue("content", values.content ? `${values.content}\n${text}` : text);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Title"
        placeholder="Note title"
        autoFocus
        info="Characters Obsidian doesn't allow in names are replaced or removed."
        {...itemProps.title}
      />
      {safeTitle && safeTitle !== values.title.trim() && <Form.Description title="Saved As" text={`${safeTitle}.md`} />}
      <Form.Dropdown title="Folder" {...itemProps.folder}>
        <Form.Dropdown.Item value={ROOT} title="Vault root" />
        {(data?.folders ?? []).map((folder) => (
          <Form.Dropdown.Item key={folder} value={folder} title={folder} />
        ))}
      </Form.Dropdown>
      <Form.TextArea title="Content" placeholder="Optional. Starts with your selected text, if any." enableMarkdown {...itemProps.content} />
      <Form.Checkbox label="Open in Obsidian after creating" {...itemProps.open} />
    </Form>
  );
}
