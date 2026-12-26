import { Scene } from "@repo/three";
import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import { lazy, Suspense } from "react";
import { seo, site } from "../lib/site";

// Loaded only when the scene renders, together with three.js.
const Shape = lazy(() => import("../shape"));

export const Route = createFileRoute("/")({
  head: () => seo(site.name, "{{One sentence that says what the product does}}", "/"),
  component: Home,
});

function Home() {
  return (
    <HomeLayout nav={{ title: site.name }} links={[{ text: "Docs", url: "/docs" }]}>
      <main className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-16 text-center">
        <Scene
          className="h-56 w-full"
          fallback={<img src="/icon.svg" alt="" className="mx-auto h-40" />}
        >
          <Suspense fallback={null}>
            <Shape color={site.brandColor} />
          </Suspense>
        </Scene>
        <h1 className="text-4xl font-semibold">{site.name}</h1>
        <p className="text-fd-muted-foreground">
          {"{{One sentence that says what the product does}}"}
        </p>
        <div className="flex gap-3">
          <a className="rounded-lg bg-brand px-4 py-2 font-semibold text-white" href={site.appUrl}>
            Open the app
          </a>
          <Link
            to="/docs/$"
            params={{ _splat: "" }}
            className="rounded-lg border px-4 py-2 font-semibold"
          >
            Read the docs
          </Link>
        </div>
      </main>
    </HomeLayout>
  );
}
