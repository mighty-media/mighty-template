import { createFileRoute } from "@tanstack/react-router";
import { seo } from "../lib/config";

export const Route = createFileRoute("/legal/imprint")({
  head: () => seo("Imprint", "Who is responsible for this app.", "/legal/imprint"),
  component: () => (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">Imprint</h1>
      <p>{"{{name}}"}</p>
      <p>{"{{address}}"}</p>
      <p>{"{{email}}"}</p>
    </div>
  ),
});
