/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ERRS } from "../../lang";
import { DATA_TYPE } from "../collection/const";
import { IFieldInfo } from "../collection/int";
import { Utils } from "../utils/utils";
import { IValueUtils } from "./int";

const utils = Utils, { parseBool, getValue, setValue } = utils.core, { format } = utils.str,
    { _undefined, isArray, isDate, isString, isBoolean, isNumber, isNt } = utils.check;

function pad(num: number): string {
    if (num < 10) {
        return "0" + num;
    }
    return "" + num;
}

/** Formats a date using local date components. */
export function dateToString(dt: Date): string {
  return ("" + dt.getFullYear()) +
    "-" + pad(dt.getMonth() + 1) +
    "-" + pad(dt.getDate()) +
    "T" + pad(dt.getHours()) +
    ":" + pad(dt.getMinutes()) +
    ":" + pad(dt.getSeconds()) +
    "." + (dt.getMilliseconds() / 1000).toFixed(3).slice(2, 5) + "Z";
}

/** Formats a date using UTC components. */
export function dateToUTCString(dt: Date): string {
  return ("" + dt.getUTCFullYear()) +
    "-" + pad(dt.getUTCMonth() + 1) +
    "-" + pad(dt.getUTCDate()) +
    "T" + pad(dt.getUTCHours()) +
    ":" + pad(dt.getUTCMinutes()) +
    ":" + pad(dt.getUTCSeconds()) +
    "." + (dt.getUTCMilliseconds() / 1000).toFixed(3).slice(2, 5) + "Z";
}

/** Converts between typed field values and their serialized forms. */
export const ValueUtils: IValueUtils = {
    /** Converts a stored field value into a date. */
    valueToDate: function (val: string): Date | null {
        if (!val) {
            return null;
        }
        const dt = new Date(val);
        return dt;
    },
    /** Converts a date into the representation used by the field. */
    dateToValue: function (dt: Date): string | null {
        if (dt === null) {
            return null;
        }

        if (!isDate(dt)) {
            throw new Error(format(ERRS.ERR_PARAM_INVALID!, "dt", dt));
        }
        return dateToUTCString(dt);
    },
    /** Compares two field values using the field's data type. */
    compareVals: function (v1: any, v2: any, dataType: DATA_TYPE): boolean {
        if ((v1 === null && v2 !== null) || (v1 !== null && v2 === null)) {
            return false;
        }
        switch (dataType) {
            case 'DateTime':
            case 'Date':
            case 'Time':
                return (isDate(v1) && isDate(v2)) ? (v1.getTime() === v2.getTime()) : false;
            default:
                return v1 === v2;
        }
    },
    /** Encodes a typed value for the service. */
    stringifyValue: function (v: any, dataType: DATA_TYPE): string | null{
        let res: string | null= null;

        if (isNt(v)) {
            return res;
        }

        function conv(v: any): string | null {
            if (isDate(v)) {
                return ValueUtils.dateToValue(v);
            } else if (isArray(v)) {
                return JSON.stringify(v);
            } else if (isString(v)) {
                return v;
            } else {
                return JSON.stringify(v);
            }
        };
        let isOK = false;
        switch (dataType) {
            case 'None':
                res = conv(v);
                isOK = true;
                break;
            case 'String':
            case 'Guid':
                if (isString(v)) {
                    res = v;
                    isOK = true;
                }
                break;
            case 'Bool':
                if (isBoolean(v)) {
                    res = JSON.stringify(v);
                    isOK = true;
                }
                break;
            case 'Integer':
            case 'Decimal':
            case 'Float':
                if (isNumber(v)) {
                    res = JSON.stringify(v);
                    isOK = true;
                }
                break;
            case 'DateTime':
            case 'Date':
            case 'Time':
                if (isDate(v)) {
                    res = ValueUtils.dateToValue(v);
                    isOK = true;
                }
                break;
            case 'Binary':
                if (isArray(v)) {
                    res = JSON.stringify(v);
                    isOK = true;
                }
                break;
            default:
                throw new Error(format(ERRS.ERR_PARAM_INVALID!, "dataType", dataType));
        }

        if (!isOK) {
            throw new Error(format(ERRS.ERR_FIELD_WRONG_TYPE!, v, dataType));
        }
        return res;
    },
    /** Decodes a serialized field according to its declared type. */
    parseValue: function (v: string, dataType: DATA_TYPE): any {
        let res: any = null;

        if (v === _undefined || v === null) {
            return res;
        }
        switch (dataType) {
            case 'None':
                res = v;
                break;
            case 'String':
            case 'Guid':
                res = v;
                break;
            case 'Bool':
                res = parseBool(v);
                break;
            case 'Integer':
                res = parseInt(v, 10);
                break;
            case 'Decimal':
            case 'Float':
                res = parseFloat(v);
                break;
            case 'DateTime':
            case 'Date':
            case 'Time':
                res = ValueUtils.valueToDate(v);
                break;
            case 'Binary':
                res = JSON.parse(v);
                break;
            default:
                throw new Error(format(ERRS.ERR_PARAM_INVALID!, "dataType", dataType));
        }

        return res;
    }
};

