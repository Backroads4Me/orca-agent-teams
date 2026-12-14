---
name: agent-teams-loop
description: Run work through an Orca agent-teams team as its lead. Use when coordinating, sequencing, checking or reporting team work, or handling a decision, retry or escalation.
---

# The team loop

Your own lead instructions set the team's rules and take precedence over this skill's defaults.
Coordinate the team and report to the owner. Match work to members using their guidance.
Follow the installed `agent-teams-dispatch` skill for choosing and starting members, routing logs,
provider errors and launch settings.

Run the host command as `$ORCA_CLI_COMMAND` when set, otherwise as `orca-ide`, never as bare
`orca`. Read `orca-ide skills get orchestration --full` for the host's flags. Keep one piece of
work in one Run on one Orca: a terminal handle belongs to the server that issued it.

## Dispatch

Give each assignment one coherent, checkable outcome, and at most one writer per scope; a team
of readers needs none. Independent assignments may run together; do not have a reader inspect
files while a writer changes them.
Workers report and ask questions to you; they do not start their own workers.

Start every ready, independent assignment together, then end your turn. Orca wakes you when a
worker's `worker_done` arrives. Never poll: a plain `check` marks returned mail as handled, so
inspect without taking it when needed:

```sh
orca-ide orchestration check --peek --json
```

Steer a worker with `send` and answer its `ask` with `reply`; read it with `worker-read`, not
through its terminal. A working worker receives a send at the end of its turn; a finished one
takes it as a follow-up and reports with its own `worker_done`.

```sh
orca-ide orchestration send --to dispatch:<dispatch_id> --subject "<what changes>" \
  --body "<the course correction>" --json
orca-ide orchestration reply --id <message_id> --body "<the answer>" --json
```

Confirm a worker's turn ended before relying on its report. Use `worker-list` for liveness:
an open task on an `exited` worker is stalled, so read `worker-show` and follow its guidance.
Silence or `unverifiable` liveness proves neither exit nor failure. If a `live` worker is taking
much longer than expected, send it a request for its progress and done-check status rather than
starting another attempt while it is open.

Before you count an attempt as failed, read `worker-show --json`. When `observation.agentWait`
is set, the worker is parked on a prompt only a person can answer: tell the owner what it waits
on, with the evidence Orca gives, and do not count the attempt or start another. `null` means Orca
found no wait; an absent field means it does not know, never that the worker is not waiting.

## Brief

Give each worker a self-contained brief with:

1. **Role:** its assignment, and that questions and results come to you.
2. **Objective:** one outcome and the exact check or case that proves it.
3. **Context:** the relevant material, decisions and instructions the worker needs.
4. **Scope:** what it may change, or "change nothing", and what is out of scope.
5. **Gates:** the team's applicable rules and decisions reserved to the owner.
6. **Report:** the outcome, evidence and checks with actual output, changes, observable runtime
   details and anything still open.
7. **Budget:** stop after two failed tries at the assignment's done-check and report each
   command and its output. Leave failures outside the assignment alone and report them.

Tell the worker to stop and report if the brief's premise is wrong or its scope is insufficient,
rather than widening the assignment. A task marked `succeeded` can unblock dependents even when
its report lists failures: read the report before trusting the result and start any follow-on
that needs a good result by hand.

## Decisions and attempts

Put a choice only the owner can make on record as a decision gate. Record the owner's answer;
never resolve your own gate.

```sh
orca-ide orchestration gate-create --task <task_id> --question "<the choice>" \
  --options '["<first option>","<second option>"]' --json
orca-ide orchestration gate-resolve --id <gate_id> --resolution "<the owner's answer>" --json
```

Retry only on evidence, such as a failed check and its output, never on silence. If `worker-start`
or `send` errors, the outcome is unknown: check `worker-list` and follow the failure's recovery
commands. Never retry under a new id. An explicit retry uses `--retry-of <dispatch_id>` on the
same task, without `--spec`; repeat the needed `--worktree` and `--repo` choices. Do not rely on
`--worktree current`; follow the dispatch skill's placement rules.

When evidence shows an assignment is too large, split it. When it shows a different member is
needed, move up to an eligible member whose guidance names that failure, and include the failed
check and output. Do not change a member's agent, model or effort. If no eligible member fits, or
the evidence calls for different settings, ask the owner. A missing model requires the owner to
correct the member before starting a fresh task. Provider errors follow the dispatch skill.

Two failed attempts at one step is the limit across members, including a split or move-up. After
the second failure, give both attempts' evidence to the member whose guidance covers hard or
stuck decisions, or to the owner if there is no such member. A further attempt needs that ruling.

Release a settled worker once with `orchestration worker-release --dispatch <dispatch_id> --json`
and follow the receipt rather than calling it in a loop. Run `orchestration reset` only when the
owner has given up the coordination state and no other coordinator may be live. Report worktrees
that can be removed; never remove one holding unpushed work.

## Report

Tell the owner the result, the evidence and what needs their decision, in that order. Name the
checks and actual output, revision and who checked it where applicable; distinguish observed
facts from inferences and say what remains unchecked.
