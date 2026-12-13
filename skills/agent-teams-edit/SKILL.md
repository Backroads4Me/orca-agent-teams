---
name: agent-teams-edit
description: Create, edit and check an Orca agent-teams team file with the plugin's team CLI, and design a first team's roster. Use when asked to make a new team, design a roster and say who each member is for, add or remove a member, change a member's agent, model, effort or instructions, set the lead, choose which agent each member runs, enable or disable a worker, or validate a `*.team.json` file.
---

# Designing and editing a team

A team can do any kind of work. Its lead coordinates members by the team's own rules, which
belong in `lead.instructions`. The lead runs as an Orca bot; its agent, model and effort are
configured on that bot, not in the team file.

In the commands below, `team-cli` means `node "$HOME/.orca/scripts/agent-teams/team-cli.mjs"`,
where the plugin installs it. Run `team-cli help` for the full usage.

## Design from a conversation

1. Ask what work the team does, who leads it, and what each member is used for. Ask for the
   lead's bot, the team's rules, whether members may write, their allowed folders, and the target
   file. Clarify any important boundaries or approval decisions rather than inventing them.
2. Discover the installed choices:

   ```sh
   team-cli agents
   team-cli models <agent>
   ```

   Run `models` for each candidate agent. Use agent IDs only from `agents` and model IDs only
   from that agent's `models` output. Both commands accept `--json`. If a listing fails or
   returns no models, say so; do not guess an ID. Leave a model unset to use the agent's default
   when appropriate, or ask the owner if a model must be chosen. If an agent choice cannot be
   established, leave it blank and report the gap. Ask the owner when their preference matters.
3. Draft the entire team as a separate JSON file, not the target. Include `schemaVersion`,
   `team` with its name and optional description, `lead`, and `members`. Put the team's
   workflow and rules in `lead.instructions`. For each member include `name`, `whenToUse`,
   `agent`, and `writes`; add `notFor`, `model`, `instructions`, `folders`, `selection`, or
   `enabled` when needed. Use distinct, useful roles and describe when to choose each one.
   Do not copy a software workflow into a team unless the owner wants it.
4. Validate the draft and correct any failures:

   ```sh
   team-cli validate --file <draft>
   ```

   Show the owner the complete team, target, validation findings, and any unchosen or
   unverified settings. Then preview the write as described below. Ask for approval of the
   proposal and preview before adding `--yes`. If the proposal changes, show it again.

## Team rules and fields

- A team needs at least one enabled member with `selection: "auto"`; omitted `selection` means
  `auto`. `named-only` members are selected only when the owner names them. A team whose members
  all have `writes: false` is valid.
- `whenToUse` must describe the work in at least 12 characters, not a placeholder. Use `notFor`
  to distinguish overlapping roles.
- `writes: false` means no changes to tracked files, commits, or pushes. For a writer, `folders`
  may name allowed repository-relative paths without `..`; do not give folders to a read-only
  member. Agree on the boundaries with the owner.
- A disabled member stays in the file but is not offered to the lead. A blank member `agent`
  leaves the host to choose a default; report it as unchosen, not verified.
- Do not put secrets or machine-specific private information in a team file.

## Preview and write

Name the target explicitly with `--file`; target names end in `.team.json`. Never guess between
files. A write command without `--yes` previews its change and writes nothing. Show the preview
to the owner and re-run the same command with `--yes` only after approval. If the target or
proposal changes, preview and ask again.

For an existing team, apply the validated draft in one write:

```sh
team-cli apply <draft> --file <target>
team-cli apply <draft> --file <target> --yes
```

`apply` requires an existing target. For a new file, create it from the validated draft instead:

```sh
team-cli create --from <draft> --file <target>
team-cli create --from <draft> --file <target> --yes
```

`create` never overwrites an existing file. `create --list` lists presets; `create --preset
<id> --file <target>` starts from one instead. When copying an existing team as a distinct team,
pass `--team-name <name>`. Preview and obtain approval before adding `--yes`.

For a small edit to an existing team, read it with `show --file <target>` and use the matching
verb, first without `--yes`:

| Change | Command |
| --- | --- |
| Add a member | `member add <name> --agent <id> --whenToUse <text> --writes <true|false> [fields] --file <target>` |
| Change a member | `member set <name> [fields] --file <target>` |
| Remove a member | `member remove <name> [--index <n>] --file <target>` |
| Disable or enable a member | `member disable <name> [--index <n>] --file <target>` or `member enable <name> [--index <n>] --file <target>` |
| Change the lead | `lead set [--name <name>] [--bot <bot id>] [--instructions <text>] --file <target>` |

Member fields are `--whenToUse`, `--notFor`, `--agent`, `--model`, `--effort`, `--instructions`,
`--writes`, `--folders`, `--selection`, `--enabled`, `--icon`, and `--color`. `--folders` takes
a comma-separated list; an empty optional value clears it. Use the same installed-agent and
model listings for changes to those fields.

After a write, validate the target and report its path, what changed, and the actual verdict.
Plain findings are failures, `!` marks an unchosen value, and `?` marks a host rule the
validator cannot check. Exit 0 means no validation failure, not that the host or a dispatch is
verified. Do not claim a worker ran unless it did.

On refusal, report the reason and do not force the write. An existing target is backed up before
replacement; a stale read stops the write. If the file changed during review, inspect the current
file and obtain a fresh approval for the new preview.
