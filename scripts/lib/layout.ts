/**
 * What a page must hold up to in every language, for the browser tests of the app and the
 * website. Without a dependency on the test runner: anything that can run code in a page does.
 */
interface Page {
  evaluate<Result, Argument>(
    run: (argument: Argument) => Result,
    argument: Argument,
  ): Promise<Result>;
}

/**
 * What leaves the screen, what is cut off or sticks out of its box, what is squeezed into a narrow
 * column of single letters and whether the page scrolls sideways. Words are measured one by one,
 * so that icons with negative margins and spaces at the end of a line do not count. Boxes that
 * scroll, such as tables and code, may be wider inside, and an ellipsis is a deliberate cut.
 */
export const misfits = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    const found = new Set<string>();
    if (document.documentElement.scrollWidth > screen) found.add("the page scrolls sideways");
    const overflow = (element: Element, axis: "overflowX" | "overflowY") =>
      getComputedStyle(element)[axis];
    const scrolls = (element: Element | null): boolean =>
      !!element &&
      element !== document.body &&
      (["auto", "scroll"].includes(overflow(element, "overflowX")) ||
        scrolls(element.parentElement));
    /** Not on the screen on purpose: for screen readers only, closed or switched off. */
    const hidden = (element: Element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width <= 1 ||
        box.height <= 1 ||
        getComputedStyle(element).visibility === "hidden" ||
        !!element.closest("[aria-hidden=true], [inert], svg")
      );
    };

    for (const element of document.querySelectorAll("body *")) {
      if (hidden(element) || scrolls(element.parentElement)) continue;
      const box = element.getBoundingClientRect();
      if (box.right > screen + 1 || box.left < -1) {
        found.add(`leaves the screen: ${element.tagName} "${element.textContent?.slice(0, 40)}"`);
      }
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    /** The text of each box and where it is drawn, to judge its lines as a whole. */
    const boxes = new Map<Element, { text: string; rects: DOMRect[] }>();
    while (walker.nextNode()) {
      const text = walker.currentNode;
      // The box the words should stay in: the nearest element that is not part of a line.
      let box = text.parentElement;
      while (box && getComputedStyle(box).display === "inline") box = box.parentElement;
      if (!box || hidden(box) || box.closest("script, style, option, select")) continue;
      // Everything around it that would cut the words off.
      const limits: { element: Element; x: boolean; y: boolean }[] = [
        { element: box, x: true, y: false },
      ];
      let deliberate = false;
      for (let up: Element | null = box; up && up !== document.body; up = up.parentElement) {
        const x = ["hidden", "clip"].includes(overflow(up, "overflowX"));
        const y = ["hidden", "clip"].includes(overflow(up, "overflowY"));
        if (x || y) limits.push({ element: up, x, y });
        // An ellipsis shortens on purpose; our own components use none.
        deliberate ||= getComputedStyle(up).textOverflow === "ellipsis";
        if (["auto", "scroll"].includes(overflow(up, "overflowX"))) break;
      }
      if (deliberate) continue;
      range.selectNodeContents(text);
      const drawn = boxes.get(box) ?? { text: "", rects: [] };
      drawn.text += text.textContent ?? "";
      drawn.rects.push(...range.getClientRects());
      boxes.set(box, drawn);
      for (const word of (text.textContent ?? "").matchAll(/\S+/g)) {
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        for (const rect of range.getClientRects()) {
          for (const { element, x, y } of limits) {
            const edge = element.getBoundingClientRect();
            const out =
              (x && (rect.right > edge.right + 1 || rect.left < edge.left - 1)) ||
              (y && (rect.bottom > edge.bottom + 1 || rect.top < edge.top - 1));
            if (out && !scrolls(element)) found.add(`cut off or sticking out: "${word[0]}"`);
          }
        }
      }
    }

    // Three lines and more, none wider than a few letters: a row left the text no room. Whole
    // lines count: words between code or links may wrap into short pieces in a wide box.
    for (const [box, { text, rects }] of boxes) {
      const lines: { top: number; bottom: number; left: number; right: number }[] = [];
      for (const { top, bottom, left, right } of rects) {
        const middle = (top + bottom) / 2;
        const line = lines.find((line) => middle > line.top && middle < line.bottom);
        if (!line) lines.push({ top, bottom, left, right });
        else
          Object.assign(line, {
            left: Math.min(line.left, left),
            right: Math.max(line.right, right),
          });
      }
      const narrow = 2.5 * Number.parseFloat(getComputedStyle(box).fontSize);
      if (lines.length >= 3 && lines.every((line) => line.right - line.left < narrow)) {
        found.add(`squeezed into a column: "${text.slice(0, 40)}"`);
      }
    }
    return [...found];
  }, undefined);

/**
 * Text that no translation reached: in the test language `en-XA` every translated letter carries
 * an accent, so plain words were written into a component. `allowed` are names and the like.
 */
export const untranslated = (page: Page, allowed: readonly string[]): Promise<string[]> =>
  page.evaluate((names) => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement;
      // Text that keeps its own language, such as an untranslated page or a list of languages.
      if (element?.closest("script, style, option, [lang]:not(html)")) continue;
      texts.push(walker.currentNode.textContent ?? "");
    }
    for (const element of document.querySelectorAll("[aria-label], [placeholder], [title]")) {
      for (const attribute of ["aria-label", "placeholder", "title"]) {
        texts.push(element.getAttribute(attribute) ?? "");
      }
    }
    const description = document.querySelector("meta[name=description]");
    texts.push(document.title, description?.getAttribute("content") ?? "");
    return texts.filter((text) =>
      /[a-z]{2}/i.test(names.reduce((rest, name) => rest.replaceAll(name, ""), text)),
    );
  }, allowed);
