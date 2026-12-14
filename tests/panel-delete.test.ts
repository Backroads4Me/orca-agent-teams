import assert from "node:assert/strict";
import { existsSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { mockHost, mount, type TestPanel } from "orca/testing";
import { tempTree, type TempTree } from "../dev/fixtures.ts";
import * as panel from "../src/panel/panel.tsx";
import * as worker from "../src/worker/main.ts";
import { DELETE_TEAM_REQUEST, TEAM_CHANGED_EVENT, type DeleteTeamResult } from "../src/shared/protocol.ts";
import { validTeamText } from "./team-fixtures.ts";
import { chooseInitialTeam } from "./panel-start.ts";
import { mockOrca } from "./worker-host.ts";

const TABS = ["team", "members", "file"] as const;

async function showTab(view: TestPanel, tab: "team" | "members" | "file"): Promise<boolean> {
  const drawnTab = view.findAll({ type: "Tab" }).at(TABS.indexOf(tab));
  if (drawnTab === undefined || drawnTab.disabled === true) return false;
  await view.select({ type: "Tabs" }, tab);
  await view.settled();
  return true;
}

function drawn(view: TestPanel): string[] {
  const strings: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === "string") strings.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node !== null && typeof node === "object") {
      Object.entries(node).forEach(([name, value]) => {
        if (name !== "key") walk(value);
      });
    }
  };
  walk(view.tree());
  return strings;
}

type Handlers = Record<string, (...args: unknown[]) => Promise<unknown>>;

function setupTest(tree: TempTree, wrap?: (requests: Handlers) => void) {
  const deps: worker.WorkerDeps = {
    ...worker.productionDeps(),
    env: {},
    cwd: tree.dir,
    roots: { home: tree.dir, orcaRoot: join(tree.dir, ".orca") },
  };
  const orca = mockOrca();
  worker.activateWorker(orca.api, deps);
  const requests = Object.fromEntries(orca.requests);
  wrap?.(requests as Handlers);
  const host = mockHost({ requests });
  return { deps, host, orca };
}

test("confirm deletes the team file and the panel no longer shows the team", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const file = tree.write(".orca/teams/alpha.team.json", validTeamText());
    const { host } = setupTest(tree);
    const view = await mount(panel, { host, persisted: { plugin: { [panel.OPENED_TEAM_FILE_KEY]: file } } });

    try {
      await chooseInitialTeam(view, file);
      assert.ok(drawn(view).includes("Test team"), "the panel opened the team file");

      assert.equal(await showTab(view, "file"), true, "navigates to File & setup tab");
      const deleteTeamButton = view.find({ type: "Button", text: "Delete team" });
      assert.ok(deleteTeamButton, "Delete team button is drawn");
      assert.equal(deleteTeamButton.disabled, false, "Delete team button is enabled");

      await view.press(deleteTeamButton);
      await view.settled();

      assert.ok(drawn(view).some((text) => text.includes(file)), "confirm names the file");
      assert.ok(
        drawn(view).some((text) => text.includes("The bot it was installed on is not changed.")),
        "confirm states the bot is not changed",
      );

      const deleteButton = view.find({ type: "Button", text: "Delete" });
      assert.ok(deleteButton, "Delete button is present in confirm");

      await view.press(deleteButton);
      await view.settled();

      assert.equal(existsSync(file), false, "the team file is deleted from disk");
      assert.ok(!drawn(view).includes("Test team"), "the panel no longer shows the deleted team");
      assert.ok(drawn(view).includes("New team"), "the panel is back on the screen that chooses or starts a team");
    } finally {
      await view.unmount();
    }
  } finally {
    process.chdir(cwdBefore);
    tree.remove();
  }
});

