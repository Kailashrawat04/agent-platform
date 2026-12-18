const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** Session ids become folder names, so only plain characters are allowed. */
export function assertSafeId(id: string): void {
  if (!SAFE_ID.test(id)) throw new Error(`Invalid session id: ${id}`);
}
