import assert from "node:assert/strict";
import { chmodSync, lstatSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { tempTree } from "../dev/fixtures.ts";
import { nodeWriteFs, preWriteState, writeObservedFile, WriteFailure, writeFileIfChanged, WriteModeUnknown, type WriteFs } from "../src/worker/fs-writer.ts";
import { createFileIfAbsent, readBack, type PathProbe } from "../src/worker/fs-writer.ts";
import { installOwnedFile, ownedBytesWithHeader, readOwnership, type Ownership } from "../src/worker/mcp-copy.ts";

/**
 * The writer, at its own door.
 *
 * Every file this plugin installs reaches the writer through `installOwnedFile`, which asks the
 * pre-write question and hands the answer down. These tests stand where the writer is called directly,
 * because the rule that decides whether a file is replaced is the writer's own: an answer counts only
 * if `preWriteState` issued it for the very path being written. A caller that invents one finds the
 * writer asking its own question, and finding nothing safe, writing nothing.
 * One test stands on both sides of the line between those two layers, because where the writer's duty
 * ends and the installer's begins is itself a rule, and Each half states what it guarantees.
 */

/** A stranger's file, and the bytes this plugin would have written over it. */
const SEALED = "somebody else's bytes, sealed against this plugin\n";
const WANTED = "the bytes this plugin would have written\n";

/** The real filesystem, with every byte-moving call noted, so "nothing was written" is a measurement. */
function recordingRealFs(): { fs: WriteFs; ops: string[] } {
  const ops: string[] = [];
  return {
    ops,
    fs: {
      ...nodeWriteFs,
      mkdir: (dir) => {
        ops.push(`mkdir ${dir}`);
        nodeWriteFs.mkdir(dir);
      },
      createExclusive: (path, bytes, mode) => {
        ops.push(`createExclusive ${path}`);
        nodeWriteFs.createExclusive(path, bytes, mode);
      },
      rename: (from, to) => {
        ops.push(`rename ${from} -> ${to}`);
        nodeWriteFs.rename(from, to);
      },
      chmod: (path, mode) => {
        ops.push(`chmod ${path}`);
        nodeWriteFs.chmod(path, mode);
      },
      remove: (path) => {
        ops.push(`remove ${path}`);
        nodeWriteFs.remove(path);
      },
      symlink: (target, path) => {
        ops.push(`symlink ${path}`);
        nodeWriteFs.symlink(target, path);
      },
    },
  };
}

/**
 * A real filesystem whose answer for `path` carries bytes and no bits.
 *
 * The name is turned into a link at `wide` between the byte question and the bits question, which is
 * the one way a real disk makes those bits unreachable without following them. The caller restores
 * the name once the answer is in hand, so every bits question counted after that belongs to the run
 * itself: a write that asks the path what bits to apply is answering from the moment it is writing,
 * not from the record it was given, and a record that answered nothing then becomes whatever a rival
 * left standing there.
 */
function silentBitsFs(path: string, wide: string): { fs: WriteFs; bitsAsked: string[]; ops: string[]; flipped: () => boolean } {
  const inner = recordingRealFs();
  const bitsAsked: string[] = [];
  let turned = false;
  return {
    ops: inner.ops,
    bitsAsked,
    flipped: () => turned,
    fs: {
      ...inner.fs,
      read: (at) => {
        const bytes = nodeWriteFs.read(at);
        if (at === path && !turned) {
          turned = true;
          unlinkSync(path);
          symlinkSync(wide, path);
        }
        return bytes;
      },
      mode: (at) => {
        bitsAsked.push(at);
        return nodeWriteFs.mode(at);
      },
    },
  };
}

test("the writer's own three endings still work: create, replace, and do nothing", () => {
  const tree = tempTree("agent-teams-writer-");
  const { fs, ops } = recordingRealFs();
  try {
    const fresh = join(tree.dir, "out", "fresh.mjs");
    const created = writeFileIfChanged(fresh, WANTED, fs, 0o600);
    assert.equal(created.wrote, true, "proven absence creates, folder included");
    assert.ok(created.temp, "the write creates a temporary file");
    assert.equal(dirname(created.temp), dirname(fresh), "the temporary file is beside its target");
    assert.ok(ops.findIndex((op) => op.startsWith("createExclusive")) < ops.findIndex((op) => op.startsWith("rename")), "the temp is written before the rename");
    assert.equal(readFileSync(fresh, "utf8"), WANTED);
    assert.equal(nodeWriteFs.mode(fresh), 0o600, "and it carries the mode the caller asked for");

    const replaced = writeFileIfChanged(fresh, `${WANTED}A line the owner needs.\n`, fs, 0o600);
    assert.equal(replaced.wrote, true, "different bytes are a replacement");
    assert.match(readFileSync(fresh, "utf8"), /A line the owner needs/, "and the file holds the newer text");

    const before = ops.length;
    const again = writeFileIfChanged(fresh, `${WANTED}A line the owner needs.\n`, fs, 0o600);
    assert.equal(again.wrote, false, "identical bytes are no work at all");
    assert.deepEqual(
      ops.slice(before).filter((op) => !op.startsWith("mkdir")),
      [],
      `the no-op wrote no bytes anywhere, folder call aside: ${JSON.stringify(ops.slice(before))}`,
    );
  } finally {
    tree.remove();
  }
});

test("a final-component symlink is refused without touching its target", () => {
  const tree = tempTree("agent-teams-writer-");
  const target = tree.write("owned.mjs", "the original bytes\n");
  const path = join(tree.dir, "link.mjs");
  symlinkSync(target, path);
  const { fs, ops } = recordingRealFs();
  try {
    assert.throws(() => writeFileIfChanged(path, WANTED, fs, 0o600), WriteModeUnknown);
    assert.deepEqual(ops, [], "the refusal makes no directory, temp file, or rename");
    assert.ok(lstatSync(path).isSymbolicLink(), "the link remains at the requested path");
    assert.equal(readFileSync(target, "utf8"), "the original bytes\n", "the linked file is unchanged");
  } finally {
    tree.remove();
  }
});


const OWNERSHIP: Ownership = { plugin: "agent-teams", pluginName: "Agent Teams", version: "0.1.0" };

test("a readable foreign file is the writer's to replace and the installer's to refuse", () => {
  const tree = tempTree("agent-teams-writer-");
  const FOREIGN = "another vendor's server, with no agent-teams header in it\n";
  const wanted = ownedBytesWithHeader("export function main() {\n  return 1;\n}\n", OWNERSHIP);
  const direct = join(tree.dir, "direct", "mcp-server.mjs");
  const installed = join(tree.dir, "installed", "mcp-server.mjs");
  tree.write(join("direct", "mcp-server.mjs"), FOREIGN);
  tree.write(join("installed", "mcp-server.mjs"), FOREIGN);
  try {
    // The writer's half. It looked at the file, the file answered with bytes, and the writer has no
    // policy about whose bytes they are: a file it can read is the caller's to replace.
    const written = writeFileIfChanged(direct, wanted, nodeWriteFs);
    assert.equal(written.wrote, true, "the writer replaced a readable file whose owner it never asked about");
    assert.deepEqual(Array.from(nodeWriteFs.read(direct) ?? []), Array.from(wanted), "and the path now holds the plugin's bytes");

    // The installer's half, over the same bytes. The header is asked before anything is written, and a
    // stranger's file is left exactly where it stood. That the two answers differ is the boundary
    // records, and neither half can be traded for the other: the writer cannot tell whose file this is,
    // and the installer cannot be reached by a caller who only wants bytes at a path.
    const refused = installOwnedFile({ path: installed, wanted, ownership: OWNERSHIP, fs: nodeWriteFs, readHeader: readOwnership });
    assert.equal(refused.status, "refused", "the layer that asks whose file it is says no to the same bytes");
    assert.match(refused.reason ?? "", /carries no agent-teams ownership header/, "and it names the ownership conflict as the cause");
    assert.equal(readFileSync(installed, "utf8"), FOREIGN, "so the stranger's file stands exactly as it was");
  } finally {
    tree.remove();
  }
});



/**
 * The pairing refusal, with the two things that make it a refusal rather than a read that failed: it
 * names the path it left alone and says which way the answer stopped being current, and it never blames
 * a read, because the refusal happens before anything was read, written or made.
 */



test("a policy write that keeps its answer decides from it, asks nothing more, and says which look it used", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  tree.write("work.mjs", "the bytes on disk\n");
  const inner = recordingRealFs();
  let reads = 0;
  const fs: WriteFs = { ...inner.fs, read: (at) => { reads += 1; return inner.fs.read(at); } };
  try {
    const issued = preWriteState(path, fs);
    assert.equal(reads, 1, "the question itself costs one read");
    const wrote = writeObservedFile({ path, bytes: "the bytes wanted now\n", fs, observed: issued });
    assert.equal(wrote.wrote, true, "the current answer carries the write");
    assert.equal(wrote.reobserved, false, "and the outcome says so, rather than leaving the caller to guess");
    assert.equal(reads, 1, "the write asked the filesystem nothing beyond the answer it was handed");

    // The no-op says the file already holds these bytes, and the field says whose look that claim is.
    const stillCurrent = preWriteState(path, fs);
    const mark = inner.ops.length;
    const noop = writeObservedFile({ path, bytes: "the bytes wanted now\n", fs, observed: stillCurrent });
    assert.equal(noop.wrote, false, "identical bytes are no work");
    assert.equal(noop.reason, "the file already holds these bytes", "in the writer's accepted words");
    assert.equal(noop.reobserved, false, "and the claim is about the answer it was handed");
    assert.deepEqual(inner.ops.slice(mark), [], "a no-op makes nothing at all, the parent folder included");

    // A caller with no answer of its own gets its own look, and the outcome says that too.
    const fresh = writeFileIfChanged(path, "the bytes wanted now\n", fs);
    assert.equal(fresh.wrote, false, "still identical, still nothing to do");
    assert.equal(fresh.reobserved, true, "and this time the claim rests on the writer's own look at the path");
  } finally {
    tree.remove();
  }
});





