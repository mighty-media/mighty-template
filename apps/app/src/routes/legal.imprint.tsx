import { createFileRoute } from "@tanstack/react-router";
import { seo } from "../lib/config";
import { m } from "../paraglide/messages";

export const Route = createFileRoute("/legal/imprint")({
  head: () => seo(m.imprint_title(), m.imprint_description(), "/legal/imprint"),
  component: () => (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">{m.imprint_title()}</h1>
      <p dir="auto">{"{{name}}"}</p>
      <p dir="auto">{"{{address}}"}</p>
      <p dir="auto">{"{{email}}"}</p>
    </div>
  ),
});
