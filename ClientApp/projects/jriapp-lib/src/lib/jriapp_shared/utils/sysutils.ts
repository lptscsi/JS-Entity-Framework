/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BRACKETS } from "../consts";
import {
    ISubmittable, IErrorNotification, IEditable, IPropertyBag, IValidatable, IValidationError, IConverter
} from "../int";
import {
    IBaseObject
} from "../object";

import { ERRS } from "../../lang";
import { ICollection } from "../collection/int";
import { Checks } from "./checks";
import { StringUtils } from "./strutils";

const { isFunc, isHasProp, isArray, isNt, _undefined } = Checks,
    { startsWith, fastTrim: trim, trimBrackets, format, trimQuotes } = StringUtils;

function dummyIsBaseObj(_obj: any): _obj is IBaseObject {
    return false;
}

function dummyIsCollection(_obj: any): _obj is ICollection<any> {
    return false;
}

function dummyIsValidationError(_obj: any): _obj is IValidationError {
    return false;
}

function isPropBag(obj: any): obj is IPropertyBag {
    return !!obj && obj.isPropertyBag;
}

/** SysUtils resolves binding paths and discovers capabilities exposed by framework objects. */
export class SysUtils {
    // DUMMY implementations
    /** Looks up the converter requested by a binding. */
    static getConverter: (name: string) => IConverter | null = (name) => { return null; };
    /** Returns the application used by the binding infrastructure. */
    static getApp: () => IBaseObject | null = () => { return null; };

    /** Tests whether an object represents a live binding. */
    static isBinding: (obj: any) => boolean = () => { return false; };
    /** Tests whether properties can be accessed through a dynamic property bag. */
    static readonly isPropBag: (obj: any) => obj is IPropertyBag = isPropBag;

