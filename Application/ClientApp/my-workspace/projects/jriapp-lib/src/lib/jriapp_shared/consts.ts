/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
/** Amount of diagnostic checking requested by the application. */
export const enum DEBUG_LEVEL {
    /** Disables optional diagnostics. */
    NONE = 0,
      /** Enables standard diagnostic checks. */
      NORMAL = 1,
      /** Requests the most detailed checks. */
      HIGH = 2
}

/** Delimiter pairs recognized when parsing expressions. */
export const enum BRACKETS {
    /** Parentheses around an expression. */
    ROUND = 0,
    /** Braces around a binding expression. */
    CURLY = 1,
    /** Brackets around an index. */
    SQUARE = 2
}

/** Selects which ends of a string to trim. */
export const enum SIDE {
    /** Trim leading and trailing characters. */
    BOTH = 0,
    /** Trim leading characters only. */
    LEFT = 1,
    /** Trim trailing characters only. */
    RIGHT = 2
}

/** Default application key used to register error handlers. */
export const APP_NAME = "app";

/** Placeholder message used for errors already handled by the framework. */
export const DUMY_ERROR = "Ошибка";