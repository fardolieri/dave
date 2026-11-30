/**
 * Whether two lists hold the same items, in the same order: rows keyed by friend are not made anew for an equal list of
 * keys, and a memo that filters an equal list again tells nobody (Solid's UNSTABLE_MEMO_OUTPUT).
 */
export const sameItems = <T,>(a: readonly T[], b: readonly T[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
