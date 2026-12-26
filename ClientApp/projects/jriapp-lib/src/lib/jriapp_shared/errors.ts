/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { DUMY_ERROR } from "./consts";
import { SysUtils } from "./utils/sysutils";
import { CoreUtils } from "./utils/coreutils";
import { IValidationInfo, IValidationError } from "./int";
import { ERRS, STRS } from "../lang";

const sys = SysUtils, { Indexer } = CoreUtils;

/** BaseError provides a message and a marker for failures that need no further reporting. */
export class BaseError {
  private _message: string;

  constructor(message?: string) {
    this._message = message || "Error";
  }
  /** Returns a printable description for diagnostic output. */
  toString() {
    return this._message;
  }
  /** Whether the framework should skip further error reporting. */
  get isDummy() {
    return false;
  }
  /** Text describing the failure. */
  get message() {
    return this._message;
  }
}

/** DummyError wraps a failure that has already been reported. */
export class DummyError extends BaseError {
  private _origError: any;

  constructor(originalError: any) {
    super(DUMY_ERROR);
    this._origError = originalError;
  }
  /** Whether the framework should skip further error reporting. */
  override get isDummy(): boolean {
    return true;
  }
  /** Underlying failure preserved for inspection. */
  get origError(): any {
    return this._origError;
  }
}

/** AbortError signals intentional cancellation and carries the caller's reason. */
export class AbortError extends BaseError {
  private _reason: string;

  constructor(reason?: string) {
    super(DUMY_ERROR);
    this._reason = reason || "Operation Aborted";
  }
  /** Whether the framework should skip further error reporting. */
  override get isDummy(): boolean {
    return true;
  }
  /** Caller-supplied explanation, or "Operation Aborted" by default. */
  get reason(): string {
    return this._reason;
  }
}

/** AggregateError groups multiple failures for reporting together. */
export class AggregateError extends BaseError {
  private _errors: any[];

  constructor(errors?: any[]) {
    super("AggregateError");
    this._errors = errors || [];
  }
  /** Individual failures in the group. */
  get errors(): any[] {
    return this._errors;
  }
  /** Number of failures in this group. */
  get count(): number {
    return this._errors.length;
  }
  /** Text describing the failure. */
  override get message(): string {
    const hashMap: {
      [name: string]: any;
    } = Indexer();
    for (const err of this._errors) {
      if (!!err) {
        let str = "";
        if (err instanceof AggregateError) {
          str = (<AggregateError>err).message;
        } else if (err instanceof Error) {
          str = (<Error>err).message;
        } else if (!!err.message) {
          str = "" + err.message;
        } else {
          str = "" + err;
        }

        hashMap[str] = "";
      }
    }

    let msg = "";
    const errs = Object.keys(hashMap);

    for (const err of errs) {
      if (!!msg) {
        msg += "\r\n";
      }
      msg += "" + err;
    }

    if (!msg) {
      msg = "Aggregate Error";
    }
    return msg;
  }
  /** Returns a printable description for diagnostic output. */
  override toString(): string {
    return "AggregateError: " + "\r\n" + this.message;
  }
}


sys.isValidationError = (obj: any): obj is IValidationError => {
  return (!!obj && obj instanceof ValidationError);
};

/** ValidationError identifies an item and the validation rules it failed. */
export class ValidationError extends BaseError implements IValidationError {
  private _validations: IValidationInfo[];
  private _item: any;

  constructor(validations: IValidationInfo[], item: any) {
    let message = ERRS.ERR_VALIDATION + "\r\n";
    validations.forEach(function (err, i) {
      if (i > 0) {
        message = message + "\r\n";
      }
      if (!!err.fieldName) {
        message = message + " " + STRS.TEXT.txtField + ": '" + err.fieldName + "'  " + err.errors.join(", ");
      } else {
        message = message + err.errors.join(", ");
      }
    });
    super(message);
    this._validations = validations;
    this._item = item;
  }
  /** Record that failed validation. */
  get item(): any {
    return this._item;
  }
  /** Field-level validation results for the record. */
  get validations(): IValidationInfo[] {
    return this._validations;
  }
}
