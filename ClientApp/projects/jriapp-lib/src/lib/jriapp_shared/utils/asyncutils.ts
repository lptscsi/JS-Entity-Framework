/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
    getTaskQueue, ITaskQueue
} from "./queue";
import { ERROR } from "./error";
import { Checks } from "./checks";

const { isString } = Checks;

/** Work that produces a value or a thenable after a delay. */
export type TDelayedFunc<T> = () => PromiseLike<T> | T;

/** AsyncUtils schedules work and combines asynchronous results using native promises. */
export class AsyncUtils {
    /** Observe settlement without replacing the promise returned to the caller. */
    static async onSettled(promise: PromiseLike<unknown>, cleanup: () => void): Promise<void> {
        try {
            await promise;
        } catch {
            // The caller handles the original rejection.
        } finally {
            try {
                cleanup();
            } catch (error) {
                ERROR.handleError(promise, error, promise);
            }
        }
    }

    /** Detach only work whose owner has already reported any failure. */
    static async observeReported(promise: PromiseLike<unknown> | undefined): Promise<void> {
        try {
            await promise;
        } catch {
            // Debounce or the database context owns error reporting.
        }
    }

    /** Creates a rejected promise carrying the optional failure reason. */
    static reject<T = never>(reason?: unknown): Promise<T> {
        return Promise.reject(reason);
    }

    /** Returns a fulfilled promise with no result. */
    static resolve(): Promise<void>;
    /** Returns a promise that adopts the supplied value or thenable. */
    static resolve<T>(value: T | PromiseLike<T>): Promise<Awaited<T>>;
    /** Returns a promise that adopts the supplied value or thenable. */
    static resolve<T>(value?: T | PromiseLike<T>): Promise<Awaited<T> | void> {
        return Promise.resolve(value);
    }

    /** Starts factories in order on the task queue and stops at the first failure. Array results are concatenated. */
    static async promiseSerial<T>(funcs: (() => PromiseLike<T>)[]): Promise<T[]> {
        // Snapshot the factories and skip holes, as the original reduce did.
        const steps = funcs.filter(() => true);
        // Keep the first factory on the JRIApp task queue.
        await new Promise<void>(resolve => getTaskQueue().enque(resolve));
        let results: T[] = [];
        for (const step of steps) {
            results = results.concat(await step());
        }
        return results;
    }

    /** Waits for every input and preserves input order. Rejects on the first failure. */
    static whenAll<T>(args: Array<T | PromiseLike<T>>): Promise<Awaited<T>[]> {
        return Promise.all(args);
    }

    /** Adopts the first input to settle, including a rejection. */
    static race<T>(args: Array<T | PromiseLike<T>>): Promise<Awaited<T>> {
        return Promise.race(args);
    }

    /** Returns the shared queue used for deferred framework work. */
    static getTaskQueue(): ITaskQueue {
        return getTaskQueue();
    }

    /** Waits for a zero-delay timer before continuing. */
    static delay(): Promise<void>;
    /**
     * Waits for the timer, then returns the value or runs the callback.
     * @param value A value or factory. A thrown error rejects the promise.
     * @param time Delay in milliseconds, defaulting to zero.
     */
    static delay<T>(value: TDelayedFunc<T> | T, time?: number): Promise<T>;
    /**
     * Waits for the timer, then returns the value or runs the callback.
     * @param value A value or factory. A thrown error rejects the promise.
     * @param time Delay in milliseconds, defaulting to zero.
     */
    static delay<T>(value?: TDelayedFunc<T> | T, time = 0): Promise<T | void> {
        return new Promise((resolve, reject) => {
            setTimeout(() => {
                try {
                    resolve(typeof value === "function" ? (value as TDelayedFunc<T>)() : value);
                } catch (error) {
                    reject(error);
                }
            }, time);
        });
    }

    /** Parses text on a timer and passes other values through. Invalid JSON rejects the promise. */
    static parseJSON<T = unknown>(res: string | T): Promise<T> {
        return AsyncUtils.delay<T>(() => isString(res) ? JSON.parse(res) : res);
    }
}
