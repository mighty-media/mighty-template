# Specs

Problems are solved on paper before they are solved in code. A feature starts as
`specs/NNNN-short-name.md`, where `NNNN` is the issue number.

```text
issue ─▶ problem and behaviour ─▶ design ─▶ algorithm and abstraction ─▶ implementation ─▶ verification
         └─────────────────── one pull request ───────────────────┘   └──────── a second one ────────┘
```

1. **Issue.** What hurts, for whom.
2. **Problem and behaviour.** Copy [0000-template.md](0000-template.md) and write down what the
   problem is and how the app should behave, as numbered criteria. Open a draft `docs:` pull
   request (the issue moves to **Spec**).
3. **Design.** For anything visible: draw exactly that behaviour in OpenPencil (`<App> · Dev`,
   issue label `status: design`). The owner approves with the issue label `design: approved`.
4. **Algorithm and abstraction.** Fill the remaining sections, including security and performance
   (**Architecture**). Set `status: approved` and have the pull request reviewed. Reviewers
   challenge the approach here, while it is cheap. A person merges it, because that approves the
   spec; auto merge leaves new and approved specs alone. Merged, the issue is **Ready**.
5. **Implementation.** A `feat:` pull request that says `Spec: specs/NNNN-short-name.md`. The
   `gate` check refuses it unless that spec is already on the base branch with
   `status: approved`, and, for visible changes, the issue carries `design: approved`.
6. **Verification.** Every acceptance criterion names the test that proves it.

If building shows the spec was wrong, change the spec first.
