# Agent Teams

Rules for any agent working in this repository.

- If `local/AGENTS.md` exists, read it too: it holds the owner's own rules,
  including where the plan is.
- This plugin is meant for publication. No plugin code, skill, prompt, test
  fixture or bundled team may name a bot, a path under a home directory, a
  host name, a model id or a secret. Personal team files go in `local/`,
  which is ignored by git.
- Run the Orca CLI as `$ORCA_CLI_COMMAND`, else `~/.local/bin/orca-ide`.
  Never run a bare `orca`.
- Tests run against fake `orca-ide`, `pi` and `agy` executables and a fake
  home. No test touches a live Orca install, a bot folder or `~/.orca`.
- Never load, install, enable or approve this plugin in Orca, and never pass
  `--approve`. The owner does that.
- The five checks are `npm run build`, `npx tsc -p .`, `npm test`,
  `npm run validate` and `npm run teams`, each run under `timeout 600`.
  A change lands only when all five pass.
- Commit on `main`. Do not push unless the owner asks.
- No em dashes. Comments and docs state current truth in the present tense;
  history belongs in commit messages.
