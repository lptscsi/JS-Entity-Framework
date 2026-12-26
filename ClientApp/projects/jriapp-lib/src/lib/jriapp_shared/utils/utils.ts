/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { CoreUtils } from "./coreutils";
import { DEBUG } from "./debug";
import { ERROR } from "./error";
import { LOGGER } from "./logger";
import { SysUtils } from "./sysutils";
import { AsyncUtils } from "./asyncutils";
import { StringUtils } from "./strutils";
import { Checks } from "./checks";
import { ArrayHelper } from "./arrhelper";
import { ITaskQueue, getTaskQueue } from "./queue";
import { DateUtils } from "./dates";

/** Utils groups framework services by the kind of operation they perform. */
export class Utils {
    /** Runtime value and capability checks. */
    static readonly check = Checks;
    /** Text matching, formatting and trimming helpers. */
    static readonly str = StringUtils;
    /** Array copying, indexing and mutation helpers. */
    static readonly arr = ArrayHelper;
    /** Object manipulation and function composition helpers. */
    static readonly core = CoreUtils;
    /** Promise coordination, delays and deferred execution. */
    static readonly async = AsyncUtils;
    /** Error routing and cancellation helpers. */
    static readonly err = ERROR;
    /** Diagnostic logging methods. */
    static readonly log = LOGGER;
    /** Runtime debugging controls. */
    static readonly debug = DEBUG;
    /** Property traversal and binding support. */
    static readonly sys = SysUtils;
    /** Shared scheduler for deferred framework callbacks. */
    static readonly queue: ITaskQueue = getTaskQueue();
    /** Date arithmetic, parsing and display formatting. */
    static readonly dates = DateUtils;
}
