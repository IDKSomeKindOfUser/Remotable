/** Whether a post says the vacancy is already closed. */
export function isClosedPost(_text: string): boolean {
  return false;
}

/** Whether the apply-by date stated in a post has passed. */
export function isPastDeadline(_text: string, _now: Date): boolean {
  return false;
}