/**
 * The permission bits, at the writer's own door.
 *
 * A write leaves two things at a path: the bytes it was handed and the bits it decided to leave. Both
 * come out of the one answer the record holds, because a bits question asked of the *name* follows a
 * final-component link, and a rival that can write the directory can point the name at a world-readable
 * file between the answer and the write. The guarantee is that the bits applied came from the same look
 * the rest of the decision came from, and that the bits left on disk are ones the read-back can attest on
 * the file that was actually written.
 */

test("a name pointed at a 0o666 file at the moment of the write leaves the bits the record knew", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  const wide = join(tree.dir, "world-readable.txt");
  tree.write("work.mjs", "the bytes as their owner keeps them\n", 0o600);
  tree.write("world-readable.txt", "a file anybody on this machine may read\n", 0o666);
  const { fs, ops } = recordingRealFs();
  try {
    const issued = preWriteState(path, fs);
    assert.equal(issued.kind, "read", "the answer is bytes in hand, taken while the name was still a file");
    // The rival acts after the answer was paid for: the name is turned into a link at the wide file.
    // A mode read at write time would be the wide file's, and the rename would leave a private
    // document world-readable while the answer said `installed`.
    unlinkSync(path);
    symlinkSync(wide, path);
    const mark = ops.length;
    const outcome = writeObservedFile({ path, bytes: WANTED, fs, observed: issued });
    assert.equal(outcome.wrote, true, "the answer this run holds is the current one, so the write goes ahead");
    assert.equal(outcome.mode, 0o600, "the bits applied are the ones the record brought, not the ones down the link");
    assert.equal(nodeWriteFs.mode(path), 0o600, "and the file standing at the name really carries them");
    assert.equal(readFileSync(wide, "utf8"), "a file anybody on this machine may read\n", "the file the link pointed at is untouched");
    assert.equal(nodeWriteFs.mode(wide), 0o666, "and nobody widened its bits either");
    assert.deepEqual(ops.slice(mark).filter((op) => op.startsWith("chmod")), [], "no permission was ever set by pathname");
  } finally {
    tree.remove();
  }
});
test("a name turned into a link between the entry question and the bits question is refused, not answered from the link", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  const wide = join(tree.dir, "world-readable.txt");
  tree.write("work.mjs", "the bytes as their owner keeps them\n", 0o600);
  tree.write("world-readable.txt", "a file anybody on this machine may read\n", 0o666);
  const inner = recordingRealFs();
  let turned = false;
  // The rival writes the directory between the two looks that make up one answer: the entry said a file,
  // and by the time the bits are asked the name is a link at a world-readable file. A bits question
  // answered of the *name* would return the link's own permission bits, which on this system are 0o777,
  // and the run would install a private file at them and call that `installed`.
  const fs: WriteFs = {
    ...inner.fs,
    read: (at) => {
      const bytes = nodeWriteFs.read(at);
      if (at === path && !turned) {
        turned = true;
        unlinkSync(path);
        symlinkSync(wide, path);
      }
      return bytes;
    },
  };
  try {
    assert.throws(
      () => writeFileIfChanged(path, WANTED, fs),
      (error: unknown) => error instanceof WriteModeUnknown,
      "the run said the bits could not be learned rather than learning them down somebody else's link",
    );
    assert.ok(turned, "the name was never turned into a link, so this test measured an ordinary write");
    assert.deepEqual(inner.ops, [], "no folder, no temp file and no rename: the refusal happened before any of them");
    assert.ok(lstatSync(path).isSymbolicLink(), "the rival's link still stands at the name");
    assert.equal(nodeWriteFs.mode(wide), 0o666, "and the world-readable file was not widened further, nor used for anything");
  } finally {
    tree.remove();
  }
});

