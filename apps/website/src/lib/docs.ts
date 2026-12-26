import { defineDocs } from "fumadocs-mdx/macro";

/** The content in `content/docs`. The browser only ever loads the compiled pages from here. */
export const docs = defineDocs({ dir: "content/docs" });
