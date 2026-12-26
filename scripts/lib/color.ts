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

const mix = (hex: string, other: number, share: number) =>
  `#${channels(hex)
    .map((value) => Math.round(value + (other - value) * share))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;

/** Text on these backgrounds needs this contrast (WCAG AA). */
const AA = 4.5;
const STEP = 0.02;

/**
 * The closest shade of `color` that is readable on all backgrounds: darker for light ones, lighter
 * for dark ones.
 */
export function accessibleShade(color: string, backgrounds: readonly string[]): string {
  const towards = luminance(backgrounds[0] ?? "#ffffff") > 0.18 ? 0 : 255;
  for (let share = 0; share <= 1; share += STEP) {
    const shade = mix(color, towards, share);
    if (backgrounds.every((background) => contrast(shade, background) >= AA)) return shade;
  }
  return towards === 0 ? "#000000" : "#ffffff";
}