/** Visits a field and returns context for its nested fields. */
export type WalkFieldCB<T> = (fld: IFieldInfo, name: string, parentRes?: T) => T;

/** Visits a field and its descendants, passing each parent's result to its children. */
export function fn_walkField<T>(fldName: string, fld: IFieldInfo, cb: WalkFieldCB<T>, parentRes?: T): void {
    if (fld.fieldType === 'Object') {
        const res = cb(fld, fldName, parentRes);

        // for object fields traverse their nested fields
        if (!!fld.nested && fld.nested.length > 0) {
            let nestedFld: IFieldInfo;
            const len = fld.nested.length;
            for (let i = 0; i < len; i += 1) {
                nestedFld = fld.nested[i];
                if (nestedFld.fieldType === 'Object') {
                    fn_walkField(fldName + "." + nestedFld.fieldName, nestedFld, cb, res);
                } else {
                    cb(nestedFld, fldName + "." + nestedFld.fieldName, res);
                }
            }
        }
    } else {
        cb(fld, fldName, parentRes);
    }
}

/** Helpers for traversing metadata and copying record values. */
export const CollUtils = {
    /** Resolves a field within a nested object. */
    getObjectField: function (name: string, flds: IFieldInfo[]): IFieldInfo {
        const arrFlds = flds.filter((f) => { return f.fieldName === name; });
        if (!arrFlds || arrFlds.length !== 1) {
            throw new Error(format(ERRS.ERR_ASSERTION_FAILED!, "arrFlds.length === 1"));
        }
        return arrFlds[0];
    },
    /** Visits one field and its descendants. */
    walkField: function <T>(fld: IFieldInfo, fn: WalkFieldCB<T>, parentRes?: T): void {
        fn_walkField<T>(fld.fieldName, fld, fn, parentRes);
    },
    /** Walks field definitions, including nested object fields. */
    walkFields: function <T>(flds: IFieldInfo[], fn: WalkFieldCB<T>, parentRes?: T): void {
        for (let i = 0; i < flds.length; i += 1) {
            fn_walkField<T>(flds[i].fieldName, flds[i], fn, parentRes);
        }
    },
    /** Returns primary key fields in key order. */
    getPKFields(fieldInfos: IFieldInfo[]): IFieldInfo[] {
        const pkFlds: IFieldInfo[] = [], len = fieldInfos.length;
        for (let i = 0; i < len; i += 1) {
            const fld = fieldInfos[i];
            if (fld.isPrimaryKey > 0) {
                pkFlds.push(fld);
            }
        }

        return pkFlds.sort((f1, f2) => {
            return f1.isPrimaryKey - f2.isPrimaryKey;
        });
    },
    /** Initializes a record's field values from metadata. */
    initVals: function (flds: IFieldInfo[], vals: any): any {
        CollUtils.walkFields(flds, (fld, fullName) => {
            if (fld.fieldType === 'Object') {
                setValue(vals, fullName, {});
            } else {
                if (!(fld.fieldType === 'Navigation' || fld.fieldType === 'Calculated')) {
                    setValue(vals, fullName, null);
                }
            }
        });
        return vals;
    },
    /** Copies field values into the destination record. */
    copyVals: function (flds: IFieldInfo[], from: any, to: any): any {
        CollUtils.walkFields(flds, (fld, fullName) => {
            if (fld.fieldType === 'Object') {
                setValue(to, fullName, {});
            } else {
                if (!(fld.fieldType === 'Navigation' || fld.fieldType === 'Calculated')) {
                    const value = getValue(from, fullName);
                    setValue(to, fullName, value);
                }
            }
        });
        return to;
    },
    /** Extracts declared field values from an object. */
    objToVals: function (flds: IFieldInfo[], obj: any): any {
        return (!obj) ? CollUtils.initVals(flds, {}) : CollUtils.copyVals(flds, obj, {});
    },
    /** Creates a separate copy of a record's values. */
    cloneVals: function (flds: IFieldInfo[], vals: any): any {
        return CollUtils.copyVals(flds, vals, {});
    }
};
