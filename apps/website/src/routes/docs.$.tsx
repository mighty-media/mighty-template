import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { staticFunctionMiddleware } from "@tanstack/start-static-server-functions";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import defaultComponents from "fumadocs-ui/mdx";
import { use } from "react";
import { Flow, FlowStep } from "../components/flow";
import { docs } from "../lib/docs";
import { seo, site } from "../lib/site";
import { source } from "../lib/source";

/** Runs at build time only: the result is stored as a static JSON file next to the pages. */
const describePage = createServerFn({ method: "GET" })
  .validator((slugs: string[]) => slugs)
  .middleware([staticFunctionMiddleware])
  .handler(async ({ data }) => {
    const page = source.getPage(data);
    if (!page) throw notFound();
    return {
      path: page.path,
      url: page.url,
      title: page.data.title ?? "",
      description: page.data.description ?? "",
      pageTree: await source.serializePageTree(source.getPageTree()),
    };
  });

const content = (path: string) => {
  const page = docs.client().getPage(path);
  if (!page) throw notFound();
  return page;
};

export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    const data = await describePage({ data: params._splat?.split("/").filter(Boolean) ?? [] });
    await content(data.path).preload();
    return data;
  },
  head: ({ loaderData }) =>
    loaderData
      ? seo(`${loaderData.title} · ${site.name}`, loaderData.description, loaderData.url)
      : {},
  component: Docs,
});

function Docs() {
  const page = useFumadocsLoader(Route.useLoaderData());
  const { toc, body: Body } = use(content(page.path).load());
  return (
    <DocsLayout tree={page.pageTree} nav={{ title: site.name }}>
      <DocsPage toc={toc}>
        <DocsTitle>{page.title}</DocsTitle>
        <DocsDescription>{page.description}</DocsDescription>
        <DocsBody>
          <Body components={{ ...defaultComponents, Flow, FlowStep }} />
        </DocsBody>
      </DocsPage>
    </DocsLayout>
  );
}
