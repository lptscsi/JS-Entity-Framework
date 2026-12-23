/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  TErrorArgs,
  IErrorHandler,
  IDisposable
} from "./int";
import { Checks } from "./utils/checks";
import { ERROR } from "./utils/error";
import { SysUtils } from "./utils/sysutils";
import { OBJ_EVENTS, dummyEvents, IObjectEvents, createObjectEvents } from './events';

const { isHasProp } = Checks, sys = SysUtils;

// it can be used in external IBaseObject implementations
/** Unique marker identifying a JRIApp base object. */
export const OBJ_SIGNATURE: unique symbol = Symbol("BaseObject");

/** Event and lifecycle contract shared by framework objects. */
export interface IBaseObject extends IErrorHandler, IDisposable {
  /** Whether disposal is in progress or has finished. */
  getIsStateDirty(): boolean;
  /** Tests whether a named property is available on this object. */
  isHasProp(prop: string): boolean;
  /** Dispatcher for this object's events and property notifications. */
  readonly objEvents: IObjectEvents;
}

sys.isBaseObj = (obj: any): obj is IBaseObject => {
  return (!!obj && obj[OBJ_SIGNATURE] === true);
};

/** Lifecycle stages used to guard operations during disposal. */
export const enum ObjState {
  /** The object is available for use. */
  None = 0,
  /** Cleanup has started. */
  Disposing = 1,
  /** Cleanup has finished. */
  Disposed = 2,
  /** The base class is notifying disposal listeners. */
  Finalizing = 3
}

/** BaseObject supplies event dispatch, error handling and disposal to framework objects. */
export class BaseObject implements IBaseObject {
  private _objState: ObjState;
  private _objEvents: IObjectEvents | null;
  /** Marks the instance for framework type checks. */
  [OBJ_SIGNATURE]: boolean;

  constructor() {
    this._objState = ObjState.None;
    this._objEvents = null;
    this[OBJ_SIGNATURE] = true;
  }
  protected setDisposing() {
    this._objState = ObjState.Disposing;
  }
  /** Tests whether a named property is available on this object. */
  isHasProp(prop: string): boolean {
    return isHasProp(this, prop);
  }
  /** Returns true when the failure has been handled. */
  handleError(error: any, source: any): boolean {
    if (ERROR.checkIsDummy(error)) {
      return true;
    }
    if (!error.message) {
      error = new Error("Error: " + error);
    }
    const args: TErrorArgs = { error: error, source: source, isHandled: false };
    this.objEvents.raise(OBJ_EVENTS.error, args);
    let isHandled = args.isHandled;

    if (!isHandled) {
      isHandled = ERROR.handleError(this, error, source);
    }

    return isHandled;
  }
  /** Whether disposal has completed. */
  getIsDisposed(): boolean {
    return this._objState === ObjState.Disposed;
  }
  /** Whether disposal is in progress or has finished. */
  getIsStateDirty(): boolean {
    return this._objState !== ObjState.None;
  }
  /** Releases resources held by this instance. */
  dispose(): void {
    if (this._objState === ObjState.Disposed || this._objState === ObjState.Finalizing) {
      return;
    }
    this._objState = ObjState.Finalizing;
    try {
      this._objEvents?.raise(OBJ_EVENTS.disposed, {});
    } finally {
      this._objEvents?.off();
      this._objEvents = null;
      this._objState = ObjState.Disposed;
    }
  }
  /** Dispatcher for this object's events and property notifications. */
  get objEvents(): IObjectEvents<this> {
    if (this._objState === ObjState.Disposed) {
      return dummyEvents;
    }
    if (!this._objEvents) {
      this._objEvents = createObjectEvents<this>();
    }
    return this._objEvents;
  }
}
