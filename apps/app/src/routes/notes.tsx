import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { Notes } from "../components/notes";
import { seo } from "../lib/config";

export const Route = createFileRoute("/notes")({
  head: () => seo("Notes", "Your private notes.", "/notes"),
  component: () => (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Notes</h1>
      <ClientOnly>
        <Notes />
      </ClientOnly>
    </>
  ),
});
