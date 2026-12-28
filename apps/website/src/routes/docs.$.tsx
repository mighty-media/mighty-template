import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { staticFunctionMiddleware } from "@tanstack/start-static-server-functions";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import defaultComponents from "fumadocs-ui/mdx";
import { use } from "react";
import { docs } from "../lib/docs";
import { seo, site } from "../lib/site";
import { source, translationsOf } from "../lib/source";
import { baseLocale, getLocale, getTextDirection, isLocale } from "../paraglide/runtime";

/** Runs at build time only: the result is stored as a static JSON file next to the pages. */
const describePage = createServerFn({ method: "GET" })
  .validator((input: { slugs: string[]; locale: string }) => input)
  .middleware([staticFunctionMiddleware])
  .handler(async ({ data: { slugs, locale } }) => {
    const language = isLocale(locale) ? locale : baseLocale;
    const page = source.getPage(slugs, language);
    if (!page) throw notFound();
    return {
      path: page.path,
      url: page.url,
      title: page.data.title ?? "",
      description: page.data.description ?? "",
      pageTree: await source.serializePageTree(source.getPageTree(language)),
      translations: translationsOf(slugs),
    };
  });

const content = (path: string) => {
  const page = docs.client().getPage(path);
  if (!page) throw notFound();
  return page;
};

export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    const slugs = params._splat?.split("/").filter(Boolean) ?? [];
    const data = await describePage({ data: { slugs, locale: getLocale() } });
    await content(data.path).preload();
    return data;
  },
  head: ({ loaderData }) =>
    loaderData
      ? seo(
          `${loaderData.title} · ${site.name}`,
          loaderData.description,
          loaderData.url,
          loaderData.translations,
        )
      : {},
  component: Docs,
});

function Docs() {
  const data = Route.useLoaderData();
  const page = useFumadocsLoader(data);
  const { toc, body: Body } = use(content(page.path).load());
  // Text that is not translated keeps its own language and direction.
  const original = data.translations.includes(getLocale())
    ? undefined
    : { lang: baseLocale, dir: getTextDirection(baseLocale) };
  const headings = original
    ? toc.map((item) => ({ ...item, title: <span {...original}>{item.title}</span> }))
    : toc;
  return (
    <DocsLayout tree={page.pageTree} nav={{ title: site.name }}>
      <DocsPage toc={headings}>
        <DocsTitle {...original}>{page.title}</DocsTitle>
        <DocsDescription {...original}>{page.description}</DocsDescription>
        <DocsBody {...original}>
          <Body components={defaultComponents} />
        </DocsBody>
      </DocsPage>
    </DocsLayout>
  );
}
