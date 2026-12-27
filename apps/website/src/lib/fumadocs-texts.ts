import { m } from "../paraglide/messages";

/**
 * The texts of Fumadocs' own parts, under the keys it looks them up with: the English text,
 * followed by where it stands. A part it does not find stays English.
 */
export const fumadocsTexts = (): Record<string, string> => ({
  "Search(search dialog)": m.docs_search(),
  "Search(search trigger)": m.docs_search(),
  "Open Search(search trigger)(aria-label)": m.docs_search_open(),
  "Close Search(search dialog)(aria-label)": m.docs_search_close(),
  "No results found(search dialog)": m.docs_search_empty(),
  "Search failed(search dialog)": m.docs_search_failed(),
  "Search failed, showing results for {query}(search dialog)": m.docs_search_failed_for({
    query: "{query}",
  }),
  "On this page(table of contents)": m.docs_on_this_page(),
  "No Headings(table of contents)": m.docs_no_headings(),
  "Table of Contents(inline table of contents)": m.docs_contents(),
  "Next Page(pagination)": m.docs_next(),
  "Previous Page(pagination)": m.docs_previous(),
  "Open Sidebar(aria-label)": m.docs_sidebar_open(),
  "Open Sidebar(sidebar)(aria-label)": m.docs_sidebar_open(),
  "Close Sidebar(aria-label)": m.docs_sidebar_close(),
  "Close Sidebar(sidebar)(aria-label)": m.docs_sidebar_close(),
  "Collapse Sidebar(sidebar)(aria-label)": m.docs_sidebar_collapse(),
  "Show Sidebar(sidebar)": m.docs_sidebar_show(),
  "Hide Sidebar(sidebar)": m.docs_sidebar_hide(),
  "Toggle Menu(home layout header)(aria-label)": m.docs_menu(),
  "Copy Text(code block)(aria-label)": m.docs_copy(),
  "Copied Text(code block)(aria-label)": m.docs_copied(),
  "Copy Anchor Link(heading anchor)(aria-label)": m.docs_copy_link(),
  "Copied Anchor Link(heading anchor)(aria-label)": m.docs_copied_link(),
  "Copy Link(accordion)(aria-label)": m.docs_copy_link(),
  "Copied Link(accordion)(aria-label)": m.docs_copied_link(),
  "Skip to Content(skip link)": m.docs_skip(),
  "Theme(site menu)": m.docs_theme(),
  "Toggle Theme(theme switcher)(aria-label)": m.docs_theme(),
  "Light(theme switcher)(aria-label)": m.theme_light(),
  "Dark(theme switcher)(aria-label)": m.theme_dark(),
  "System(theme switcher)(aria-label)": m.theme_system(),
  "Page Not Found(404 not found page)": m.docs_not_found(),
  "The page you are looking for might have been removed, had its name changed, or is temporarily unavailable.(404 not found page)":
    m.docs_not_found_text(),
  "Back to Home(404 not found page)": m.docs_back_home(),
  "Choose a language(language switcher)": m.docs_choose_language(),
  "Language(language switcher)": m.language_label(),
  "Options(aria-label)": m.docs_options(),
});
