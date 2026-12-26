# Specs

Problems are solved on paper before they are solved in code. A feature starts as
`specs/NNNN-short-name.md`, where `NNNN` is the issue number.

```text
issue ─▶ design ─▶ spec ─▶ algorithm ─▶ abstraction ─▶ implementation ─▶ verification
         (OpenPencil)   └──────── one pull request ────────┘   └──── a second one ────┘
```

1. **Issue.** What hurts, for whom.
2. **Design.** Draw it in OpenPencil (`<App> · Dev`). The owner approves with the issue label
   `design: approved`.
3. **Spec, algorithm, abstraction.** Copy [0000-template.md](0000-template.md), fill every section,
   including security and performance, and open a `docs:` pull request. Reviewers challenge the
   approach here, while it is cheap.
4. **Implementation.** A `feat:` pull request that says `Spec: specs/NNNN-short-name.md`. The
   `gate` check refuses it unless that spec is already on the base branch with
   `status: approved`, and, for visible changes, the issue carries `design: approved`.
5. **Verification.** Every acceptance criterion names the test that proves it.

If building shows the spec was wrong, change the spec first.
