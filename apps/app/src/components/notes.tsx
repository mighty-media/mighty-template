import { decodeNote, encodeNote, NOTE_KIND } from "@repo/core";
import { Button } from "@repo/ui";
import { IconPlus } from "@tabler/icons-react";
import { useLocal } from "../lib/hooks";
import { getRuntime } from "../lib/runtime";
import { NoteEditor } from "./note-editor";

/** The user's private notes, optionally limited to one piece of public content. */
export function Notes({ anchor = null }: { anchor?: string | null }) {
  const notes = useLocal((r) => r.documents.list(NOTE_KIND));
  if (!notes) return <p className="text-muted">Loading your notes…</p>;

  const visible = notes
    .map((state) => ({ id: state.current.documentId, note: decodeNote(state.current.content) }))
    .filter(({ note }) => !anchor || note.ref === anchor);

  async function add() {
    const { documents } = await getRuntime();
    const empty = encodeNote({ title: "", body: "", ref: anchor });
    await documents.save(crypto.randomUUID(), NOTE_KIND, empty);
  }

  return (
    <div className="flex flex-col gap-4">
      <Button onClick={add} className="self-start">
        <IconPlus size={18} /> New note
      </Button>
      {visible.map(({ id, note }) => (
        <NoteEditor key={id} id={id} initial={note} />
      ))}
    </div>
  );
}
