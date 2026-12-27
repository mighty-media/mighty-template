import { createFileRoute } from "@tanstack/react-router";
import { seo } from "../lib/config";
import { m } from "../paraglide/messages";

export const Route = createFileRoute("/legal/privacy")({
  head: () => seo(m.privacy_title(), m.privacy_description(), "/legal/privacy"),
  component: () => (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">{m.privacy_title()}</h1>
      <p className="text-muted-foreground">{m.privacy_note()}</p>
      <p>{m.privacy_controller({ contact: "{{name, address, contact}}" })}</p>
      <p>{m.privacy_device()}</p>
      <p>{m.privacy_server()}</p>
      <p>{m.privacy_no_tracking()}</p>
      <p>{m.privacy_delete()}</p>
    </div>
  ),
});
