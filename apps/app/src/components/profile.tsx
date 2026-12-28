import {
  decodeProfile,
  encodeProfile,
  MAX_NAME_LENGTH,
  PROFILE_ID,
  PROFILE_KIND,
} from "@repo/core";
import { Button, Card, Input } from "@repo/ui";
import { type FormEvent, useEffect, useId, useState } from "react";
import { useLocal } from "../lib/hooks";
import { getRuntime } from "../lib/runtime";
import { m } from "../paraglide/messages";

/** The smallest example of synced data: a name, kept on the device and with the account. */
export function ProfileSettings() {
  const saved = useLocal(async (r) => {
    const state = await r.documents.get(PROFILE_ID);
    return state ? decodeProfile(state.current.content).name : "";
  });
  const nameId = useId();
  // What is being typed. `null` shows the saved name, also when another device changes it.
  const [draft, setDraft] = useState<string | null>(null);
  // Writing takes a moment: people (and tests) see when it is safe to leave.
  const [isSaved, setIsSaved] = useState(false);
  useEffect(() => {
    if (draft === saved) setDraft(null);
  }, [draft, saved]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft === null) return;
    const { documents } = await getRuntime();
    await documents.save(PROFILE_ID, PROFILE_KIND, encodeProfile({ name: draft.trim() }));
    setDraft((typed) => typed?.trim() ?? null);
    setIsSaved(true);
  }

  if (saved === undefined) return null;
  const name = draft ?? saved;
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{m.profile_title()}</h2>
      <form onSubmit={save} className="flex flex-wrap items-end gap-2">
        {/* A label above the field: a long one wraps, a placeholder would be cut off. */}
        <label htmlFor={nameId} className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-sm">
          {m.profile_name_label()}
          <Input
            id={nameId}
            autoComplete="name"
            maxLength={MAX_NAME_LENGTH}
            // A name keeps its own direction.
            dir={name ? "auto" : undefined}
            value={name}
            onChange={(event) => {
              setDraft(event.target.value);
              setIsSaved(false);
            }}
          />
        </label>
        <Button type="submit">{m.profile_save()}</Button>
      </form>
      <p role="status" className="text-sm text-muted-foreground">
        {isSaved && m.profile_saved()}
      </p>
    </Card>
  );
}
