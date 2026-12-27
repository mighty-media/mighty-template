import { createFileRoute } from "@tanstack/react-router";
import { seo } from "../lib/config";

export const Route = createFileRoute("/legal/privacy")({
  head: () => seo("Privacy", "How this app treats your data.", "/legal/privacy"),
  component: () => (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <p className="text-muted-foreground">
        Template. Complete it and have it checked before you publish.
      </p>
      <p>Controller: {"{{name, address, contact}}"}</p>
      <p>Stored on your device: your profile, its history and your settings.</p>
      <p>Stored on our server after sign-in: email address and your profile. Purpose: sync.</p>
      <p>No tracking, no advertising, no third-party fonts or scripts.</p>
      <p>You can delete your account and all data in the settings.</p>
    </div>
  ),
});
