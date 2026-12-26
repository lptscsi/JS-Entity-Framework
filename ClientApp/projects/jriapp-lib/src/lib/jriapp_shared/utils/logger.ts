/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */

/** LOGGER sends diagnostic messages to the configured logging destination. */
export class LOGGER {
    /** Writes a diagnostic message. */
    static log(str: string): void {
        console.log(str);
    }
    /** Reports a warning to the log. */
    static warn(str: string): void {
        console.warn(str);
    }
    /** Reports a failure to the log. */
    static error(str: string): void {
        console.error(str);
    }
}
