/** WCAG 2.2 contrast, so that every brand color stays readable. */

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = channels(hex).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(first: string, second: string): number {
  const [light = 0, dark = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const toHex = (values: readonly number[]) =>
  `#${values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

const mix = (hex: string, other: number, share: number) =>
  toHex(channels(hex).map((value) => value + (other - value) * share));

/** `color` painted with `share` opacity over `background`. */
export function blend(color: string, background: string, share: number): string {
  const under = channels(background);
  return toHex(channels(color).map((value, i) => (under[i] ?? 0) * (1 - share) + value * share));
}

/** Text on these backgrounds needs this contrast (WCAG AA). */
const AA = 4.5;
const STEP = 0.02;
/** Highlighted menu entries write the brand color on a light tint of itself. */
const TINT = 0.1;

/**
 * The closest shade of `color` that is readable on all backgrounds and on its own tint over them:
 * darker for light backgrounds, lighter for dark ones.
 */
export function accessibleShade(color: string, backgrounds: readonly string[]): string {
  const towards = luminance(backgrounds[0] ?? "#ffffff") > 0.18 ? 0 : 255;
  for (let share = 0; share <= 1; share += STEP) {
    const shade = mix(color, towards, share);
    const readable = (background: string) =>
      contrast(shade, background) >= AA && contrast(shade, blend(shade, background, TINT)) >= AA;
    if (backgrounds.every(readable)) return shade;
  }
  return towards === 0 ? "#000000" : "#ffffff";
}
