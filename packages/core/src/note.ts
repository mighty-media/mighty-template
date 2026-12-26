export interface Note {
  readonly title: string;
  readonly body: string;
  /** Optional anchor to public content, for example `genesis/1`. */
  readonly ref: string | null;
}

export const NOTE_KIND = "note";
/** Keeps one version small enough for a single Appwrite row. */
export const MAX_NOTE_LENGTH = 100_000;

export function encodeNote(note: Note): string {
  if (note.title.length + note.body.length > MAX_NOTE_LENGTH) {
    throw new RangeError(`A note is limited to ${MAX_NOTE_LENGTH} characters`);
  }
  return JSON.stringify({ title: note.title, body: note.body, ref: note.ref });
}

/** Tolerant on purpose: synced rows may come from an older or newer app version. */
export function decodeNote(content: string): Note {
  let raw: Partial<Record<keyof Note, unknown>> = {};
  try {
    raw = JSON.parse(content) ?? {};
  } catch {
    // Unreadable content is shown as an empty note; the raw version stays in history.
  }
  return {
    title: typeof raw.title === "string" ? raw.title : "",
    body: typeof raw.body === "string" ? raw.body : "",
    ref: typeof raw.ref === "string" ? raw.ref : null,
  };
}
