import { applyMdxPreset } from "fumadocs-mdx/config";
import { defineDocs } from "fumadocs-mdx/macro";

/** The content in `content/docs`. The browser only ever loads the compiled pages from here. */
export const docs = defineDocs({
  dir: "content/docs",
  docs: {
    // The default code themes miss WCAG AA contrast for comments.
    mdxOptions: applyMdxPreset({
      rehypeCodeOptions: {
        themes: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
      },
    }),
  },
});