    // DUMMY implementations collection
    /** Recognizes objects exposing the collection interface. */
    static isCollection: (obj: any) => obj is ICollection<any> = dummyIsCollection;
    /** Lookup hook for resolving a collection item by property. Defaults to returning null. */
    static getItemByProp: (obj: any, prop: string) => any = () => { return null; };
    /** Recognizes an error carrying item validation results. */
    static isValidationError: (obj: any) => obj is IValidationError = dummyIsValidationError;
    // System  Helper functions
    /** Tests for the JRIApp object marker. */
    static isBaseObj: (obj: any) => obj is IBaseObject = dummyIsBaseObj;
    /** Checks whether the object supports edit sessions. */
    static isEditable(obj: any): obj is IEditable {
        return sys.isBaseObj(obj) && isHasProp(obj, "isEditing") && isFunc((<any>obj).beginEdit) && isFunc((<any>obj).endEdit) && isFunc((<any>obj).cancelEdit);
    }
    /** Checks whether the object supports submitting pending edits. */
    static isSubmittable(obj: any): obj is ISubmittable {
        return sys.isBaseObj(obj) && isHasProp(obj, "isCanSubmit") && isFunc((<any>obj).submitChanges);
    }
    /** Checks whether validation messages can be observed. */
    static isErrorNotification(obj: any): obj is IErrorNotification {
        if (!obj) {
            return false;
        }
        if (!isFunc(obj.getIErrorNotification)) {
            return false;
        }
        const tmp = obj.getIErrorNotification();
        return !!tmp && isFunc(tmp.getIErrorNotification);
    }
    /** Tests whether validation results are exposed. */
    static isValidatable(obj: any): obj is IValidatable {
        if (!obj) {
            return false;
        }
        return "validationErrors" in obj;
    }
    /** Resolves the validation notification provider for an object. */
    static getErrorNotification(obj: any): IErrorNotification | null {
        if (!obj) {
            return null;
        }
        if (!!obj._aspect && sys.isErrorNotification(obj._aspect)) {
            return obj._aspect.getIErrorNotification();
        } else if (sys.isErrorNotification(obj)) {
            return obj.getIErrorNotification();
        }

        return null;
    }
    /** Resolves the interface that controls editing for an object. */
    static getEditable(obj: any): IEditable | null {
        if (!obj) {
            return null;
        }
        if (!!obj._aspect && sys.isEditable(obj._aspect)) {
            return obj._aspect;
        } else if (sys.isEditable(obj)) {
            return obj;
        }

        return null;
    }
    /** Resolves the interface used to submit changes for an object. */
    static getSubmittable(obj: any): ISubmittable | null {
        if (!obj) {
            return null;
        }
        if (!!obj._aspect && sys.isSubmittable(obj._aspect)) {
            return obj._aspect;
        } else if (sys.isSubmittable(obj)) {
            return obj;
        }

        return null;
    }
    /** Measures a delimited expression while accounting for nesting and quoted text. */
    static getBraceLen(val: string, start: number, brace: BRACKETS): number {
        let i: number, cnt = 0, ch: string, literal: string | null = null, test = 0;
        const len = val.length;
        let br1: string, br2: string;

        switch (brace) {
            case BRACKETS.ROUND:
                br1 = "(";
                br2 = ")";
                break;
            case BRACKETS.CURLY:
                br1 = "{";
                br2 = "}";
                break;
            case BRACKETS.SQUARE:
                br1 = "[";
                br2 = "]";
                break;
        }


        for (i = start; i < len; i += 1) {
            ch = val.charAt(i);
            if (!literal) {
                switch (ch) {
                    case "'":
                    case '"':
                        literal = ch;
                        cnt += 1;
                        break;
                    case br1:
                        test += 1;
                        cnt += 1;
                        break;
                    case br2:
                        test -= 1;
                        cnt += 1;
                        if (test === 0) {
                            return cnt;
                        }
                        break;
                    default:
                        if (test > 0) {
                            cnt += 1;
                        }
                        break;
                }
            } else {
                switch (ch) {
                    case "'":
                    case '"':
                        if (literal === ch) {
                            //check for quotes escape 
                            const i1 = i + 1, next = i1 < len ? val.charAt(i1) : null;
                            if (next === ch) {
                                i += 1;
                                cnt += 2;
                            } else {
                                literal = null;
                                cnt += 1;
                            }
                        } else {
                            cnt += 1;
                        }
                        break;
                    default:
                        if (test > 0) {
                            cnt += 1;
                        }
                        break;
                }
            }
        }

        if (test !== 0) {
            throw new Error(format(ERRS.ERR_EXPR_BRACES_INVALID!, val));
        }
        return cnt;
    }
    /** Splits a property path into steps for traversal. */
    static getPathParts(path: string | null | undefined): string[] {
        if (!path) {
            return [];
        }
        let i: number, start = 0, ch: string, val: string;
        const parts: string[] = [], len = path.length;

        for (i = 0; i < len; i += 1) {
            if (start < 0) {
                start = i;
            }
            ch = path.charAt(i);
            switch (ch) {
                case ".":
                    val = trim(path.substring(start, i));
                    if (!val && parts.length === 0) {
                        throw new Error("Invalid property path: " + path);
                    }
                    if (!!val) {
                        parts.push(val);
                    }
                    start = -1;
                    break;
                case "[":
                    val = trim(path.substring(start, i));
                    if (!!val) {
                        parts.push(val);
                    }

                    const braceLen = sys.getBraceLen(path, i, BRACKETS.SQUARE);
                    val = trimQuotes(path.substring(i + 1, i + braceLen - 1));
                    if (!val) {
                        throw new Error("Invalid property path: " + path);
                    }
                    parts.push(`[${val}]`);
                    i += (braceLen - 1);
                    start = -1;
                    break;
            }
        }

        if (start > -1 && start < i) {
            val = trim(path.substring(start, i));
            if (!!val) {
                parts.push(val);
            }
        }

        return parts;
    }
    /** Reads a named property through the appropriate access mechanism. */
    static getProp(obj: any, prop: string): any {
        if (!prop) {
            return obj;
        }

        if (sys.isBaseObj(obj) && obj.getIsStateDirty()) {
            return _undefined;
        }

        if (startsWith(prop, "[")) {
            if (sys.isCollection(obj)) {
                // it is an indexed property like [someProp]
                prop = trimBrackets(prop);
                return sys.getItemByProp(obj, prop);
            } else if (isArray(obj)) {
                // it is an indexed property like [someProp]
                prop = trimBrackets(prop);
                return obj[parseInt(prop, 10)];
            } else if (sys.isPropBag(obj)) {
                return obj.getProp(prop);
            }
        }

        return obj[prop];
    }
    /** Writes a property through the appropriate access mechanism. */
    static setProp(obj: any, prop: string, val: any): void {
        if (!prop) {
            throw new Error("Invalid operation: Empty Property name");
        }

        if (sys.isBaseObj(obj) && obj.getIsStateDirty()) {
            return;
        }

        // it is an indexed property, obj must be an Array
        if (startsWith(prop, "[")) {
            if (isArray(obj)) {
                // remove brakets from a string like: [index]
                prop = trimBrackets(prop);
                obj[parseInt(prop, 10)] = val;
                return;
            } else if (sys.isPropBag(obj)) {
                (<IPropertyBag>obj).setProp(prop, val);
                return;
            }
        }

        obj[prop] = val;
    }
    // the object that directly has this property (last object in chain obj1.obj2.lastObj)
    /** Finds the object containing the last property in a path. */
    static resolveOwner(root: any, path: string): any {
        if (!path) {
            return root;
        }
        const parts = sys.getPathParts(path), maxindex = parts.length - 1;
        let res = root;
        for (let i = 0; i < maxindex; i += 1) {
            res = sys.getProp(res, parts[i]);
            if (isNt(res)) {
                return res;
            }
        }
        return res;
    }
    /** Follows a property path from the supplied root to its value. */
    static resolvePath(root: any, path: string): any {
        return sys.resolvePath2(root, sys.getPathParts(path));
    }
    /** Follows pre-split path components, returning the root for an empty path. */
    static resolvePath2(root: any, srcParts: string[]): any {
        if (isNt(root)) {
            return root;
        }

        if (!srcParts || srcParts.length === 0) {
            return root;
        }

        let obj = root;
        for (let i = 0; i < srcParts.length; i += 1) {
            obj = sys.getProp(obj, srcParts[i]);
            if (isNt(obj)) {
                return obj;
            }
        }

        return obj;
    }
    /** Sends a property change notification through the object's event dispatcher. */
    static raiseProp(obj: IBaseObject, path: string): void {
        // in case of complex name like: prop1.prop2.prop3
        const parts = sys.getPathParts(path),
            lastName = parts[parts.length - 1];
        if (parts.length > 1) {
            const owner = sys.resolveOwner(obj, path);
            if (!!sys.isBaseObj(owner)) {
                owner.objEvents.raiseProp(lastName);
            }
        } else {
            obj.objEvents.raiseProp(lastName);
        }
    }
}

const sys = SysUtils;
