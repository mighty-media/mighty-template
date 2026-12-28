import { isolate } from "@repo/core";
import { AccountError, type AccountErrorCode } from "@repo/data";
import { type NotificationPermissionState, notifications } from "@repo/platform";
import { Button, Card, Input } from "@repo/ui";
import { applyTheme, readTheme, type Theme } from "@repo/ui/theme";
import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useEffect, useId, useState } from "react";
import { ProfileSettings } from "../components/profile";
import { seo } from "../lib/config";
import { useLocal } from "../lib/hooks";
import { getRuntime } from "../lib/runtime";
import { m } from "../paraglide/messages";

export const Route = createFileRoute("/settings")({
  head: () => seo(m.settings_title(), m.settings_description(), "/settings"),
  component: () => (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{m.settings_title()}</h1>
      <ClientOnly>
        <ProfileSettings />
        <Appearance />
        <NotificationSettings />
        <AccountSettings />
      </ClientOnly>
    </div>
  ),
});

const THEME_NAMES: Record<Theme, () => string> = {
  system: m.theme_system,
  light: m.theme_light,
  dark: m.theme_dark,
};

/** Why the account action failed, in the visitor's language. */
function accountErrorText(code: AccountErrorCode): string {
  switch (code) {
    case "credentials":
      return m.error_credentials();
    case "exists":
      return m.error_account_exists();
    case "rate_limit":
      return m.error_rate_limit();
    case "offline":
      return m.error_offline();
    case "unknown":
      return m.error_unknown();
  }
}

function Appearance() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  return (
    <Card>
      <h2 className="mb-3 font-semibold">{m.appearance_title()}</h2>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(THEME_NAMES) as Theme[]).map((option) => (
          <Button
            key={option}
            variant={theme === option ? "primary" : "secondary"}
            aria-pressed={theme === option}
            onClick={() => {
              applyTheme(option);
              setTheme(option);
            }}
          >
            {THEME_NAMES[option]()}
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
      <h2 className="mb-3 font-semibold">{m.notifications_title()}</h2>
      {permission === "granted" ? (
        <Button
          onClick={() =>
            notifications().show(m.notification_test_title(), m.notification_test_body())
          }
        >
          {m.notifications_send_test()}
        </Button>
      ) : permission === "unsupported" ? (
        <p className="text-muted-foreground">{m.notifications_unsupported()}</p>
      ) : (
        <Button onClick={async () => setPermission(await notifications().request())}>
          {m.notifications_allow()}
        </Button>
      )}
      {permission === "denied" && (
        <p className="mt-2 text-sm text-muted-foreground">{m.notifications_denied()}</p>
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
  const [error, setError] = useState<AccountErrorCode>();
  const [confirming, setConfirming] = useState(false);
  const emailId = useId();
  const passwordId = useId();

  const attempt = (action: () => Promise<unknown>) => async () => {
    setError(undefined);
    try {
      await action();
    } catch (e) {
      // The technical cause stays in the console for developers.
      console.warn(e);
      setError(e instanceof AccountError ? e.code : "unknown");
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
      <h2 className="font-semibold">{m.account_title()}</h2>
      <p className="text-sm text-muted-foreground">
        {info.persistent ? m.storage_persistent() : m.storage_temporary()}
      </p>
      {!info.backend ? (
        <p className="text-sm text-muted-foreground">{m.account_no_backend()}</p>
      ) : info.user ? (
        <>
          <p>{m.account_signed_in({ email: isolate(info.user.email) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={attempt(async () => (await getRuntime()).signOut())}
            >
              {m.account_sign_out()}
            </Button>
            <Button
              variant="ghost"
              onClick={
                confirming
                  ? attempt(async () => (await getRuntime()).deleteAccount())
                  : () => setConfirming(true)
              }
            >
              {confirming ? m.account_delete_confirm() : m.account_delete()}
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-2">
          {/* Labels above the fields: a long one wraps, a placeholder would be cut off. */}
          <label htmlFor={emailId} className="flex flex-col gap-1 text-sm">
            {m.field_email()}
            <Input id={emailId} name="email" type="email" required autoComplete="email" />
          </label>
          <label htmlFor={passwordId} className="flex flex-col gap-1 text-sm">
            {m.field_password()}
            <Input
              id={passwordId}
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{m.sign_in()}</Button>
            <Button type="submit" variant="secondary" value="register">
              {m.create_account()}
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-brand">
          {accountErrorText(error)}
        </p>
      )}
    </Card>
  );
}
