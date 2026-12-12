export const MAX_OUTPUT_CHARS = 10_000;

export function truncate(text: string, max: number = MAX_OUTPUT_CHARS): string {
  if (text.length <= max) return text;
  const hidden = text.length - max;
  return `${text.slice(0, max)}\n...[output truncated, ${hidden} more characters]`;
}
