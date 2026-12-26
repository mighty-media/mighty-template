import { decodeNote, encodeNote, NOTE_KIND, type Note } from "@repo/core";
import { Button, Card, Input, Textarea } from "@repo/ui";
import { IconHistory, IconTrash } from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocal } from "../lib/hooks";
import { getRuntime } from "../lib/runtime";

/** A pause this long creates a version. One per keystroke would flood the history. */
const AUTOSAVE_MS = 1000;

export function NoteEditor({ id, initial }: { id: string; initial: Note }) {
  const state = useLocal((r) => r.documents.get(id), [id]);
  const history = useLocal((r) => r.documents.history(id), [id]);
  const [draft, setDraft] = useState(initial);
  const [showHistory, setShowHistory] = useState(false);
  const dirty = useRef<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Take over changes from sync, restore or another tab, unless the user is typing.
  const content = state?.current.content;
  useEffect(() => {
    if (content && !dirty.current) setDraft(decodeNote(content));
  }, [content]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const note = dirty.current;
    if (!note) return;
    dirty.current = null;
    const { documents } = await getRuntime();
    await documents.save(id, NOTE_KIND, encodeNote(note));
  }, [id]);

  // Save what is left when the editor closes or the app goes to the background.
  useEffect(() => {
    const onHide = () => void flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  function edit(patch: Partial<Note>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    dirty.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_MS);
  }

  return (
    <Card className="flex flex-col gap-3">
      {!!state?.conflicts.length && (
        <p role="status" className="text-sm text-brand">
          There is a second version from another device. It is kept in the history.
        </p>
      )}
      <Input
        aria-label="Title"
        placeholder="Title"
        value={draft.title}
        onChange={(e) => edit({ title: e.target.value })}
        onBlur={flush}
      />
      <Textarea
        aria-label="Note"
        placeholder="Write a note"
        value={draft.body}
        onChange={(e) => edit({ body: e.target.value })}
        onBlur={flush}
      />
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setShowHistory(!showHistory)}>
          <IconHistory size={18} /> History
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            await flush();
            await (await getRuntime()).documents.remove(id);
          }}
        >
          <IconTrash size={18} /> Delete
        </Button>
      </div>
      {showHistory && (
        <ul className="divide-y divide-line text-sm">
          {history?.map((version) => (
            <li key={version.id} className="flex items-center justify-between gap-3 py-2">
              <span className="truncate">
                {new Date(version.createdAt).toLocaleString()} ·{" "}
                {decodeNote(version.content).body || "empty"}
              </span>
              <Button
                variant="secondary"
                onClick={async () => {
                  await flush();
                  await (await getRuntime()).documents.restore(version.id);
                }}
              >
                Restore
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
