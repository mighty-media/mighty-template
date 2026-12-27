import {
  decodeProfile,
  encodeProfile,
  MAX_NAME_LENGTH,
  PROFILE_ID,
  PROFILE_KIND,
} from "@repo/core";
import { Button, Card, Input } from "@repo/ui";
import { type FormEvent, useEffect, useState } from "react";
import { useLocal } from "../lib/hooks";
import { getRuntime } from "../lib/runtime";

/** The smallest example of synced data: a name, kept on the device and with the account. */
export function ProfileSettings() {
  const saved = useLocal(async (r) => {
    const state = await r.documents.get(PROFILE_ID);
    return state ? decodeProfile(state.current.content).name : "";
  });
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
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">Profile</h2>
      <form onSubmit={save} className="flex gap-2">
        <Input
          aria-label="Your name"
          placeholder="Your name"
          autoComplete="name"
          maxLength={MAX_NAME_LENGTH}
          value={draft ?? saved}
          onChange={(event) => {
            setDraft(event.target.value);
            setIsSaved(false);
          }}
        />
        <Button type="submit">Save</Button>
      </form>
      <p role="status" className="text-sm text-muted-foreground">
        {isSaved && "Saved"}
      </p>
    </Card>
  );
}
