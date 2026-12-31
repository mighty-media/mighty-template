import { languageName } from "@repo/core";
import { cn, focusRing } from "@repo/ui/lib/utils";
import { IconLanguage } from "@tabler/icons-react";

/**
 * Chooses the language. A native list, so that it works with every keyboard and screen reader,
 * opens as the phone's own picker and needs no translation of its entries.
 */
export function LanguagePicker({
  languages,
  value,
  label,
  onChange,
  className,
}: {
  languages: readonly string[];
  value: string;
  /** What a screen reader calls the list, in the current language. */
  label: string;
  onChange: (language: string) => void;
  className?: string;
}) {
  return (
    <label className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <IconLanguage size={18} aria-hidden className="shrink-0 text-muted-foreground" />
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "min-h-10 min-w-0 rounded-lg border border-input bg-card ps-2 pe-1 text-sm text-foreground",
          focusRing,
        )}
      >
        {languages.map((code) => (
          <option key={code} value={code} lang={code}>
            {languageName(code)}
          </option>
        ))}
      </select>
    </label>
  );
}
