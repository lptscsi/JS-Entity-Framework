/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */

/** Runs every cleanup step and rethrows the first failure. */
export function runAll(...steps: Array<() => void>): void {
  let first: { error: unknown } | undefined;
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      first ??= { error };
    }
  }
  if (first) {
    throw first.error;
  }
}
