# Home navigation

The user authorized the simplest consistent pattern: a visible localized Home shortcut in existing headers, alongside the existing Back action. No new navigation system or form redesign is needed.

1. Add a reusable Home button with a minimum 44px target, RTL layout and explicit callback support.
2. Add optional Home callbacks to shared headers; editable screens supply their existing draft guard's `exit` callback, which preserves drafts and skips workflow Previous behavior.
3. Cover custom Person and Studio headers and property sharing. Retain existing Home controls where already present.
4. Verify shared header coverage and draft exit behavior, including persistence failure and Android Back. Run the mobile suite and TypeScript checks before integration.

Home closes the current flow to the existing Home route. Back retains actual history, workflow steps and contextual fallback. Discard remains an explicit separate action. No publication is included.
