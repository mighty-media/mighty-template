export type Theme = "system" | "light" | "dark";

const KEY = "theme";

export const readTheme = (): Theme => (localStorage.getItem(KEY) as Theme | null) ?? "system";

/** localStorage rather than SQLite, because it must be readable before the first paint. */
export function applyTheme(theme: Theme): void {
  localStorage.setItem(KEY, theme);
  const dark =
    theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Inlined into `<head>` to avoid a flash of the wrong theme. */
export const themeScript = `(function(){var t=localStorage.getItem("${KEY}");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")})()`;
