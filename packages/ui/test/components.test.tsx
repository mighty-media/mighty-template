import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button, Card, cn, Input, LanguagePicker } from "../src/index.tsx";

const root = join(import.meta.dir, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const files = (pattern: string) =>
  [...new Glob(pattern).scanSync(root)].filter((path) => !path.includes("node_modules"));

type Element = ReactElement<{
  children?: ReactNode;
  onChange?: (event: { target: { value: string } }) => void;
}>;

/** The first element of a kind in what a component returns. */
function find(node: ReactNode, type: string): Element | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, type)).find(Boolean);
  if (!node || typeof node !== "object" || !("props" in node)) return undefined;
  const element = node as Element;
  return element.type === type ? element : find(element.props.children, type);
}

/** Radix is a second library of the same kind; the icons of other sets look different. */
const FORBIDDEN =
  /["'](?:radix-ui|@radix-ui\/|lucide|react-icons|@heroicons\/|@phosphor-icons\/|@fortawesome\/)/;

describe("one library for components and one for icons", () => {
  test("no source or manifest names Radix or another icon set", () => {
    const paths = ["apps", "packages"].flatMap((folder) => [
      ...files(`${folder}/*/src/**/*.{ts,tsx,css}`),
      ...files(`${folder}/*/package.json`),
    ]);
    expect(paths.length).toBeGreaterThan(10);
    expect(paths.filter((path) => FORBIDDEN.test(read(path)))).toEqual([]);
  });

  test("shadcn adds Base UI components with Tabler icons", () => {
    const config = JSON.parse(read("packages/ui/components.json"));
    expect(config.style).toStartWith("base-");
    expect(config.iconLibrary).toBe("tabler");
  });
});

/** Classes that stay on one side when a language is written from right to left. */
const ONE_SIDED =
  /(?<=["' :])-?(?:(?:ml|mr|pl|pr|left|right)-[\d[]|(?:border|rounded)-[lr]\b|text-(?:left|right)\b)/;

describe("right to left", () => {
  test("no screen or component uses a class that is bound to one side", () => {
    const paths = ["apps", "packages"].flatMap((folder) => files(`${folder}/*/src/**/*.tsx`));
    expect(paths.filter((path) => ONE_SIDED.test(read(path)))).toEqual([]);
  });

  test("the check knows both kinds", () => {
    expect(ONE_SIDED.test('"pl-4"')).toBe(true);
    expect(ONE_SIDED.test('"sm:text-left"')).toBe(true);
    expect(ONE_SIDED.test('"ps-4 text-start"')).toBe(false);
  });
});

/** Classes that cut text off. Only text written by people may be shortened. */
const CUTS_TEXT = /(?<=["' :])(?:truncate|text-ellipsis|line-clamp-\d|whitespace-nowrap)\b/;

describe("room for longer text", () => {
  test("no screen or component cuts text off", () => {
    const paths = ["apps", "packages"].flatMap((folder) => files(`${folder}/*/src/**/*.tsx`));
    expect(paths.filter((path) => CUTS_TEXT.test(read(path)))).toEqual([]);
  });

  test("the check knows the classes", () => {
    expect(CUTS_TEXT.test('"truncate"')).toBe(true);
    expect(CUTS_TEXT.test('"sm:line-clamp-2"')).toBe(true);
    expect(CUTS_TEXT.test('"text-wrap"')).toBe(false);
  });
});

describe("theme names", () => {
  const names = [
    "background",
    "foreground",
    "card",
    "card-foreground",
    "popover",
    "popover-foreground",
    "primary",
    "primary-foreground",
    "secondary",
    "secondary-foreground",
    "muted",
    "muted-foreground",
    "accent",
    "accent-foreground",
    "destructive",
    "destructive-foreground",
    "border",
    "input",
    "ring",
  ];

  test("every colour shadcn uses comes from a theme value", () => {
    const css = read("packages/ui/src/styles.css");
    const missing = names.filter((name) => !css.includes(`--color-${name}: var(--`));
    expect(missing).toEqual([]);
  });
});

describe("shared components", () => {
  test("a button does not submit a form unless asked to", () => {
    expect(renderToStaticMarkup(<Button>Go</Button>)).toContain('type="button"');
    expect(renderToStaticMarkup(<Button type="submit">Go</Button>)).toContain('type="submit"');
  });

  test("a caller's class wins over the default", () => {
    expect(cn("px-4 text-sm", "px-2")).toBe("text-sm px-2");
    const card = renderToStaticMarkup(<Card className="p-2" />);
    expect(card).toContain("p-2");
    expect(card).not.toContain("p-5");
  });

  test("the language list names every language in itself and reports the choice", () => {
    const chosen: string[] = [];
    const props = {
      languages: ["en", "de"],
      value: "de",
      label: "Language",
      onChange: (language: string) => chosen.push(language),
    };
    const html = renderToStaticMarkup(<LanguagePicker {...props} />);
    expect(html).toContain('<span class="sr-only">Language</span>');
    expect(html).toContain('<option value="en" lang="en">English</option>');
    expect(html).toContain('<option value="de" lang="de" selected="">Deutsch</option>');

    find(LanguagePicker(props), "select")?.props.onChange?.({ target: { value: "en" } });
    expect(chosen).toEqual(["en"]);
  });

  test("an input keeps its attributes", () => {
    expect(renderToStaticMarkup(<Input type="email" required />)).toContain('type="email"');
  });
});
