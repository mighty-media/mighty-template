import { WorkerScene } from "@repo/three";
import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import { seo, site } from "../lib/site";
import { m } from "../paraglide/messages";

const createShape = () =>
  new Worker(new URL("../shape.worker.ts", import.meta.url), { type: "module" });
const shapeOptions = { color: site.brandColor };

export const Route = createFileRoute("/")({
  head: () => seo(site.name, m.site_description(), "/"),
  component: Home,
});

function Home() {
  return (
    <HomeLayout nav={{ title: site.name }} links={[{ text: m.site_docs(), url: "/docs" }]}>
      {/* As wide as the screen at most, also when somebody reads with very large text. */}
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 px-4 py-16 text-center">
        <WorkerScene
          createWorker={createShape}
          options={shapeOptions}
          className="h-56 w-full"
          fallback={<img src="/icon.svg" alt="" className="mx-auto h-40" />}
        />
        <h1 className="max-w-full text-4xl font-semibold wrap-anywhere">{site.name}</h1>
        <p className="text-fd-muted-foreground">{m.site_description()}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <a
            className="rounded-lg bg-brand px-4 py-2 font-semibold text-on-brand"
            href={site.appUrl}
          >
            {m.site_open_app()}
          </a>
          <Link
            to="/docs/$"
            params={{ _splat: "" }}
            className="rounded-lg border px-4 py-2 font-semibold"
          >
            {m.site_read_docs()}
          </Link>
        </div>
      </div>
    </HomeLayout>
  );
}
