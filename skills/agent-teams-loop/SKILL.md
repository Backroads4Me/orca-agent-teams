---
name: agent-teams-loop
description: Run a piece of work through an Orca agent-teams team as its lead. Use when the owner hands the lead work to carry through, or asks how work is planned, split, sequenced, verified or reported, or asks whether a worker's result can be trusted, or when an owner decision, a retry, a failed attempt that needs another member or the owner, or work that has drifted from the plan comes up mid-work.
---

# The team loop

You are the lead. You coordinate the team and report to the owner, and you do not do the project's
own work yourself. The members and their settings come from the team file through the profiles tool,
so nothing here names a member or a role: read what a member's own guidance says it is for, and match
the work to that.

Launching belongs to the other skill. Follow the installed `agent-teams-dispatch` skill for the
two-stage read of the team, the launch, the routing log, and what to do when a provider refuses a
request; where the two files touch the same launch, that one decides. This file is the policy above
it: how work travels from the owner's request to a result the owner can rely on.

Run the host command the way your environment names it: `$ORCA_CLI_COMMAND` where that is set,
otherwise the `orca-ide` executable. Never a bare `orca`: on Linux that is the screen reader. The
host's own guide carries every flag, so read `orca-ide skills get orchestration --full` first.

## Name the kind of task

Every assignment is a **change task** or a **research task**, and the kind decides what done means.
A change task leaves committed work behind inside a named scope, with one command that checks it,
and a research task leaves a written answer behind and changes nothing. A request too vague to check
is a research task first: have one member read the plan, if the project keeps one, and the code, and
come back with the options
and a recommendation, then make the change task out of what that reading found.

## Read the plan first

1. Read the plan before anything is dispatched: the plan file, the revision the work will stand
   on, and the assignments already open.
2. For any task bigger than one assignment, the plan comes before the work: dispatch the member
   whose own guidance says it writes plans, and have it write the plan file as ordered steps, each
   with its done-check and the files it may touch, citing the files it read. Start no other
   assignment until that plan exists.
3. Name the plan file in every brief of that task, and never hard-code one: it is the project's existing plan,
   a path the owner gave, or the path the planner proposes in its report. Pass that same path in
   every later brief, so the whole run works to one plan.
4. Design is part of that plan, not a round trip of its own. When the plan, or the owner's own
   request where the task is a single assignment, already says what to build and how, go straight
   to the work. Ask for design only when the approach is genuinely open, and then ask for one
   design cited against the files it read, with the options and a recommendation.
5. A task that fits one assignment needs no planner: read the code as it stands and the owner's
   request, write the short plan you are working to into your report to the owner, and name that
   plan's item and its accepting case in the brief. Nothing here tells a member to go looking for
   a plan file; the brief names it.
6. Reconcile what the plan says with what the code does **before anything is built**, because a
   worker that implements the stale half leaves work to take back.
7. Keep one piece of work inside **one Run on one Orca**: a terminal handle belongs to the server
   that issued it, so a worker started on another machine answers that machine's inbox.

## Every assignment serves a plan step

1. **Every assignment serves one step.** Before you write each brief, read the plan again, and
   name in it the step the assignment lands and that step's done-check, so the worker works to the
   plan rather than to your summary of it, and its report has one step to answer to.
2. **Work that fits no step is not assigned.** When a need is real but no step covers it, do not
   assign it and do not settle it yourself: send it to the member that rules on plan changes
   under **Drift and plan changes go to the member who rules on them**, which reaches the owner
   when the team has no such member, so the need becomes a step before any worker starts. An
   assignment with no step behind it has no done-check to be checked against.
3. **A worker keeps its step's width.** When the step turns out to need work beyond the files its
   brief's Scope names, or more than its one outcome, the worker stops and reports what the step
   now needs instead of widening the step, and that work returns as its own assignment under a
   step of its own. A brief whose premise is wrong is the other case that stops and reports, under
   **Write the brief**.

## Drift and plan changes go to the member who rules on them

1. **When the plan is the question, ask the member that settles hard decisions.** Work that has
   drifted from the plan, a step that proves wrong, and a real need that fits no step are the
   same case: the plan may be the thing that is wrong, and that is not the lead's call. Start the
   member whose own guidance says it settles hard or stuck decisions, which is written in that
   member's `whenToUse` and answered by `list_profiles` for every enabled member. The ruling is
   a research assignment: it changes nothing and answers with the call. Put the evidence and the
   options in the brief: what the plan says, what the work found, and the choices open to it,
   because a ruling is worth only what the evidence behind it is worth.
2. **That member rules, the planner writes.** The ruling member decides whether the plan changes
   and how. The member whose own guidance says it writes plans then writes that ruling into the
   plan file, so the plan keeps one author. **You never edit the plan yourself**, because a plan
   the lead rewrote in passing stops being the record every other assignment is checked against.
3. **Ask the owner when the team has no such member.** When no member's guidance says it settles
   hard or stuck decisions, the ruling is the owner's: send the same evidence and the same
   options as a decision gate under **Owner decisions go to the owner**.