test("a file widened between the answer and the write is left at the bits the answer knew", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  tree.write("work.mjs", "the bytes as their owner keeps them\n", 0o600);
  const { fs, ops } = recordingRealFs();
  try {
    const issued = preWriteState(path, fs);
    // No link involved: the rival simply widens the file itself after the answer was paid for. A write
    // that resolved the bits by looking at the path now would take the widened ones, and the read-back
    // would agree with them, because the file it opened really does carry them.
    chmodSync(path, 0o666);
    const mark = ops.length;
    const outcome = writeObservedFile({ path, bytes: WANTED, fs, observed: issued });
    assert.equal(outcome.wrote, true, "the answer is current, so the write goes ahead");
    assert.equal(outcome.mode, 0o600, "the bits decided are the ones this run brought with it, not the rival's");
    assert.equal(nodeWriteFs.mode(path), 0o600, "and that is what the renamed file actually carries");
    assert.equal(readFileSync(path, "utf8"), WANTED, "the bytes are the ones this run was asked to leave");
    assert.deepEqual(ops.slice(mark).filter((op) => op.startsWith("chmod")), [], "no permission was set by pathname");
  } finally {
    tree.remove();
  }
});

test("a name that is a link when its bits would be learned is refused before anything is made", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  const held = join(tree.dir, "elsewhere.mjs");
  tree.write("elsewhere.mjs", "the bytes the link leads to\n", 0o600);
  symlinkSync(held, join(tree.dir, "work.mjs"));
  const { fs, ops } = recordingRealFs();
  try {
    assert.throws(
      () => writeFileIfChanged(path, WANTED, fs),
      (error: unknown) =>
        error instanceof WriteModeUnknown &&
        /link/.test(error.causeText) &&
        !/read back|could not be read|cannot confirm|unverified/.test(error.message),
      "the run says the bits could not be learned without following the link, and never a read that failed",
    );
    assert.deepEqual(ops, [], "nothing was made: no folder, no temp file, no rename, not even a question of its own");
    assert.ok(lstatSync(path).isSymbolicLink(), "the owner's own link stands exactly where it stood");
    assert.equal(readFileSync(held, "utf8"), "the bytes the link leads to\n", "and the file under it is untouched");
  } finally {
    tree.remove();
  }
});

