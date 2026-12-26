import { loader } from "fumadocs-core/source";
import { docs } from "./docs";

/** Page tree and metadata. Server side only: used at build time for prerendering and search. */
export const source = loader({ source: docs.toFumadocsSource(), baseUrl: "/docs" });
