/** Renders pages in the language of their address, for the development server and the build. */
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { paraglideMiddleware } from "./paraglide/server";

export default createServerEntry({
  // The request stays as it came: the router removes the language prefix itself.
  fetch: (request) => paraglideMiddleware(request, () => handler.fetch(request)),
});
