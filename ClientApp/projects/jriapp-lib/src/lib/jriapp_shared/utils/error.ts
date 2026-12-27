/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { APP_NAME } from "../consts";
import { DummyError, AbortError } from "../errors";
import { IIndexer, IErrorHandler } from "../int";
import { CoreUtils } from "./coreutils";

const { Indexer } = CoreUtils;

/** ERROR dispatches framework failures and marks handled exceptions to avoid duplicate reports. */
export class ERROR {
    private static _handlers: IIndexer<IErrorHandler> = Indexer();

    /** Registers an application error handler. */
    static addHandler(name: string, handler: IErrorHandler): void {
        ERROR._handlers[name] = handler;
    }
    /** Unregisters an application error handler. */
    static removeHandler(name: string): void {
        delete ERROR._handlers[name];
    }
    /** Offers a failure to the application and fallback handlers. Returns true if handled. */
    static handleError(sender: any, error: any, source: any): boolean {
        if (ERROR.checkIsDummy(error)) {
            return true;
        }

        let handler: IErrorHandler | null, isHandled = false;

        handler = ERROR._handlers[APP_NAME];
        if (!!handler) {
            if (handler === sender) {
                handler = null;
            } else {
                isHandled = handler.handleError(error, source);
            }
        }

        if (!isHandled) {
            handler = ERROR._handlers["*"];
            if (!!handler) {
                if (handler === sender) {
                    handler = null;
                } else {
                    isHandled = handler.handleError(error, source);
                }
            }
        }

        return isHandled;
    }
    /** Throws a wrapper marking a failure as already reported. */
    static throwDummy(err: any): never {
        if (ERROR.checkIsDummy(err)) {
            throw err;
        } else {
            throw new DummyError(err);
        }
    }
    /** Tests whether the failure should bypass further reporting. */
    static checkIsDummy(error: any): boolean {
        return !!error && !!error.isDummy;
    }
    /** Identifies an intentional cancellation and narrows the error type. */
    static checkIsAbort(error: any): error is AbortError  {
        return !!error && (error instanceof AbortError);
    }
    /** Throws the original failure when unhandled or a dummy error after handling. */
    static reThrow(ex: any, isHandled: boolean): never {
        if (!isHandled) {
            throw ex;
        } else {
            return ERROR.throwDummy(ex);
        }
    }
    /** Throws an AbortError carrying the supplied reason. */
    static abort(reason?: string): never {
        throw new AbortError(reason);
    }
}
