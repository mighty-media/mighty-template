import { type NotificationPermissionState, notifications } from "@repo/platform";
import { Button, Card, Input } from "@repo/ui";
import { applyTheme, readTheme, type Theme } from "@repo/ui/theme";
import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { ProfileSettings } from "../components/profile";
import { seo } from "../lib/config";
import { useLocal } from "../lib/hooks";
import { getRuntime } from "../lib/runtime";

export const Route = createFileRoute("/settings")({
  head: () => seo("Settings", "Profile, appearance, notifications and account.", "/settings"),
  component: () => (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <ClientOnly>
        <ProfileSettings />
        <Appearance />
        <NotificationSettings />
        <AccountSettings />
      </ClientOnly>
    </div>
  ),
});

function Appearance() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  return (
    <Card>
      <h2 className="mb-3 font-semibold">Appearance</h2>
      <div className="flex flex-wrap gap-2">
        {(["system", "light", "dark"] as const).map((option) => (
          <Button
            key={option}
            variant={theme === option ? "primary" : "secondary"}
            aria-pressed={theme === option}
            onClick={() => {
              applyTheme(option);
              setTheme(option);
            }}
          >
            {option}
          </Button>
        ))}
      </div>
    </Card>
  );
}

function NotificationSettings() {
  const [permission, setPermission] = useState<NotificationPermissionState>();
  useEffect(() => {
    void notifications().permission().then(setPermission);
  }, []);

  return (
    <Card>
      <h2 className="mb-3 font-semibold">Notifications</h2>
      {permission === "granted" ? (
        <Button onClick={() => notifications().show("It works", "This is a local notification.")}>
          Send a test
        </Button>
      ) : permission === "unsupported" ? (
        <p className="text-muted-foreground">This device does not support notifications.</p>
      ) : (
        <Button onClick={async () => setPermission(await notifications().request())}>
          Allow notifications
        </Button>
      )}
      {permission === "denied" && (
        <p className="mt-2 text-sm text-muted-foreground">
          Allow them in your system or browser settings.
        </p>
      )}
    </Card>
  );
}

function AccountSettings() {
  const info = useLocal(async (r) => ({
    user: r.user(),
    backend: r.backend,
    persistent: await r.persistent(),
  }));
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const attempt = (action: () => Promise<unknown>) => async () => {
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const register =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "register";
    void attempt(async () =>
      (await getRuntime()).signIn(
        String(form.get("email")),
        String(form.get("password")),
        register,
      ),
    )();
  }

  if (!info) return null;
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">Account and storage</h2>
      <p className="text-sm text-muted-foreground">
        {info.persistent
          ? "Your data is stored on this device."
          : "This browser keeps data only until you close it."}
      </p>
      {!info.backend ? (
        <p className="text-sm text-muted-foreground">
          No backend is configured, so nothing leaves the device.
        </p>
      ) : info.user ? (
        <>
          <p>Signed in as {info.user.email}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={attempt(async () => (await getRuntime()).signOut())}
            >
              Sign out
            </Button>
            <Button
              variant="ghost"
              onClick={
                confirming
                  ? attempt(async () => (await getRuntime()).deleteAccount())
                  : () => setConfirming(true)
              }
            >
              {confirming ? "Really delete everything" : "Delete account"}
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <Input name="email" type="email" required placeholder="Email" autoComplete="email" />
          <Input
            name="password"
            type="password"
            required
            minLength={8}
            placeholder="Password"
            autoComplete="current-password"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Sign in</Button>
            <Button type="submit" variant="secondary" value="register">
              Create account
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-brand">
          {error}
        </p>
      )}
    </Card>
  );
}
