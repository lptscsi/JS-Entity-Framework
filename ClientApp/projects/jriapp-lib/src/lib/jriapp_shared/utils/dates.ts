/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { StringUtils } from "./strutils";
import { Checks } from "./checks";
import { ERRS } from "../../lang";

const { isNt } = Checks, { format: formatStr } = StringUtils;

/** Units accepted by date arithmetic. */
export const enum TIME_KIND {
    /** Calendar years. */
    YEAR = "year",
    /** Calendar months. */
    MONTH = "month",
    /** Seven-day intervals. */
    WEEK = "week",
    /** Calendar days. */
    DAY = "day",
    /** Hours of elapsed time. */
    HOUR = "hour",
    /** Minutes of elapsed time. */
    MINUTE = "minute",
    /** Seconds of elapsed time. */
    SECOND = "second"
}

/** Calendar periods supported by the boundary helpers. */
export type TIME_RANGE = TIME_KIND.YEAR | TIME_KIND.MONTH | TIME_KIND.WEEK | TIME_KIND.DAY;

function strToDate(val: string, format: string = "YYYYMMDD"): Date | null {
    if (!val) {
        return null;
    }

    const d = dayjs(val, format, true);

    if (!d.isValid()) {
        throw new Error(formatStr(ERRS.ERR_CONV_INVALID_DATE!, val));
    }
    return d.toDate();
}

function dateToStr(dt: Date, format: string = "YYYYMMDD"): string {
    if (isNt(dt)) {
        return "";
    }
    return dayjs(dt).format(format);
}

function add(dt: Date, val: number, period: TIME_KIND): Date {
    return dayjs(dt).add(val, period).toDate();
}

/** DateUtils parses, formats and adjusts dates using Day.js. */
export class DateUtils {
    /** Tests a date against the supplied format, defaulting to YYYYMMDD. */
    static isValid(val: string, format: string = "YYYYMMDD"): boolean {
        if (!val) {
            return false;
        }

        const d = dayjs(val, format, true);
        return d.isValid();
    }
    /** Parses formatted text into a date or returns null. */
    static readonly strToDate: (val: string, format?: string) => Date | null = strToDate;
    /** Creates a date parser with a fixed input format. */
    static strToDatePartial(format?: string) {
        return (val: string) => strToDate(val, format);
    }
    /** Formats the supplied date using a Day.js format. */
    static readonly dateToStr: (dt: Date, format?: string) => string = dateToStr;
    /** Creates a formatter with a fixed output format. */
    static dateToStrPartial(format?: string) {
        return (dt: Date) => dateToStr(dt, format);
    }
    /** Shifts a date by the supplied number of units. Use a negative amount to go back. */
    static readonly add: (dt: Date, val: number, period: TIME_KIND) => Date = add;
    /** Fixes the unit and returns a function accepting a date and amount together. */
    static addPartial1(period: TIME_KIND) {
        return (dt: Date, val: number) => add(dt, val, period);
    }
    /** Fixes the unit, then takes an amount and returns a function of the date. */
    static addPartial2(period: TIME_KIND) {
        return (val: number) => (dt: Date) => add(dt, val, period);
    }
    /** Fixes the unit, then takes a date and returns a function of the amount. */
    static addPartial3(period: TIME_KIND) {
        return (dt: Date) => (val: number) => add(dt, val, period);
    }
    /** Returns the start of the supplied local day. */
    static trim(dt: Date): Date {
        return dayjs(dt).startOf(TIME_KIND.DAY).toDate();
    }
    /** Returns the start of the current local day. */
    static today(): Date {
        return dayjs().startOf(TIME_KIND.DAY).toDate();
    }
    /** Returns the current date and time. */
    static now(): Date {
        return new Date();
    }
    /** Returns the start of the preceding day relative to the supplied date or today. */
    static yesterday(dt?: Date): Date {
        return dayjs(dt).startOf(TIME_KIND.DAY).add(-1, TIME_KIND.DAY).toDate();
    }
    /** Returns the start of the following day relative to the supplied date or today. */
    static tomorrow(dt?: Date): Date {
        return dayjs(dt).startOf(TIME_KIND.DAY).add(1, TIME_KIND.DAY).toDate();
    }
    /** Returns the first instant of the selected calendar period. */
    static startOf(period: TIME_RANGE, dt?: Date): Date {
        return dayjs(dt).startOf(period).toDate();
    }
    /** Returns the last instant of the selected calendar period. */
    static endOf(period: TIME_RANGE, dt?: Date): Date {
        return dayjs(dt).endOf(period).toDate();
    }
}
