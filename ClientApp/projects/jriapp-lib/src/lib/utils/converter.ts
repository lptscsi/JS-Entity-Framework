import { Utils } from '../public-api';

/** Converts values between an Angular control and its model. */
export interface IConverter {
  /** Converts a control value into the model representation. */
  convertToSource(val: any, param: any): any;
  /** Converts a model value for display in a control. */
  convertToTarget(val: any, param: any): any;
}

const utils = Utils, { isNt, isNumber } = utils.check, { format, stripNonNumeric, formatNumber } = utils.str,
    { round } = utils.core, { strToDate, dateToStr } = utils.dates;

/** Numeric conversion modes accepted by the general number converter. */
export const NUM_CONV = {
  /** Use the default number format. */
  None: 0,
  /** Use whole-number conversion. */
  Integer: 1,
  /** Use decimal conversion. */
  Decimal: 2,
  /** Use floating-point conversion. */
  Float: 3,
  /** Use small-integer conversion. */
  SmallInt: 4 };

const dateFormat = 'YYYY-MM-DD', decimalPoint = '.', thousandSep = ' ', decPrecision = 2;

/** BaseConverter passes values through and normalizes missing display values to null. */
export class BaseConverter implements IConverter {
    /** Returns the control value unchanged. */
    convertToSource(val: any, _param: any): any {
        return val;
    }
    /** Returns null for a missing value and otherwise preserves the model value. */
    convertToTarget(val: any, _param: any): any {
        return (isNt(val)) ? null : val;
    }
}
/** Shared default converter for form bindings. */
export const baseConverter = new BaseConverter();

/** DateConverter converts between a date-only display string and a model date. */
export class DateConverter implements IConverter {
    /** Parses the configured date format and returns null for empty input. */
    convertToSource(val: any, _param: any): Date {
        if (!val) {
            return null;
        }
      return dateTimeConverter.convertToSource(val, dateFormat);
    }
    /** Formats a calendar date or returns an empty string for a missing date. */
    convertToTarget(val: any, _param: any): string {
        if (isNt(val)) {
            return "";
        }
        return dateTimeConverter.convertToTarget(val, dateFormat);
    }
    /** Returns a diagnostic label for this object. */
    toString() {
        return "DateConverter";
    }
}
/** Shared date-only converter for form bindings. */
export const dateConverter = new DateConverter();

/** DateTimeConverter converts between formatted date and time text and a model date. */
export class DateTimeConverter implements IConverter {
  /** Parses the control text using the requested date and time format. */
  convertToSource(val: string, param: string): Date {
    const res = strToDate(val, param);
    return res;
  }
  /** Formats the model date and time for display. */
  convertToTarget(val: Date, param: string): string {
    const res = dateToStr(val, param);
    return res;
  }
  /** Returns a diagnostic label for this object. */
  toString() {
    return "DateTimeConverter";
  }
}
/** Shared date and time converter for form bindings. */
export const dateTimeConverter = new DateTimeConverter();

/** NumberConverter handles localized numeric input and display precision. */
export class NumberConverter implements IConverter {
    /** Parses numeric input using the configured separators. */
    convertToSource(val: any, param: any): number {
        if (isNt(val)) {
            return null;
        }
        const dp = decimalPoint;
        let prec = 4;
        let value = val.replace(thousandSep, "");
        value = value.replace(dp, ".");
        value = stripNonNumeric(value);
        if (value === "") {
            return null;
        }
        let num: number = null;
        switch (param) {
            case NUM_CONV.SmallInt:
                num = parseInt(value, 10);
                break;
            case NUM_CONV.Integer:
                num = parseInt(value, 10);
                break;
            case NUM_CONV.Decimal:
                prec = decPrecision;
                num = round(parseFloat(value), prec);
                break;
            case NUM_CONV.Float:
                num = parseFloat(value);
                break;
            default:
                num = Number(value);
                break;
        }

      if (!isNumber(num)) {
        throw new Error("Invalid number" + num);
      }
        return num;
    }
    /** Formats a numeric value using the configured separators. */
    convertToTarget(val: any, param: any): string {
        if (isNt(val)) {
            return "";
        }
        const dp = decimalPoint;
        let prec: number;
        switch (param) {
            case NUM_CONV.Integer:
                prec = 0;
                return formatNumber(val, prec, dp, thousandSep);
            case NUM_CONV.Decimal:
                prec = decPrecision;
                return formatNumber(val, prec, dp, thousandSep);
            case NUM_CONV.SmallInt:
                prec = 0;
                return formatNumber(val, prec, dp, "");
            case NUM_CONV.Float:
                // float number type preserves all number precision
                return formatNumber(val, null, dp, thousandSep);
            default:
                return formatNumber(val, null, dp, thousandSep);
        }
    }
    /** Returns a diagnostic label for this object. */
    toString() {
        return "NumberConverter";
    }
}
/** Shared numeric converter for form bindings. */
export const numberConverter = new NumberConverter();

/** IntegerConverter applies whole-number formatting through the shared numeric converter. */
export class IntegerConverter implements IConverter {
    /** Parses integer input using the configured separators. */
    convertToSource(val: any, _param: any): number {
        return numberConverter.convertToSource(val, NUM_CONV.Integer);
    }
    /** Formats an integer using the configured separators. */
    convertToTarget(val: any, _param: any): string {
        return numberConverter.convertToTarget(val, NUM_CONV.Integer);
    }
    /** Returns a diagnostic label for this object. */
    toString() {
        return "IntegerConverter";
    }
}
/** Shared integer converter for form bindings. */
export const integerConverter = new IntegerConverter();

/** SmallIntConverter uses the small-integer mode of the shared numeric converter. */
export class SmallIntConverter implements IConverter {
    /** Parses small integer input using the configured separators. */
    convertToSource(val: any, _param: any): number {
        return numberConverter.convertToSource(val, NUM_CONV.SmallInt);
    }
    /** Formats a small integer value using the configured separators. */
    convertToTarget(val: any, _param: any): string {
        return numberConverter.convertToTarget(val, NUM_CONV.SmallInt);
    }
    /** Returns a diagnostic label for this object. */
    toString() {
        return "SmallIntConverter";
    }
}
/** Shared small integer converter for form bindings. */
export const smallIntConverter = new SmallIntConverter();

/** DecimalConverter applies decimal precision through the shared numeric converter. */
export class DecimalConverter implements IConverter {
    /** Parses decimal input using the configured separators. */
    convertToSource(val: any, _param: any): number {
        return numberConverter.convertToSource(val, NUM_CONV.Decimal);
    }
    /** Formats a decimal value using the configured separators. */
    convertToTarget(val: any, _param: any): string {
        return numberConverter.convertToTarget(val, NUM_CONV.Decimal);
    }
    /** Returns a diagnostic label for this object. */
    toString() {
        return "DecimalConverter";
    }
}
/** Shared decimal converter for form bindings. */
export const decimalConverter = new DecimalConverter();

/** FloatConverter uses the floating-point mode of the shared numeric converter. */
export class FloatConverter implements IConverter {
    /** Parses floating-point input using the configured separators. */
    convertToSource(val: any, _param: any): number {
        return numberConverter.convertToSource(val, NUM_CONV.Float);
    }
    /** Formats a floating-point value using the configured separators. */
    convertToTarget(val: any, _param: any): string {
        return numberConverter.convertToTarget(val, NUM_CONV.Float);
    }
    /** Returns a diagnostic label for this object. */
    toString() {
        return "FloatConverter";
    }
}
/** Shared floating-point converter for form bindings. */
export const floatConverter = new FloatConverter();