test("rewriting an executable file preserves its observed mode", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  tree.write("work.mjs", "old bytes\n", 0o755);
  try {
    const outcome = writeFileIfChanged(path, WANTED, nodeWriteFs);
    assert.equal(outcome.wrote, true);
    assert.equal(outcome.mode, 0o755);
    assert.equal(nodeWriteFs.mode(path), 0o755);
    assert.equal(readFileSync(path, "utf8"), WANTED);
  } finally {
    tree.remove();
  }
});

test("a caller-chosen mode needs no bits question at write time, and the answer says so", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "team-cli.mjs");
  tree.write("team-cli.mjs", "#!/usr/bin/env node\n// the old build\n", 0o600);
  const inner = recordingRealFs();
  const bitsAsked: string[] = [];
  const fs: WriteFs = { ...inner.fs, mode: (at) => { bitsAsked.push(at); return nodeWriteFs.mode(at); } };
  try {
    const issued = preWriteState(path, fs);
    bitsAsked.length = 0;
    const outcome = writeObservedFile({ path, bytes: "#!/usr/bin/env node\n// the new build\n", fs, desiredMode: 0o755, observed: issued });
    assert.equal(outcome.wrote, true, "the file was replaced");
    assert.equal(outcome.reobserved, false, "the whole decision, bits included, came from the answer it was handed");
    assert.deepEqual(bitsAsked, [], `no bits question was asked of the path once the answer was in hand: ${JSON.stringify(bitsAsked)}`);
    assert.equal(outcome.mode, 0o755, "and the bits it says it left are the caller's, not the file's");
    assert.equal(nodeWriteFs.mode(path), 0o755, "which is what the file on disk carries");
  } finally {
    tree.remove();
  }
});

