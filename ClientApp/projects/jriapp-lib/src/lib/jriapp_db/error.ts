/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseError, Utils } from "../jriapp_shared";
import { DATA_OPER } from "./const";
import { IEntityItem } from "./int";

const { format } = Utils.str;

/** DataOperationError describes a failed operation and retains the underlying error. */
export class DataOperationError extends BaseError {
    private _operationName: DATA_OPER;
    protected _origError: any;

    constructor(originalError: any, operationName: DATA_OPER) {
        let message: string = '';
        if (originalError instanceof Error) {
            message = (<Error>originalError).message;
        } else if (originalError instanceof BaseError) {
            message = (<BaseError>originalError).message;
        }

        if (!message) {
            message = "" + originalError;
        }
        super(message);
        this._origError = originalError;
        this._operationName = operationName;
    }
    /** Service operation that failed. */
    get operationName(): DATA_OPER {
        return this._operationName;
    }
    /** Original failure supplied by the operation. */
    get origError(): any {
        return this._origError;
   }
}
/** AccessDeniedError indicates that the caller lacks permission for the operation. */
export class AccessDeniedError extends DataOperationError { }
/** ConcurrencyError indicates a conflict with changes made since the record was read. */
export class ConcurrencyError extends DataOperationError { }
/** SvcValidationError carries a validation failure reported by the service. */
export class SvcValidationError extends DataOperationError { }
/** SvcUserFriendlyError carries a service message intended for the user. */
export class SvcUserFriendlyError extends DataOperationError { }
/** SubmitError identifies the records involved in a failed save. */
export class SubmitError extends DataOperationError {
    private _allSubmitted: IEntityItem[];
    private _notValidated: IEntityItem[];

    constructor(origError: any, allSubmitted: IEntityItem[], notValidated: IEntityItem[]) {
        let message = origError.message || ("" + origError);
        super(origError, 'Submit');
        this._origError = origError;
        this._allSubmitted = allSubmitted || [];
        this._notValidated = notValidated || [];
        if (this._notValidated.length > 0) {
            const res = [`${message}:`];
            for (const item of this._notValidated)
            {
                res.push(format("item key:{0} errors:{1}", item._key, item._aspect.getErrorString()));
            }
            message = res.join("\r\n");
       }
   }
    /** Entities included in the failed submission. */
    get allSubmitted() { return this._allSubmitted; }
    /** Submitted entities that failed validation. */
    get notValidated() { return this._notValidated; }
}
