/**
 * Two host limits, two different failures, both reached only by a person typing a long value
 * into a team file. Orca validates a control's props by shape, and the two shapes it uses have
 * two ceilings. A label-shaped prop - a label, a placeholder, an option, a row's key - carries
 * 1,024 characters, and it fails worse than it looks: an oversized prop is not dropped on its
 * own, so a whole set of rows can go and Orca draws a placeholder in their place, and an
 * oversized ListItem key refuses the render outright. A text-shaped prop - a Textarea's `value`,
 * `defaultValue` and `maxLength` - and a text child carry the 16 KiB one text may hold; a text
 * node over that limit refuses the whole render ("text is too long"), so every text child is
 * clipped at 3000 characters, which is under the limit even where one character costs four
 * bytes. So label-shaped props - cells, labels, keys, titles, descriptions - go through
 * `clipProp`, a prompt box in the panel reaches to its own `MAX_PROMPT`, and nothing may
 * assume a length it did not measure.
 */
export const MAX_TEXT = 3_000;
export const MAX_PROP = 1_024;

export function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** A text child: 3,000 characters, under the 16 KiB a node may carry. */
export function clip(text: string): string {
  return cut(text, MAX_TEXT);
}

/** A prop the host validates: 1,024 characters, or Orca discards more than the one string. */
export function clipProp(text: string): string {
  return cut(text, MAX_PROP);
}