test("a record that learned no bits answers the write on its own, and the path is asked no second bits question", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  const wide = join(tree.dir, "world-readable.txt");
  tree.write("work.mjs", "the bytes as their owner keeps them\n", 0o600);
  tree.write("world-readable.txt", "a file anybody on this machine may read\n", 0o666);
  const probe = silentBitsFs(path, wide);
  try {
    const issued = preWriteState(path, probe.fs);
    assert.ok(probe.flipped(), "the name was never turned into a link, so this measured an ordinary answer");
    assert.equal(issued.kind, "read", "bytes are in hand, taken while the name was still a file");
    assert.deepEqual(probe.bitsAsked, [path], "the answer asks the bits question once, and it comes back nothing");
    // The rival puts a regular file back at the wide bits. A bits question asked from here on would
    // answer 0o666, which is the one answer a write must never come to own by looking at the name.
    unlinkSync(path);
    tree.write("work.mjs", "the bytes as their owner keeps them\n", 0o666);
    probe.bitsAsked.length = 0;
    const mark = probe.ops.length;
    assert.throws(
      () => writeObservedFile({ path, bytes: WANTED, fs: probe.fs, observed: issued }),
      (error: unknown) => error instanceof WriteModeUnknown,
      "a run with no bits of its own to leave behind refuses, rather than asking the name whose bits to apply",
    );
    assert.deepEqual(probe.bitsAsked, [], `the write asked the path no bits question of its own: ${JSON.stringify(probe.bitsAsked)}`);
    assert.deepEqual(probe.ops.slice(mark), [], "no folder, no temp file and no rename followed the refusal");
    assert.equal(nodeWriteFs.mode(path), 0o666, "and the file the rival left stands at the bits the rival chose");
  } finally {
    tree.remove();
  }
});

test("a byte-equal file under a record that learned no bits is the no-op, and the no-op asks the path no bits question", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  const wide = join(tree.dir, "world-readable.txt");
  tree.write("work.mjs", WANTED, 0o600);
  tree.write("world-readable.txt", "a file anybody on this machine may read\n", 0o666);
  const probe = silentBitsFs(path, wide);
  try {
    const issued = preWriteState(path, probe.fs);
    assert.ok(probe.flipped(), "the name was never turned into a link, so this measured an ordinary answer");
    assert.deepEqual(probe.bitsAsked, [path], "the answer asks the bits question once, and it comes back nothing");
    // The same widened file stands at the name now, and the record's bytes still match it. The decision
    // is the record's either way, and a bits question asked here would be answered by the rival's file.
    unlinkSync(path);
    tree.write("work.mjs", WANTED, 0o666);
    probe.bitsAsked.length = 0;
    const outcome = writeObservedFile({ path, bytes: WANTED, fs: probe.fs, observed: issued });
    assert.equal(outcome.wrote, false, "the bytes in the record match, so nothing is renamed");
    assert.equal(outcome.reason, "the file already holds these bytes", "in the writer's accepted words for the no-op");
    assert.equal(outcome.mode, undefined, "and the answer carries no bits, because this run settled on none");
    assert.deepEqual(probe.bitsAsked, [], `the no-op asked the path no bits question of its own: ${JSON.stringify(probe.bitsAsked)}`);
    assert.deepEqual(probe.ops, [], "a run that left the file alone made no folder and no temp file");
    assert.equal(nodeWriteFs.mode(path), 0o666, "and the file stands at the bits it was left with, untouched by this run");
  } finally {
    tree.remove();
  }
});