test("the worker's change event arriving before the delete's answer still leaves the start screen", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const file = tree.write(".orca/teams/echo.team.json", validTeamText());
    // The live host posts the worker's `teamChanged` event before the delete's answer reaches the
    // panel, and the reads that event starts answer after it. Both are arranged here: the event is
    // posted from inside the delete, and every read aimed at the deleted file answers late.
    let view: TestPanel | undefined;
    const { host } = setupTest(tree, (requests) => {
      for (const [name, handler] of Object.entries(requests)) {
        requests[name] = async (...args) => {
          const answer = await handler(...args);
          if (name === DELETE_TEAM_REQUEST) {
            const result = answer as DeleteTeamResult;
            if (result.ok) void view?.post(TEAM_CHANGED_EVENT, { path: result.path, reason: "deleted" });
            return answer;
          }
          const input = args[0] as { target?: { path?: string } } | undefined;
          if (input?.target?.path === file && !existsSync(file)) await new Promise((done) => setTimeout(done, 50));
          return answer;
        };
      }
    });
    view = await mount(panel, { host, persisted: { plugin: { [panel.OPENED_TEAM_FILE_KEY]: file } } });

    try {
      await chooseInitialTeam(view, file);
      assert.ok(drawn(view).includes("Test team"), "the panel opened the team file");
      assert.equal(await showTab(view, "file"), true);
      await view.press({ type: "Button", text: "Delete team" });
      await view.settled();
      await view.press({ type: "Button", text: "Delete" });
      await view.settled();
      await new Promise((done) => setTimeout(done, 150));
      await view.settled();

      assert.equal(existsSync(file), false, "the team file is deleted from disk");
      assert.ok(drawn(view).includes("New team"), "the panel is on the start screen");
      assert.ok(!drawn(view).some((text) => text.includes(file)), "nothing on the screen names the deleted file");
    } finally {
      await view.unmount();
    }
  } finally {
    process.chdir(cwdBefore);
    tree.remove();
  }
});

test("Cancel deletes nothing and leaves the file and team intact", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const file = tree.write(".orca/teams/bravo.team.json", validTeamText());
    const { host } = setupTest(tree);
    const view = await mount(panel, { host, persisted: { plugin: { [panel.OPENED_TEAM_FILE_KEY]: file } } });

    try {
      await chooseInitialTeam(view, file);
      assert.ok(drawn(view).includes("Test team"), "the panel opened the team file");

      assert.equal(await showTab(view, "file"), true);
      const deleteTeamButton = view.find({ type: "Button", text: "Delete team" });
      assert.ok(deleteTeamButton);

      await view.press(deleteTeamButton);
      await view.settled();

      const cancelButton = view.find({ type: "Button", text: "Cancel" });
      assert.ok(cancelButton, "Cancel button is present in confirm");

      await view.press(cancelButton);
      await view.settled();

      assert.equal(existsSync(file), true, "the team file still exists on disk");
      assert.ok(drawn(view).includes("Test team"), "the panel still shows the team");
      assert.ok(view.find({ type: "Button", text: "Delete team" }), "Delete team button is back");
    } finally {
      await view.unmount();
    }
  } finally {
    process.chdir(cwdBefore);
    tree.remove();
  }
});

test("a file changed after it was read is refused and still exists", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const file = tree.write(".orca/teams/charlie.team.json", validTeamText());
    const { host } = setupTest(tree);
    const view = await mount(panel, { host, persisted: { plugin: { [panel.OPENED_TEAM_FILE_KEY]: file } } });

    try {
      await chooseInitialTeam(view, file);
      assert.ok(drawn(view).includes("Test team"), "the panel opened the team file");

      assert.equal(await showTab(view, "file"), true);
      const deleteTeamButton = view.find({ type: "Button", text: "Delete team" });
      assert.ok(deleteTeamButton);

      await view.press(deleteTeamButton);
      await view.settled();

      // Change file on disk after panel read it
      writeFileSync(file, validTeamText().replace("Test team", "Modified team"), "utf8");

      const deleteButton = view.find({ type: "Button", text: "Delete" });
      assert.ok(deleteButton);

      await view.press(deleteButton);
      await view.settled();

      assert.equal(existsSync(file), true, "the modified file still exists on disk");
      assert.ok(
        drawn(view).some((text) => text.includes("changed after it was read")),
        "the refusal reason is shown on screen",
      );
    } finally {
      await view.unmount();
    }
  } finally {
    process.chdir(cwdBefore);
    tree.remove();
  }
});