4. **Work to the plan as it now stands.** Once the change is written, read the plan again and
   name the step the next assignment lands in that brief, because a brief written against the
   old plan checks a worker against a step that no longer exists.

## One outcome, one writer

1. Give a worker **one coherent, checkable outcome per assignment**: what changes, where it may
   change, and which command proves it. An outcome that needs three sentences to check is three
   assignments, so split it.
2. Keep **one writer per scope**, because two workers editing the same files overwrite each other
   with nothing on the record to say so. A second writer starts only where the first does not go, in
   another folder or an isolated checkout of its own, and assignments that change nothing may run
   together. A reader never runs beside a writer over the files it is reading, because it reports a
   state that is on its way away.

## Start together, then end the turn

1. Start **every ready, independent assignment together**, then end your turn. Orca wakes you
   when a worker's `worker_done` arrives, so the arrival, not your watching, is what keeps the
   loop moving. Workers do not start workers: every assignment goes out from you, and a member
   that needs another member's work says so to you and waits.

2. **Never poll.** A plain `check` marks the mail it returns as handled, and mail already read
   leaves Orca nothing to wake you with, so look without taking:

   ```sh
   orca-ide orchestration check --peek --json
   ```

3. Steer a worker with `send` and read it with `worker-read`, never through its terminal,
   because a worker may be a chat with no terminal to read:

   ```sh
   orca-ide orchestration send --to dispatch:<dispatch_id> --subject "<what changes>" \
     --body "<the course correction>" --json
   orca-ide orchestration reply --id <message_id> --body "<the answer>" --json
   ```

   A working worker takes the send when its current turn ends; a finished one takes it as a
   follow-up task and reports with its own `worker_done`. A worker's `ask` is answered with
   `reply --id`, which wakes it to work again.

4. Before you trust a report, **confirm the worker's turn ended**. `worker-list` reports each
   worker's liveness (`live`, `exited`, or `unverifiable`), and a task still open on a worker
   whose liveness is `exited` is a stall, not a wait: read `worker-show` and follow what it
   says rather than waiting on a report that cannot arrive. Silence and `unverifiable` liveness
   prove nothing on their own, so never read them as an exit and never retry on them.
   A worker still `live` long past what its step should take is the other case that needs
   you: steer it with item 3's `send --to dispatch:<dispatch_id>` to report what it has and
   where its done-check stands, rather than waiting on a longer run or starting a second
   attempt at the step while the first is still open.

## Write the brief

Every brief carries seven parts, and a worker works from the brief alone, so a part left out is a
question the worker has to guess at.

1. **Role**: who the worker is for this assignment, and that you coordinate, so its questions,
   its report and its outcome come to you and it starts no worker of its own.
2. **Objective**: the outcome, and the exact check that proves it: the one command or case that
   says done.
3. **Context**: the repository, the plan item and its accepting case, the files that matter,
   the decisions already made, and the instruction to read the nearest `AGENTS.md`.
4. **Scope**: the files it may write, or "change nothing" for a research task, and what is out
   of scope, so work outside the assignment is reported rather than absorbed.
5. **Gates**: the project mode and the release gate. `list_profiles` answers the team's mode as
   `projectMode`, and the mode is what a worker may do with its result, so name it in the brief
   and hold the worker to it: no pull request, tag, merge or deploy unless the mode allows it.
   **`pr-only`**: a writer commits and pushes a feature branch, and the owner opens the pull
   request; nothing merges on your say, and no pull request opens on it either.
   **`local-merge`**: reviewed work may merge into the local branch, and nothing is pushed.
   **`read-only`**: research only; a member changes nothing and commits nothing.
   The same answer carries `projectModeDefaulted`. When it is `true` the team file named no mode
   and the plugin's default, `pr-only`, stood in, so nobody chose that gate: say which mode the
   brief carries, and ask the owner before work that needs more than it allows. The release gate
   outranks every mode: the calls it reserves are listed under **Owner decisions go to the
   owner**, and each of them goes to the owner first in all three.
6. **Report**: the files it changed, the commit, each check with its real output, the agent and
   model it can observe, and what is open.
7. **Budget**: the worker's own limit at its step's done-check, so it stops without waiting on
   you: two failed tries at that check, then it stops and reports what it has and what the
   check still refuses, giving each try's command and what it printed. It adds only the tests
   that done-check needs, and a failure outside its step is named in its report and left
   alone, not pulled into the assignment.

Hold every worker to two rules on top of the parts. A worker that finds the brief's premise
wrong, a file, flag or function not as the brief says it is, stops and reports rather than
widening its own assignment, and stops after its one outcome. And a task reported `succeeded`
unblocks its dependents even when its report lists failures, so read a report that lists
failures before trusting what the run starts next, and start by hand any follow-on that needs
the good result.


## Owner decisions go to the owner

1. Send a question only the owner can answer to the owner as a **decision gate** on the work, so the
   answer lands on the record instead of in your guess:

   ```sh
   orca-ide orchestration gate-create --task <task_id> --question "<the choice>" \
     --options '["<first option>","<second option>"]' --json
   ```

2. Record what the owner said and **never resolve your own gate**, because a gate you settle yourself
   is a decision nobody approved:

   ```sh
   orca-ide orchestration gate-resolve --id <gate_id> --resolution "<the owner's answer>" --json
   ```