test("a write onto proven absence asks the path no second question, even when a file appeared", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "mcp-server.mjs");
  const inner = recordingRealFs();
  const reads: string[] = [];
  const fs: WriteFs = { ...inner.fs, read: (at) => { reads.push(at); return nodeWriteFs.read(at); } };
  try {
    const issued = preWriteState(path, fs);
    assert.equal(issued.kind, "absent", "the filesystem itself answered that the name is not there");
    reads.length = 0;
    // A file appears in the window carrying exactly the bytes this call was asked to leave. Going back
    // to the name for them would let a reading the record never took turn this into a no-op.
    writeFileSync(path, WANTED);
    const outcome = writeObservedFile({ path, bytes: WANTED, fs, observed: issued });
    assert.equal(outcome.reobserved, false, "the decision is the answer's, so the answer says whose it was");
    assert.equal(outcome.wrote, true, "and the run that renamed its own bytes says it renamed them");
    assert.deepEqual(reads, [], `absence was answered once: the write did not ask the name for bytes again: ${JSON.stringify(reads)}`);
  } finally {
    tree.remove();
  }
});

test("the bits a write decided on travel with its answer, whichever ending it took", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  tree.write("work.mjs", "the first bytes\n", 0o640);
  const { fs } = recordingRealFs();
  try {
    const replaced = writeFileIfChanged(path, "the second bytes\n", fs);
    assert.equal(replaced.wrote, true, "the file was replaced");
    assert.equal(replaced.mode, 0o640, "and the answer carries the group-readable bits it inherited from the record");
    assert.equal(nodeWriteFs.mode(path), 0o640, "which is what the file on disk carries");
    const same = writeFileIfChanged(path, "the second bytes\n", fs);
    assert.equal(same.wrote, false, "the byte-equal run is the no-op");
    assert.equal(same.mode, 0o640, "and it says which bits it compared when it decided to leave the file alone");
  } finally {
    tree.remove();
  }
});

test("a temp name the open refused is a name taken, and a temp file this call wrote is its own", () => {
  const tree = tempTree("agent-teams-writer-");
  const path = join(tree.dir, "work.mjs");
  tree.write("work.mjs", "the bytes on disk\n", 0o600);
  const taken = (): WriteFs => ({
    ...nodeWriteFs,
    createExclusive: () => {
      throw Object.assign(new Error("EEXIST: file already exists, open"), { code: "EEXIST" });
    },
  });
  const renameFailed = (): WriteFs => ({
    ...nodeWriteFs,
    rename: () => {
      throw new Error("the rename did not land");
    },
  });
  try {
    assert.throws(
      () => writeFileIfChanged(path, WANTED, taken()),
      (error: unknown) =>
        error instanceof WriteFailure &&
        /The temp name \S+ was already taken and this call wrote nothing to it/.test(error.message) &&
        !/This call's temp file was/.test(error.message),
      "a name this call never wrote a byte to is not called this call's temp file",
    );
    assert.throws(
      () => writeFileIfChanged(path, WANTED, renameFailed()),
      (error: unknown) =>
        error instanceof WriteFailure &&
        /This call's temp file was \S+; nothing was removed/.test(error.message) &&
        !/was already taken/.test(error.message),
      "a name this call did write to is named as its own residue",
    );
  } finally {
    tree.remove();
  }
});

