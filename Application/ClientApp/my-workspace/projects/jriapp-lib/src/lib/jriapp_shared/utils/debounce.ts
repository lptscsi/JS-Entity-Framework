/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { IDisposable, TFunc } from "../int";
import { ERROR } from "./error";
import { Utils } from "./utils";

const error = ERROR, win = window, { check } = Utils, { _undefined } = check;

/** Debounce combines calls during a quiet interval and runs only the most recent callback. */
export class Debounce implements IDisposable {
  private _timer: any;
  private _interval: number;
  private _fn: TFunc | null;
  private _promise: Promise<any> | null = null;
  private _resolve: ((res: any) => void) | null = null;
  private _reject: ((err: any) => void) | null = null;

  constructor(interval: number = 0) {
    this._timer = null;
    this._interval = interval;
    this._fn = null;
  }
  /** Cancels pending work and prevents new callbacks from being scheduled. */
  dispose(): void {
    this.cancel();
    this._timer = void 0;
  }
  /**
   * Restarts the timer. Calls made before it fires share a promise and only the last callback runs.
   * @param fn Work to run after the quiet interval. The promise follows its outcome.
   * @throws If the callback is missing.
   */
  enque(fn: TFunc): Promise<void> {
    if (!fn) {
      throw new Error("Debounce enque: Invalid function argument");
    }
    if (this.getIsDisposed()) {
      return Promise.resolve();
    }

    // the last wins
    this._fn = fn;

    let promise = this._promise;

    if (!promise) {
      this._promise = new Promise((resolve_it, reject_it) => {
        this._resolve = resolve_it;
        this._reject = reject_it;
      });
      promise = this._promise;
    }


    if (!!this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }

    if (!this._timer) {
      const callback = async () => {
        const resolve = this._resolve, reject = this._reject, fn = this._fn;
        this._promise = null;
        this._reject = null;
        this._resolve = null;
        this._timer = null;
        this._fn = null;

        try {
          const result = fn?.();
          resolve?.(check.isThenable(result) ? await result : result);
        } catch (err) {
          reject?.(err);
          error.handleError(win, err, win);
        }
      };

      this._timer = setTimeout(callback, this._interval);
    }

    return promise;
  }
  /** Clears the timer and resolves the pending batch without running its callback. */
  cancel(): void {
    const resolve = this._resolve, timer = this._timer;

    this._promise = null;
    this._reject = null;
    this._resolve = null;
    this._timer = null;
    this._fn = null;

    if (!!timer) {
      clearTimeout(timer);
    }
    if (!!resolve) {
      resolve(_undefined);
    }
  }
  /** Quiet interval in milliseconds before the last callback runs. */
  get interval(): number {
    return this._interval;
  }
  /** Whether this instance has finished cleanup. */
  getIsDisposed(): boolean {
    return this._timer === void 0;
  }
}
