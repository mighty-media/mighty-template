# Review rules

Judge every change against these rules. AGENTS.md and VALUES.md apply too.

1. Values: love, faith and hope. No dark patterns, addictive mechanics or misleading texts. AI
   content is labelled. Bible texts only from licensed sources with a reference, never generated.
2. Correctness: bugs, races, data loss, broken offline behaviour or sync.
3. Security by design: hostile input and networks are assumed; least access and deny by default;
   the server takes the user only from `x-appwrite-user-id` and scopes every query to it; input is
   checked and bounded at the border; no secrets in code or `VITE_*` variables; no new headers,
   permissions, ports or origins without a reason.
4. Privacy: collect only what a feature needs, no third-party requests from the UI, no personal
   data in logs or analytics.
5. Performance by design: the cheapest runtime cost that meets the behaviour. No round trip per
   item, no unbounded result, data structures that fit the access, heavy work in the database or
   in Rust and never in React or TypeScript, no work per request that can be done once, no polling where an
   event would do, nothing heavy loaded before it is needed.
6. Extensibility: boundaries to outside a package are small interfaces; no abstraction inside a
   package before its second use; existing components are reused.
7. Trade-offs between clean code and security or performance are decided and explained in a
   comment at the code.
8. Architecture: `core` imports nothing, `data` and `platform` have no React, the UI never writes
   SQL or calls the backend directly, features do not import each other. Appwrite is reached only
   through its official SDKs; a hand-written call to its API needs a comment saying what no SDK
   can do.
9. Compatibility: migrations only add, and installed apps of the previous release keep working.
10. Clean code (AGENTS.md): small one-job functions, separated concerns, clear names, KISS,
    YAGNI, DRY, SOLID; comments say why; errors are values with fixed codes; no magic
    numbers, no `any`.
11. Tests: every behaviour change is tested, a bug fix has a test that fails without it, no test
    is skipped or weakened.
12. Docs change with behaviour. Each fact has one home: flag a second copy. Files that belong
    together change together; question an `Unchanged:` reason the diff does not bear out.
13. Accessibility: keyboard and screen readers, contrast, no layout jumps.
14. Foundation (AGENTS.md): BLOCK a change that adds a tool, library, service or package, or
    changes the structure, the process or the rules in substance, without an issue and an
    approved spec that justify it. Fixes of what is there are fine.
15. Translations (`messages/`): check each new or changed text for meaning, tone, grammar and
    placeholders against the English text. BLOCK a wrong, offensive or misleading one and name its
    key, so that a person corrects it. A Bible text comes from a licensed translation of that
    language and is never translated anew.
