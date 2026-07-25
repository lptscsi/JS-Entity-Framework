/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ERRS } from "../lang";
import {
  IIndexer,
  PropertyNames,
  TErrorHandler,
  TEventHandler,
  TPriority,
  TPropChangedHandler
} from "./int";
import { CoreUtils } from "./utils/coreutils";
import { EventHelper, IEventList } from "./utils/eventhelper";

const evHelper = EventHelper, { Indexer } = CoreUtils;

export const enum OBJ_EVENTS {
  error = "error",
  disposed = "disposed"
}

export interface IEvents<T = any> {
  canRaise(name: string): boolean;
  on(name: string, handler: TEventHandler<any>, nmspace?: string, context?: object, priority?: TPriority): void;
  off(name?: string, nmspace?: string): void;
  // remove event handlers by their namespace
  offNS(nmspace?: string): void;
  raise(name: string, args: any): void;
  raiseAsync(name: string, args: any): Promise<any>;
  raiseProp(name: PropertyNames<T>): void;
  raisePropAsync(name: PropertyNames<T>): Promise<any>;
  // to subscribe for changes on all properties, pass in the prop parameter: '*'
  onProp(prop: PropertyNames<T>, handler: TPropChangedHandler, nmspace?: string, context?: object, priority?: TPriority): void;
  offProp(prop?: PropertyNames<T>, nmspace?: string): void;
}

export interface IObjectEvents<T = any> extends IEvents<T> {
  addOnError(handler: TErrorHandler, nmspace?: string, context?: object, priority?: TPriority): void;
  offOnError(nmspace?: string): void;
  addOnDisposed(handler: TEventHandler<any>, nmspace?: string, context?: object, priority?: TPriority): void;
  offOnDisposed(nmspace?: string): void;
}

export function createObjectEvents<T>(): IObjectEvents<T> {
  return new ObjectEvents<T>();
}

export const dummyEvents: IObjectEvents = {
  canRaise: (_name: string) => false,
  on: (_name: string, _handler: TEventHandler, _nmspace?: string, _context?: object, _priority?: TPriority): void => {
    throw new Error("Object disposed");
  },
  off: (_name?: string, _nmspace?: string): void => void 0,
  // remove event handlers by their namespace
  offNS: (_nmspace?: string): void => void 0,
  raise: (_name: string, _args: any): void => void 0,
  raiseAsync: (_name: string, _args: any): Promise<any> => Promise.reject("Object disposed"),
  raiseProp: (_name: string): void => void 0,
  raisePropAsync: (_name: string): Promise<any> => Promise.reject("Object disposed"),
  // to subscribe for changes on all properties, pass in the prop parameter: '*'
  onProp: (_prop: string, _handler: TPropChangedHandler, _nmspace?: string, _context?: object, _priority?: TPriority): void => {
    throw new Error("Object disposed");
  },
  offProp: (_prop?: string, _nmspace?: string): void => void 0,
  addOnDisposed: (_handler: TEventHandler, _nmspace?: string, _context?: object, _priority?: TPriority): void => {
    throw new Error("Object disposed");
  },
  offOnDisposed: (_nmspace?: string): void => {
    throw new Error("Object disposed");
  },
  addOnError: (_handler: TErrorHandler, _nmspace?: string, _context?: object, _priority?: TPriority): void => {
    throw new Error("Object disposed");
  },
  offOnError: (_nmspace?: string): void => {
    throw new Error("Object disposed");
  }
} as const;

export class ObjectEvents<T> implements IObjectEvents<T> {
  private _events: IIndexer<IEventList> = null;

  canRaise(name: string): boolean {
    return !!this._events && evHelper.count(this._events, name) > 0;
  }
  on(name: string, handler: TEventHandler, nmspace?: string, context?: object, priority?: TPriority): void {
    if (!this._events) {
      this._events = Indexer();
    }
    evHelper.add(this._events, name, handler, nmspace, context, priority);
  }
  off(name?: string, nmspace?: string): void {
    evHelper.remove(this._events, name, nmspace);
    if (!name && !nmspace) {
      this._events = null;
    }
  }
  // remove event handlers by their namespace
  offNS(nmspace?: string): void {
    this.off(null, nmspace);
  }
  raise(name: string, args: any): void {
    if (!name) {
      throw new Error(ERRS.ERR_EVENT_INVALID);
    }
    evHelper.raise(this._events, name, args);
  }
  raiseAsync(name: string, args: any): Promise<any> {
    if (!name) {
      return Promise.reject(new Error(ERRS.ERR_EVENT_INVALID));
    }
    return evHelper.raiseAsync(this._events, name, args);
  }
  raiseProp(name: PropertyNames<T>): void {
    if (!name) {
      throw new Error(ERRS.ERR_PROP_NAME_EMPTY);
    }
    if (typeof name == 'string') {
      evHelper.raiseProp(this._events, name, { property: name });
    }
  }
  raisePropAsync(name: PropertyNames<T>): Promise<any> {
    if (!name) {
      return Promise.reject(new Error(ERRS.ERR_PROP_NAME_EMPTY));
    }
    if (typeof name == 'string') {
      return evHelper.raisePropAsync(this._events, name, { property: name });
    } else {
      return Promise.reject(new Error(ERRS.ERR_EVENT_INVALID));
    }
  }
  // to subscribe for changes on all properties, pass in the prop parameter: '*'
  onProp(prop: PropertyNames<T>, handler: TPropChangedHandler, nmspace?: string, context?: object, priority?: TPriority): void {
    if (!prop) {
      throw new Error(ERRS.ERR_PROP_NAME_EMPTY);
    }
    if (!this._events) {
      this._events = Indexer();
    }
    if (typeof prop == 'string') {
      evHelper.add(this._events, "0" + prop, handler, nmspace, context, priority);
    }
  }
  offProp(prop?: PropertyNames<T>, nmspace?: string): void {
    if (!!prop && typeof prop == 'string') {
      evHelper.remove(this._events, "0" + prop as unknown as string, nmspace);
    } else {
      evHelper.removeNS(this._events, nmspace);
    }
  }
  addOnDisposed(handler: TEventHandler, nmspace?: string, context?: object, priority?: TPriority): void {
    this.on(OBJ_EVENTS.disposed, handler, nmspace, context, priority);
  }
  offOnDisposed(nmspace?: string): void {
    this.off(OBJ_EVENTS.disposed, nmspace);
  }
  addOnError(handler: TErrorHandler, nmspace?: string, context?: object, priority?: TPriority): void {
    this.on(OBJ_EVENTS.error, handler, nmspace, context, priority);
  }
  offOnError(nmspace?: string): void {
    this.off(OBJ_EVENTS.error, nmspace);
  }
}
