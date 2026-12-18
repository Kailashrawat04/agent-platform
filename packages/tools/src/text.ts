export const MAX_OUTPUT_CHARS = 10_000;

export function truncate(text: string, max: number = MAX_OUTPUT_CHARS): string {
  if (text.length <= max) return text;
  const hidden = text.length - max;
  return `${text.slice(0, max)}\n...[output truncated, ${hidden} more characters]`;
}

/** Keep the start and the end of long text. Command errors usually appear at the end. */
export function truncateMiddle(text: string, max: number = MAX_OUTPUT_CHARS): string {
  if (text.length <= max) return text;
  const head = Math.ceil(max / 2);
  const tail = max - head;
  const hidden = text.length - max;
  return `${text.slice(0, head)}\n...[${hidden} characters truncated]...\n${text.slice(text.length - tail)}`;
}
