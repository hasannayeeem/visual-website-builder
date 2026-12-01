# CLAUDE.md

@AGENTS.md

The shared rules for all agents are in AGENTS.md (imported above): stack, approved dependencies, commands, conventions, architectural constraints, approval checkpoints and definition of done. This file adds **only** Claude Code–specific context and workflow. If the two ever disagree, AGENTS.md wins; raise the conflict with the human.

## Project context
This repository is both a product (a visual website builder and inspector, see `docs/PRD.md`) and a **demonstration of disciplined AI-assisted engineering**. The process matters as much as the code:
- decisions are written down before implementation
- every claim about quality is backed by evidence
- a human reviews every phase

The work is in phases defined in `PLAN.md`. **Only work inside the current phase.**

## Workflow for each phase
1. **Orient.** Read `PLAN.md` (current phase, tasks, acceptance criteria) and the SPEC sections and FR/NFR IDs it cites. Don't re-read whole documents when the cited sections are enough.
2. **Confirm the start.** Phase start is an approval checkpoint (AGENTS.md §8). Use plan mode for any phase or non-trivial change: present the concrete task list and any open questions, and wait for approval.
3. **Track.** Mirror the phase tasks in a todo list and keep exactly one task in progress.
4. **Test first in `core/` and `state/`.** Write the failing Vitest tests, then implement until they pass. For UI, write component tests alongside the components; E2E follows the user stories.
5. **Verify.** Run the phase's verification commands from `PLAN.md`. Read failures fully before fixing them. Never weaken tests, thresholds or lint rules to get green; that is an approval checkpoint.
6. **Record evidence.** Paste the real results into the phase's evidence table in `PLAN.md`: command, pass/fail, key numbers, date. If something wasn't run, say "not run", never "passed".
7. **Log learning.** Add the phase entry and metrics row to `docs/learning-log.md`: decisions, surprises, rework, and how AI assistance helped or misled.
8. **Stop for review.** Summarize what changed, the evidence, any deviations and open questions, then wait. Do not start the next phase.

## Human approval checkpoints: how Claude applies them
The checkpoint list itself is in AGENTS.md §8. In practice:
- Ask with `AskUserQuestion` when a decision has real alternatives, and put the recommended option first.
- Never run `git commit`, `git push`, `gh pr …`, `vercel …` or any deploy command unless the human explicitly approves that specific action in the current context. Earlier approvals don't carry over.
- Before running `npm install <pkg>`, check that the package is in AGENTS.md §3. If it isn't, stop and ask.
- If SPEC turns out to be wrong or incomplete during implementation, propose a SPEC edit and wait for approval. Don't silently implement something different.

## Claude-specific practices
- Prefer dedicated file tools (Read, Edit, Write, search) over shell `cat`/`sed`/`grep`.
- Keep diffs focused on the current task. Don't refactor unrelated code in passing.
- When unsure whether something exists (a helper, a type, a script), search the repo before creating it.
- Report honestly. Distinguish clearly between *implemented*, *tested*, *verified against an NFR* and *not yet done*.
- Use long-running commands carefully: Playwright and builds can take minutes, so run them once per verification step, not in polling loops.
- Use the scratchpad directory for throwaway files. Never leave temporary files in the repo.

## Quick reference
| Need | Where |
|---|---|
| Which FR/NFR a task serves | `docs/PRD.md` §3–§4 |
| What enters undo history | `docs/SPEC.md` §6.2 |
| Load/import validation order | `docs/SPEC.md` §9.3 |
| Export escaping and URL rules | `docs/SPEC.md` §11 |
| Inspector rules and LLM boundary | `docs/SPEC.md` §12 |
| Current phase and evidence | `PLAN.md` |
| Past decisions (ADRs) | `docs/learning-log.md` §3 |
