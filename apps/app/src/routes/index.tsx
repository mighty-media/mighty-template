import { Card } from "@repo/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { seo } from "../lib/config";
import { loadChapterList } from "../lib/content";

export const Route = createFileRoute("/")({
  loader: () => loadChapterList(),
  head: () => seo("Read", "Public content with your private notes, online and offline.", "/"),
  component: Home,
});

function Home() {
  const chapters = Route.useLoaderData();
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Read</h1>
      <Card>
        <ul className="flex flex-col gap-2">
          {chapters.map((c) => (
            <li key={`${c.book}/${c.number}`}>
              <Link
                to="/read/$book/$chapter"
                params={{ book: c.book, chapter: String(c.number) }}
                className="font-semibold text-brand"
              >
                {c.title}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