test("a team file opened from outside the teams folder is deleted, as a save could write it", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const project = tempTree("agent-teams-project-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const projectFile = project.write("local/build.team.json", validTeamText());
    const { host } = setupTest(tree);
    const view = await mount(panel, { host });

    try {
      await chooseInitialTeam(view, projectFile);
      assert.equal(await showTab(view, "file"), true);
      await view.press({ type: "Button", text: "Delete team" });
      await view.settled();
      await view.press({ type: "Button", text: "Delete" });
      await view.settled();

      assert.equal(existsSync(projectFile), false, "the file the panel showed is deleted");
    } finally {
      await view.unmount();
    }
  } finally {
    process.chdir(cwdBefore);
    project.remove();
    tree.remove();
  }
});

test("the worker refuses a delete with no file, no hash, a missing file or a name that is not a team file", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  try {
    const plain = tree.write("notes.json", validTeamText());
    const team = tree.write(".orca/teams/kept.team.json", validTeamText());
    const { orca } = setupTest(tree);
    const handler = orca.requests.get(DELETE_TEAM_REQUEST);
    assert.ok(handler, "the worker answers the delete request");
    const asked = async (input: unknown): Promise<DeleteTeamResult> => (await handler(input)) as DeleteTeamResult;

    const noFile = await asked({ baseHash: "abc" });
    assert.equal(noFile.ok, false);
    const noHash = await asked({ target: { path: team } });
    assert.ok(!noHash.ok && noHash.reason.includes("baseHash"), "a request without a hash is refused");
    const missing = await asked({ target: { path: join(tree.dir, "gone.team.json") }, baseHash: "abc" });
    assert.equal(missing.ok, false, "a missing file is refused");
    const notTeam = await asked({ target: { path: plain }, baseHash: "abc" });
    assert.ok(!notTeam.ok && notTeam.reason.includes("not a team file name"), "a name that is not a team file is refused");

    assert.equal(existsSync(plain), true, "the plain file is kept");
    assert.equal(existsSync(team), true, "the team file is kept");
  } finally {
    tree.remove();
  }
});

test("Delete team button is disabled while draft holds unsaved changes", async () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const file = tree.write(".orca/teams/draft-edit.team.json", validTeamText());
    const { host } = setupTest(tree);
    const view = await mount(panel, { host, persisted: { plugin: { [panel.OPENED_TEAM_FILE_KEY]: file } } });

    try {
      await chooseInitialTeam(view, file);
      assert.ok(drawn(view).includes("Test team"));

      // Make an edit on the members tab
      assert.equal(await showTab(view, "members"), true);
      await view.toggle({ type: "Switch", label: "Enabled" });
      await view.settled();

      // Go to File & setup tab
      assert.equal(await showTab(view, "file"), true);
      const deleteTeamButton = view.find({ type: "Button", text: "Delete team" });
      assert.ok(deleteTeamButton);
      assert.equal(deleteTeamButton.disabled, true, "Delete team button is disabled when draft has unsaved changes");
    } finally {
      await view.unmount();
    }
  } finally {
    process.chdir(cwdBefore);
    tree.remove();
  }
});

test("a symlink at the path is refused and nothing is deleted", () => {
  const tree = tempTree("agent-teams-panel-delete-");
  const cwdBefore = process.cwd();
  try {
    process.chdir(tree.dir);
    const realFile = tree.write(".orca/teams/real.team.json", validTeamText());
    const linkPath = join(tree.dir, ".orca", "teams", "link.team.json");
    symlinkSync(realFile, linkPath);
    const { deps } = setupTest(tree);

    const result = worker.deleteTeam(deps, { target: { path: linkPath }, baseHash: "irrelevant" });
    assert.equal(result.ok, false);
    assert.ok(result.reason.includes("symlink"));
    assert.equal(existsSync(realFile), true, "real file still exists");
    assert.equal(existsSync(linkPath), true, "symlink still exists");
  } finally {
    process.chdir(cwdBefore);
    tree.remove();
  }
});
