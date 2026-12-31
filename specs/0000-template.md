---

issue: 0
status: draft
design: none
---

# Title

## Problem

Who has which problem? What is explicitly out of scope?

## Behaviour

Numbered acceptance criteria, including empty, loading, error and offline cases. Name the inputs,
the outputs and their upper bounds.

1.

## Design

Drawn after the behaviour is written down: the OpenPencil page link, or why nothing visible changes (`design: none` above).

## Data

What is stored, how it is read, searched and changed, how large it can get, and which structures
and indexes follow from that. Or why nothing is stored or searched.

## Algorithm

The approach in plain steps: order, limits, failure and concurrency. How does the cost grow with
the data, what must always stay true, and where does the work run? Pseudocode where
[How we write code](../apps/website/content/docs/code.mdx) asks for it. Which alternatives were
considered and why not?

## Abstraction

Which packages change, which interfaces exist or are added for later extensions, what is reused,
and what is deliberately not generalised.

## Security

What could go wrong on purpose or by accident: untrusted input, access, personal data, secrets?
What prevents it?

## Performance

What it costs while running for a heavy user: requests, queries, bytes, memory, battery. Why is
this the cheapest way that meets the behaviour? Name the trade-offs.

## Verification

Which test proves which criterion.
