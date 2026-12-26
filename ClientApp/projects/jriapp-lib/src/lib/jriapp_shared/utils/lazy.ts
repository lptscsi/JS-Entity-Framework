/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { IDisposable } from "../int";
import { Checks } from "./checks";

const { isNt } = Checks;

/** Creates the value requested by a lazy holder. */
export type TValueFactory<T> = () => T;

/** Lazy defers construction until the first read and reuses the result. */
export class Lazy<T extends object> implements IDisposable {
    private _val: T | null | undefined = null;
    private _factory: TValueFactory<T> | null;

    constructor(factory: TValueFactory<T>) {
        this._factory = factory;
        if (!this._factory) {
            throw new Error("Lazy: Invalid value factory");
        }
    }
    /** Releases the lazy holder and its retained value. */
    dispose(): void {
        if (this.IsValueCreated) {
            if ("dispose" in this._val!) {
                (this._val as unknown as IDisposable).dispose();
            }
        }
        this._val = void 0;
        this._factory = null;
    }
    /** Returns the stored value, invoking the factory on first access. */
    get Value(): T | null | undefined {
        if (this._val === null && this._factory) {
            this._val = this._factory();
            if (isNt(this._val)) {
                throw new Error("Lazy: the value factory did'not returned an object");
            }
            // release the reference
            this._factory = null;
        }

        return this._val;
    }
    /** Whether the factory has already supplied a value. */
    get IsValueCreated(): boolean {
        return !isNt(this._val);
    }
    /** Whether this instance has finished cleanup. */
    getIsDisposed(): boolean {
        return this._val === void 0;
    }
}