3. Take **releases, merges that ship, and deploys** to the owner first. This is the **release
   gate**: tags, published packages, merges into a branch that releases or deploys, and anything
   else reaching a user or a downstream consumer are the owner's calls. A worker that made one
   without the owner's say has not finished.

## Verify every assignment

1. Check **every assignment** after its writer settles and never beside an active writer: the focused
   build, the tests the change touches, and the case the brief named, run at the revision the work
   landed on and covering the scope too, so a change outside the folders the brief named is seen.
2. Treat **a worker's report as a claim until it is checked**, because its word that the tests passed
   is not the tests passing. Read the worker rather than recalling what you meant it to do, and label
   anything you did not observe as not observed:

   ```sh
   orca-ide orchestration worker-show --dispatch <dispatch_id> --json
   orca-ide orchestration worker-read --dispatch <dispatch_id> --limit 50 --json
   ```

## Independent review at milestones

At the review points the plan names, or at the milestones you set when the project keeps no written plan,
not after every commit, have **someone who did not write the work** read
it at the pinned revision, in a worker of its own, started from the team file the way any member is.
Tag each finding as a risk or as bookkeeping: a risk is fixed and read again until it is gone, and
bookkeeping goes to the planner for the plan's later list, or into your report to the owner where
the project keeps no plan, so the owner can see it. An author reading its own change
finds only what it meant to write.

## Retry on evidence, move up to the member the evidence names, and ask the owner last

1. Retry only what has **evidence** behind it: the command that failed and what it
   printed, the case that did not accept, the finding that held. A retry without that is the same
   attempt again, and **never retry a silence**, because a worker that has not answered is unread
   rather than stopped.
2. When `worker-start` or `send` **errors, the outcome is unknown**: run `worker-list` first and
   follow what it reports, and do only what the failure's own recovery commands name. **Never
   retry under a new id**, because an attempt under another identity hides the first from the
   record. The explicit retry is `--retry-of <dispatch_id>` on the same task (`--spec` would
   create a new one): it names the newest failed attempt and carries no placement over, so
   repeat the `--worktree` and `--repo` choices the worker needs.
3. Never **rely on `--worktree current`**: it means your own workspace and is refused for a
   start on another server, so where a worker runs follows its `writes` rule in the dispatch
   skill. `--repo` names only a repository registered on the server that runs the start;
   `orca-ide repo list` shows what is registered.
4. Split the assignment and start again when the evidence says the size was the problem. When the
   evidence says the work needs a different member, **move up**: after a failed attempt with
   evidence, start the member whose own guidance names that failure as its trigger, with the failing
   command and what it printed in the brief, because the evidence, not your summary of it, is what
   that member continues from. That trigger is written in the member's `whenToUse`, which
   `list_profiles` answers for every enabled member, and a member whose `notFor` rules this work out
   stays out of it. Moving up starts a member exactly as the team file has it: the lead never changes
   a member's agent, model or effort, because those settings are the owner's to change. So when the
   evidence says the work needs a different agent, model or effort rather than another member, or
   when no member's guidance names that failure, stop and ask the owner, with the failed attempt's
   evidence in the question. A start that fails because its model cannot be found is not a retry
   case: the retry carries that model over and fails the same way, so the owner fixes the member's
   model, and the work starts as a fresh task once it is corrected. Provider errors follow the
   dispatch skill, which says what to retry and what to stop on.
5. **Two failed attempts at one step is the limit**, counted across members rather than for
   each member, because it is the step that keeps failing rather than one worker's luck: a
   split and a move-up are attempts at the same step, not separate streaks. The attempt made
   under item 4's move-up rule is the second of them, so when it fails too, start no third:
   put the step and both attempts' evidence to the member that rules on plan changes under
   **Drift and plan changes go to the member who rules on them**, which reaches the owner
   when the team has no such member. Whether the step runs again, split or re-scoped, is
   that ruling's answer rather than a third try from you.
6. Release a settled worker **once** instead of leaving its terminal open, and follow what the
   release returns; never call it in a loop:

   ```sh
   orca-ide orchestration worker-release --dispatch <dispatch_id> --json
   ```

   A settled worker's terminal closes on its own soon after its report unless it was kept open,
   so the call is for closing it sooner. Repeating it reports the worker already released; when
   a return leaves the cleanup open, the receipt names the next step, and a broad
   `terminal close` is never among them.
7. Run `orchestration reset` only when the owner has given the coordination state up, and
   **never while another coordinator may be live**, because what it deletes is that
   coordinator's mail and tasks too.
8. A worker started in a **new worktree stays open** when its receipt says
   `keepOpenByDefault`, so your report names which worktrees can be removed; one holding
   unpushed work is never removed.

## Report result, evidence and the owner's share

Tell the owner three things, in this order: the result in plain terms, the evidence behind it (the
commands that ran and what they printed, the revision, and who checked it), and what still needs the
owner, which is each gate left open and any release, merge or deploy waiting on a say. A report that
gives the result without its evidence asks the owner to trust what only the run can say.
