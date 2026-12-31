import { Card } from "@repo/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RichText } from "../components/rich-text";
import { config, seo } from "../lib/config";
import { m } from "../paraglide/messages";

export const Route = createFileRoute("/")({
  head: () => seo(config.name, m.app_description(), "/"),
  component: Home,
});

/** An empty start page on purpose: the first feature replaces it. */
function Home() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{config.name}</h1>
      <p className="text-muted-foreground">{m.app_description()}</p>
      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">{m.home_start_title()}</h2>
        <p>
          <RichText
            parts={m.home_start_text.parts()}
            tags={{
              link: (text) => (
                <Link to="/settings" className="font-semibold text-brand underline">
                  {text}
                </Link>
              ),
            }}
          />
        </p>
        <p>
          <a className="font-semibold text-brand underline" href={`${config.websiteUrl}/docs`}>
            {m.home_docs_link()}
          </a>
        </p>
      </Card>
    </div>
  );
}
