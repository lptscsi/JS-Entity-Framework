import { IConverter } from "../../int";
import { IBaseObject } from "../../object";

/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */

/** Supported directions of automatic value propagation. */
export const enum BINDING_MODE {
  /** Initializes the target once from the source. */
  OneTime = 0,
  /** Propagates source changes to the target. */
  OneWay = 1,
  /** Propagates changes in either direction. */
  TwoWay = 2,
  /** Propagates target changes to the source. */
  BackWay = 3
}

/** Direction accepted when configuring a binding. */
export type TBindingMode = "OneTime" | "OneWay" | "TwoWay" | "BackWay";

// --Binding interfaces
/** Settings used to connect a source property to a target property. */
export type TBindingOptions = {
  /** Path to the bound property on the target. */
  targetPath: string | null;
  /** Path to the bound property on the source. */
  sourcePath?: string | null;
  /** Object receiving values for display. */
  target?: IBaseObject | null;
  /** Object supplying the model value. */
  source?: any;
  /** Whether this binding keeps a fixed source object. */
  isSourceFixed?: boolean;
  /** Direction and timing of updates between the two properties. */
  mode?: BINDING_MODE;
  /** Optional translator between model and display values. */
  converter?: IConverter | null;
  /** Additional argument passed during conversion. */
  converterParam?: any;
};

// the result of parsing a data binding expression - typically all properties are strings here
/** Description of a binding before its endpoints are resolved. */
export type TBindingInfo = {
  /** Path to the bound property on the target. */
  targetPath: string;
  /** Path to the bound property on the source. */
  sourcePath?: string;
  /** Endpoint that should receive the value. */
  to?: string;
  /** Object receiving values for display. */
  target?: any;
  /** Object supplying the model value. */
  source?: any;
  /** Direction and timing of updates between the two properties. */
  mode?: TBindingMode;
  /** Optional translator between model and display values. */
  converter?: any;
  /** Additional argument passed during conversion. */
  converterParam?: any;
};

/** Live connection between a pair of properties. */
export interface IBinding extends IBaseObject {
  /** Object receiving values for display. */
  target: IBaseObject | null;
  /** Object supplying the model value. */
  source: IBaseObject | null;
  /** Path to the bound property on the target. */
  targetPath: string[];
  /** Path to the bound property on the source. */
  sourcePath: string[];
  /** Current value at the source path. */
  sourceValue: any;
  /** Current value at the target path. */
  targetValue: any;
  /** Whether this binding keeps a fixed source object. */
  readonly isSourceFixed: boolean;
  /** Direction and timing of updates between the two properties. */
  readonly mode: BINDING_MODE;
  /** Optional translator between model and display values. */
  readonly converter: IConverter | null;
  /** Additional argument supplied to the converter. */
  readonly param: any;
  /** Whether propagation between endpoints is suspended. */
  isDisabled: boolean;
  /** Copies the source value to the target through the configured converter. */
  updateTarget(): void;
  /** Writes the target value back through the reverse conversion. */
  updateSource(): void;
}

/** Keywords and delimiters recognized in binding expressions. */
export const enum TOKEN {
    /** Colon separating a binding option from its value. */
    DELIMETER1 = ":",
    /** Equals sign separating a name from its assigned value. */
    DELIMETER2 = "=",
    /** Separates entries in an expression. */
    COMMA = ",",
    /** Refers to the current object. */
    THIS = "this.",
    /** Introduces the converter parameter. */
    PARAM = "param",
    /** Identifies the property on the destination object. */
    TARGET_PATH = "targetPath",
    /** Represents a property binding. */
    BIND = "bind",
    /** Reads a value from a path. */
    GET = "get",
    /** Represents a date expression. */
    DATE = "date",
    /** Refers to an injected value. */
    INJECT = "inject"
}

/** Classification assigned to a parsed expression. */
export const enum TAG {
    /** No special interpretation is requested. */
    NONE = "",
    /** Use the text as a literal value. */
    LITERAL = "0",
    /** Represents a property binding. */
    BIND = "1",
    /** Reads a value from a path. */
    GET = "2",
    /** Represents a date expression. */
    DATE = "3",
    /** Refers to an injected value. */
    INJECT ="4",
    /** A value enclosed in braces. */
    BRACE = "5",
    /** A lookup by key or position. */
    INDEXER = "6"
}

/** Selects how an expression should be parsed. */
export const enum PARSE_TYPE {
    /** No special interpretation is requested. */
    NONE = 0,
    /** Interpret the expression as a binding. */
    BINDING = 1
}

/** Relative date keywords available to expressions. */
export const enum DATES {
    /** Current date and time. */
    NOW = "now",
    /** Start of the current day. */
    TODAY = "today",
    /** The following calendar day. */
    TOMORROW = "tomorrow",
    /** The preceding calendar day. */
    YESTERDAY = "yesterday"
}

/** Parsed option and its interpretation. */
export interface IKeyVal {
    /** How to interpret the option value. */
    tag?: TAG;
    /** Name of the option. */
    key: string;
    /** Value supplied for the option. */
    val: any;
}
