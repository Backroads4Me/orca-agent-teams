// The field rules a team-file edit goes through, shared by the panel's form and the command
// line's write verbs.
//
// Edits apply to the file's own parsed object rather than to the validator's output, so a
// save that changes one field leaves every other key and its order as the person wrote it.
// Nothing here touches the filesystem or the validator: `src/worker/save-team.ts` judges and
// writes the result.

import { nameKey } from "./slots.ts";

/** What a field may be set to: text, a switch, or a list of relative folder paths. */
export type ProposalValue = string | boolean | readonly string[];

/** Which member a change means: by position when one is given, by name otherwise. */
export type MemberSelector = { name?: string; index?: number };

/** The member keys, in the order the schema declares them, that a new member is written with. */
export const MEMBER_KEY_ORDER = [
  "name",
  "whenToUse",
  "notFor",
  "agent",
  "model",
  "effort",
  "instructions",
  "writes",
  "folders",
  "selection",
  "enabled",
  "pinned",
  "icon",
  "color",
] as const;

/** The lead fields a change may set. A lead has no `whenToUse` and no `writes`. */
export const LEAD_FIELDS = [
  "name",
  "bot",
  "agent",
  "instructions",
  "dispatchSkill",
  "icon",
  "color",
] as const;

/** The team fields a change may set. */
export const TEAM_FIELDS = ["name", "description"] as const;

/** A member cannot be written without these, so clearing one is refused rather than blanked. */
export const REQUIRED_MEMBER_FIELDS = ["name", "whenToUse", "agent", "writes"] as const;

/** The same for the lead. */
export const REQUIRED_LEAD_FIELDS = ["name", "bot", "agent"] as const;

/** Why a member selector matched no single member. Each is a different caller error. */
export const EDIT_REFUSALS = [
  "member index out of range",
  "no member name given",
  "no member of that name",
  "several members hold that name",
] as const;

export type EditRefusal = (typeof EDIT_REFUSALS)[number];

/** The object a value must be read off, or an empty one when it is not an object at all. */
export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * What a caller needs in order to say why a member was not found, in its own words:
 * the name and the position as they were given, how many members there are, the names
 * the team holds, and the positions that hold the ambiguous one. The `reason` above is
 * the worker's sentence; a surface with pinned wording composes its own from this.
 */
export type MemberLocateDetail = {
  name: string;
  index?: number;
  count: number;
  names: readonly string[];
  indexes?: readonly number[];
};

/**
 * The member a change means.
 *
 * Names are compared trimmed and case-folded (`nameKey`), because that is how the validator
 * compares them and a difference in case is not a different member. Two members holding the
 * name is refused rather than guessed at: the validator already treats a duplicate name as a
 * broken file, and picking one of two indistinguishable members by position would be a coin
 * toss on which one the lead loses.
 */
export function locateMember(
  members: readonly unknown[],
  selector: MemberSelector,
): { at: number } | { refusal: EditRefusal; reason: string; detail: MemberLocateDetail } {
  const names = members.map((member) => String(asRecord(member)["name"] ?? ""));
  if (selector.index !== undefined) {
    const detail: MemberLocateDetail = { name: selector.name ?? "", index: selector.index, count: members.length, names };
    if (!Number.isInteger(selector.index) || selector.index < 0 || selector.index >= members.length) {
      return {
        refusal: "member index out of range",
        reason: `there is no member at index ${String(selector.index)}; the team holds ${String(members.length)}`,
        detail,
      };
    }
    return { at: selector.index };
  }
  const key = nameKey(selector.name ?? "");
  if (key === undefined) {
    return {
      refusal: "no member name given",
      reason: "the change names no member to change",
      detail: { name: selector.name ?? "", count: members.length, names },
    };
  }
  const hits: number[] = [];
  members.forEach((member, at) => {
    if (nameKey(asRecord(member)["name"]) === key) hits.push(at);
  });
  if (hits.length === 1) return { at: hits[0] ?? -1 };
  if (hits.length === 0) {
    return {
      refusal: "no member of that name",
      reason: `no member is named ${JSON.stringify(selector.name ?? "")}; the team holds: ${names.length === 0 ? "(none)" : names.join(", ")}`,
      detail: { name: selector.name ?? "", count: members.length, names },
    };
  }
  return {
    refusal: "several members hold that name",
    reason: `${JSON.stringify(selector.name ?? "")} is held by ${String(hits.length)} members (indexes ${hits.join(", ")}); name the member by index`,
    detail: { name: selector.name ?? "", count: members.length, names, indexes: hits },
  };
}

/**
 * Set one field of one object, in place.
 *
 * Naming an optional field with an empty value removes the key rather than writing `""`: an
 * absent `model` means "the agent's own default", where an empty one is a model called
 * nothing. `enabled` has the one rule both the panel's switch and the command line's
 * `member enable|disable` go through, because two implementations of "enabled" could drift
 * into disagreeing about it.
 */
export function setField(
  target: Record<string, unknown>,
  name: string,
  value: ProposalValue,
  required: readonly string[],
): void {
  if (name === "enabled") {
    if (value === false) target["enabled"] = false;
    else delete target["enabled"];
    return;
  }
  // `pinned` is the mirror of `enabled`: absent means false, so only `true` is written.
  if (name === "pinned") {
    if (value === true) target["pinned"] = true;
    else delete target["pinned"];
    return;
  }
  if (isEmptyValue(value) && !required.includes(name)) {
    delete target[name];
    return;
  }
  target[name] = Array.isArray(value) ? [...value] : value;
}

/** Whether a value says nothing: the blank text and the empty list that mean "no value". */
function isEmptyValue(value: ProposalValue): boolean {
  if (typeof value === "string") return value === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}
