/** Require a fixture element without disabling unchecked-index diagnostics. */
export function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Expected an element at index ${index}, got ${items.length} elements`);
  }
  return item;
}
