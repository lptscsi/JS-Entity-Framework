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
export const OBJ_SIGNATURE: unique symbol = Symbol("BaseObject");

export interface IBaseObject extends IErrorHandler, IDisposable {
  getIsStateDirty(): boolean;
  isHasProp(prop: string): boolean;
  readonly objEvents: IObjectEvents;
}

sys.isBaseObj = (obj: any): obj is IBaseObject => {
  return (!!obj && obj[OBJ_SIGNATURE] === true);
};

export const enum ObjState { None = 0, Disposing = 1, Disposed = 2 }

export class BaseObject implements IBaseObject {
  private _objState: ObjState;
  private _objEvents: IObjectEvents | null;
  [OBJ_SIGNATURE]: boolean;

  constructor() {
    this._objState = ObjState.None;
    this._objEvents = null;
    this[OBJ_SIGNATURE] = true;
  }
  protected setDisposing() {
    this._objState = ObjState.Disposing;
  }
  isHasProp(prop: string): boolean {
    return isHasProp(this, prop);
  }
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
  getIsDisposed(): boolean {
    return this._objState === ObjState.Disposed;
  }
  getIsStateDirty(): boolean {
    return this._objState !== ObjState.None;
  }
  dispose(): void {
    if (this._objState === ObjState.Disposed) {
      return;
    }
    try {
      if (!!this._objEvents) {
        this._objEvents.raise(OBJ_EVENTS.disposed, {});
        this._objEvents.off();
        this._objEvents = null;
      }
    } finally {
      this._objState = ObjState.Disposed;
    }
  }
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
