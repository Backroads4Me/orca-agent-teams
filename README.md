# Agent Teams for Orca

Agent Teams is an Orca plugin for building a team of agents for any kind of
work. A team names its members, says what each one is for, which agent, model
and effort it runs on, and what it may write. A lead bot reads the team and
dispatches the members as workers, following the rules that the team's own
lead instructions set.

The plugin ships one example team, the Dev Team, whose lead instructions hold a
software workflow: plan first, review, then build. Another team can hold a
different workflow, or none.

## A team is a file that the lead bot reads through the plugin

Teams are stored as `*.team.json` files, so they can be shared and changed by
hand. The plugin adds four things to Orca:

- A panel and a custom editor create, edit and check team files. The agent and
  model choices come from the agents installed on the machine.
- A status bar item shows whether the current team is valid.
- An MCP server gives the lead bot two read-only tools. `list_profiles` lists
  the members to choose from, and `get_profile` returns one member's agent,
  model, effort and instructions. The lead's own instructions are written into
  the lead bot's folder at install.
- Three skills teach the lead bot to dispatch members, to run the team's loop,
  and to edit teams. `team-cli.mjs` is the command-line tool that those skills
  use.

Installing a team on a lead bot writes the skills, the team file and the
lead's instructions into the bot's folder, registers the MCP server as the
bot's tool, and then confirms that the bot's tool points at that team.

## Building and checking

Orca loads the plugin from `orca-plugin.json`. It is a `trusted-worker`
plugin, so loading it needs the owner's approval. `dist/` is generated and
ignored by git, so a build must run before the plugin is validated.

```text
npm ci             # installs the pinned devDependencies
npm run setup      # orca-ide plugin types .: writes .orca/types/, which tsconfig extends
npm run build      # node build.mjs: emits the worker, panel, editor, MCP server and team CLI
npx tsc -p .       # strict typecheck, no emit
npm test           # orca-ide plugin test .: every *.test.ts under node:test
npm run validate   # orca-ide plugin validate . --json: the host's manifest checks, offline
npm run teams      # validates the shipped teams
```

`npm run setup` runs once per clone. The scripts run the Orca executable
through `dev/orca-cli.sh`, which uses `$ORCA_CLI_COMMAND` if it is set, then
`~/.local/bin/orca-ide`, then `orca-ide` on `PATH`. A bare `orca` is never
run, because on Linux that name is the screen reader.

Tests run against fake `orca-ide`, `pi` and `agy` executables, so no test
touches a live Orca install.

## No committed file identifies a machine

The plugin is meant to be published. No committed file names a bot, a path
under a home directory, a host name, a model id or a secret. Your own team
files belong in `local/`, which is ignored by git.

## Status

The schema, panel, editor, status bar item, read-only MCP tools, team CLI and
lead install are in place. Work in progress covers teams for purposes other
than software, team design by any agent, and noticing a worker that is stuck.