test("a read-back that has bits to attest asks one question of the file, and asks the byte question not at all", () => {
  const asked: string[] = [];
  const wanted = new TextEncoder().encode(WANTED);
  const probe: PathProbe = {
    entry: (at) => { asked.push(`entry ${at}`); return { kind: "file" }; },
    readNoFollow: (at) => { asked.push(`readNoFollow ${at}`); return wanted; },
    observeFile: (at) => { asked.push(`observeFile ${at}`); return { bytes: wanted, mode: 0o600 }; },
  };

  assert.equal(readBack("/tree/work.mjs", wanted, probe, 0o600), "holds-these-bytes", "both halves came back, so the pair is attested");
  assert.deepEqual(
    asked,
    ["entry /tree/work.mjs", "observeFile /tree/work.mjs"],
    `a look that attests bits asks the entry question and then the one question that answers both halves: ${JSON.stringify(asked)}`,
  );

  // A look with no bits to attest has no business pairing anything, so it asks the byte question alone.
  asked.length = 0;
  assert.equal(readBack("/tree/work.mjs", wanted, probe), "holds-these-bytes");
  assert.deepEqual(asked, ["entry /tree/work.mjs", "readNoFollow /tree/work.mjs"], `the byte question is asked by name and the pair question is not asked at all: ${JSON.stringify(asked)}`);
});

test("bytes from one file and bits from another cannot be reported as one attested pair", () => {
  const wanted = new TextEncoder().encode(WANTED);
  const other = new TextEncoder().encode(SEALED);
  const asked: string[] = [];
  // A rival has pointed the name at its own file since the writer looked. Answered as two separate
  // questions, this adapter gives the bytes of the file this call wrote and the bits of the file the name
  // reaches now, which is a pair that describes no file at all. Answered as one question, it answers with
  // the one file its descriptor reached: the rival's bytes under the rival's bits.
  const fs: WriteFs = {
    ...nodeWriteFs,
    entry: () => ({ kind: "file" }),
    readNoFollow: () => { asked.push("readNoFollow"); return wanted; },
    mode: () => { asked.push("mode"); return 0o644; },
    observeFile: () => { asked.push("observeFile"); return { bytes: other, mode: 0o644 }; },
  };

  assert.equal(
    readBack("/tree/work.mjs", wanted, fs, 0o644),
    "holds-other-bytes",
    "this file's bytes under that file's bits is the success this question exists to refuse",
  );
  assert.deepEqual(
    asked,
    ["observeFile"],
    `the two single questions are never asked, because between them the name can be pointed anywhere: ${JSON.stringify(asked)}`,
  );
});

test("the real filesystem takes both halves of the answer off one descriptor, so no one can swap the name between them", () => {
  const tree = tempTree("agent-teams-one-open-");
  try {
    const path = tree.write("work.mjs", WANTED, 0o600);
    const seen = nodeWriteFs.observeFile(path);
    assert.ok(seen !== undefined, "a regular file answers both halves");
    assert.equal(new TextDecoder().decode(seen.bytes), WANTED, "the bytes it held");
    assert.equal(seen.mode, 0o600, "and the bits of that same opened file, taken off that same open");
    assert.deepEqual(
      nodeWriteFs.readNoFollow(path),
      seen.bytes,
      "the byte question is the bytes half of the same look, so the two questions cannot disagree about which file they reached",
    );

    // A name turned into a link answers neither half, rather than answering for the file below it.
    const wide = tree.write("wide.mjs", WANTED, 0o666);
    unlinkSync(path);
    symlinkSync(wide, path);
    assert.equal(nodeWriteFs.observeFile(path), undefined, "the link refuses the open outright, so no half of the answer is given");

  } finally {
    tree.remove();
  }
});

test("a create reports the bits it settled on, which are the bits the file on disk carries", () => {
  const tree = tempTree("agent-teams-create-mode-");
  try {
    const path = join(tree.dir, "new-team.team.json");
    const created = createFileIfAbsent(path, WANTED, nodeWriteFs);
    assert.equal(created.status, "created", JSON.stringify(created));
    if (created.status !== "created") throw new Error("the create answered something else");
    assert.equal(created.mode, 0o644, "the create reports the bits it set with `fchmod` on the descriptor its exclusive open made");
    assert.equal(nodeWriteFs.mode(path), created.mode, "and the file on disk carries what the create says it settled on");
  } finally {
    tree.remove();
  }
});
