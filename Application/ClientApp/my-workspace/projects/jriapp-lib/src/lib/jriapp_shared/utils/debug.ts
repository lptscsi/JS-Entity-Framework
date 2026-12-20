import { DEBUG_LEVEL } from "../consts";
import { DebugLevel } from "../int";

/** DEBUG provides optional runtime diagnostics. */
export class DEBUG {
    /** Checks whether the configured diagnostics call for a debugger break. */
    static checkStartDebugger(): void {
        if (DebugLevel === DEBUG_LEVEL.HIGH) {
            debugger;
        }
    }
    /** Reports whether debugging is enabled. */
    static isDebugging(): boolean {
        return DebugLevel > DEBUG_LEVEL.NONE;
    }
}
