import { Card } from "@repo/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { config, seo } from "../lib/config";

const DESCRIPTION = "{{One sentence that says what the app does}}";

export const Route = createFileRoute("/")({
  head: () => seo(config.name, DESCRIPTION, "/"),
  component: Home,
});

/** An empty start page on purpose: the first feature replaces it. */
function Home() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{config.name}</h1>
      <p className="text-muted-foreground">{DESCRIPTION}</p>
      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">Your app starts here</h2>
        <p>
          Accounts, offline storage and sync already work. Try them in the{" "}
          <Link to="/settings" className="font-semibold text-brand underline">
            settings
          </Link>
          .
        </p>
        <p>
          <a className="font-semibold text-brand underline" href={`${config.websiteUrl}/docs`}>
            Read how to build your first feature
          </a>
        </p>
      </Card>
    </div>
  );
}
