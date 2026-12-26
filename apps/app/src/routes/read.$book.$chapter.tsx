import { ClientOnly, createFileRoute, notFound } from "@tanstack/react-router";
import { Notes } from "../components/notes";
import { seo } from "../lib/config";
import { loadChapter } from "../lib/content";

export const Route = createFileRoute("/read/$book/$chapter")({
  loader: async ({ params }) => {
    const chapter = await loadChapter(params.book, Number(params.chapter));
    if (!chapter) throw notFound();
    return chapter;
  },
  head: ({ loaderData, params }) =>
    loaderData
      ? seo(
          loaderData.title,
          loaderData.verses[0] ?? loaderData.title,
          `/read/${params.book}/${params.chapter}`,
        )
      : {},
  component: ChapterPage,
});

function ChapterPage() {
  const chapter = Route.useLoaderData();
  const anchor = `${chapter.book}/${chapter.number}`;
  return (
    <article className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{chapter.title}</h1>
      <ol className="list-decimal space-y-2 pl-6 text-lg leading-relaxed">
        {chapter.verses.map((verse) => (
          <li key={verse}>{verse}</li>
        ))}
      </ol>
      <h2 className="text-lg font-semibold">Your notes</h2>
      {/* Private data only exists on the device, so the server never renders it. */}
      <ClientOnly fallback={<p className="text-muted">Loading your notes…</p>}>
        <Notes key={anchor} anchor={anchor} />
      </ClientOnly>
    </article>
  );
}
