/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
const GUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const _undefined: undefined = void (0);

function isNt(a: any): a is void {
    return (a === null || a === _undefined);
}

function isFunc(a: any): a is (...args: any[]) => any {
    return (isNt(a)) ? false : ((typeof a === "function") || (typeof a === "object" && a instanceof Function));
}

function isString(a: any): a is string {
    return (isNt(a)) ? false : ((typeof a === "string") || (typeof a === "object" && a instanceof String));
}

function isNumber(a: any): a is Number {
    return (isNt(a)) ? false : (typeof a === "number" || (typeof a === "object" && a instanceof Number));
}

/** Checks identifies supported value types and common missing values. */
export class Checks {
    /** Shared undefined value for comparisons. */
    static readonly _undefined: undefined = _undefined;
    /** Tests whether an object exposes a named property. */
    static isHasProp(obj: any, prop: string): boolean {
        return (!obj) ? false : (prop in obj);
    }
    /** Tests specifically for null. */
    static isNull(a: any): a is void {
        return a === null;
    }
    /** Tests specifically for undefined. */
    static isUndefined(a: any): a is void {
        return a === _undefined;
    }
    /** Accepts either null or undefined. */
    static readonly isNt: (a: any) => a is void = isNt;
    /** Checks whether the value is an object. */
    static isObject(a: any): boolean {
        return (isNt(a)) ? false : (typeof a === "object");
    }
    /** Checks for an ordinary property map. */
    static isPlainObject(a: any): boolean {
        if (!!a && typeof a == 'object') {
            const proto = Object.getPrototypeOf(a);
            return proto === Object.prototype || proto === null;
        }

        return false;
    }
    /** Checks whether the value is text. */
    static readonly isString: (a: any) => a is string = isString;
    /** Tests whether a value can be called. */
    static readonly isFunc: (a: any) => a is (...args: any[]) => any = isFunc;
    /** Tests for a boolean value. */
    static isBoolean(a: any): a is boolean {
        return (isNt(a)) ? false : ((typeof a === "boolean") || (typeof a === "object" && a instanceof Boolean));
    }
    /** Recognizes date objects. */
    static isDate(a: any): a is Date {
        return (isNt(a)) ? false : (typeof a === "object" && a instanceof Date);
    }
    /** Tests for a number without converting text. */
    static readonly isNumber: (a: any) => a is Number = isNumber;
    /** Accepts a number or a string that converts to a number. */
    static isNumeric(a: any): a is Number {
        return isNumber(a) || (isString(a) && !isNaN(Number(a)));
    }
    /** Accepts only the lowercase strings "true" and "false". */
    static isBoolString(a: any): boolean {
        return (isNt(a)) ? false : (a === "true" || a === "false");
    }
    /** Tests whether the value matches the expected identifier format. */
    static isGuid(a: any): boolean {
        return isString(a) && GUID_RX.test(a);
    }
    /** Tests whether the value is an array. */
    static isArray<T>(a: any): a is Array<T> {
        return (!a) ? false : Array.isArray(a);
    }
    /** Functions can also implement the promise resolution protocol. */
    static isThenable(a: unknown): a is PromiseLike<unknown> {
        return a != null && (typeof a === "object" || typeof a === "function") &&
            "then" in a && isFunc(a.then);
    }
}
