## Task workflow (MANDATORY for every task)

Every task goes through three phases, in order.

### Phase 1: Plan (plan mode)
1. Enter plan mode (EnterPlanMode) before touching any code. Explore the codebase read-only.
2. Produce the plan: goal, approach, files to change, risks, open questions. Ask the user about genuinely ambiguous decisions only.
3. Submit it with ExitPlanMode and wait for user approval. Do not write code before approval.

### Phase 2: Set up tracking files (before any implementation)
Immediately after the plan is approved, and BEFORE writing any code, create a folder `tasks/<NNN>-<task-slug>/` (NNN = next sequential number) containing all three files:

| File | Purpose |
|------|---------|
| `plan.md` | Approved plan: goal, scope, approach, files affected, risks, **Plan checklist** (`- [ ]` per planning/design step) |
| `context.md` | Working memory: key decisions and why, relevant files/classes, constraints, assumptions, gotchas found, links, open questions. Keep it current so work can resume after context loss. |
| `task.md` | Execution checklist: one `- [ ]` per concrete implementation, test, and verification step, in order. Include a final "Verify" section (build, tests, lint). |

Templates live in `tasks/_templates/`. All three files must exist with checklists filled in before implementation starts.

### Phase 3: Execute (auto mode)
- After the files exist, work through `task.md` autonomously (auto mode) without stopping for confirmations on routine steps.
- Update as you go, not at the end: tick `- [x]` in `task.md` right after each step finishes; log new decisions/discoveries in `context.md`.
- If the plan has to change, update `plan.md` and `task.md` first, and note why in `context.md`.
- Stop and ask only when blocked on a decision that is the user's to make, or before destructive/outward-facing actions (deleting files, force operations, pushing, publishing).
- Before declaring done: run the Verify checklist (build + tests), then make sure every checklist item in all three files is accurately ticked, set `Status: Done` in `task.md`, and summarize the result to the user. Never tick an item that wasn't actually completed or verified; if something was skipped or failed, say so in the file and the summary.

### Trivial changes
Single-line typo/config fixes may skip the folder, but must still be stated to the user. When in doubt, follow the full workflow.

## Rules
- Never claim a task is finished while any checklist item is unticked without explanation.
- Don't commit or push unless asked.
- Keep changes scoped to the task; note unrelated issues in `context.md` instead of fixing them.