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

/** Standard event names available on framework objects. */
export const enum OBJ_EVENTS {
  /** A failure is available for listeners to handle. */
  error = "error",
  /** The object has been released. */
  disposed = "disposed"
}

/** Subscriptions and dispatch for named events and property changes. */
export interface IEvents<T = any> {
  /** Indicates whether this event source can deliver notifications. */
  canRaise(name: string): boolean;
  /** Registers a handler for a named event with an optional namespace for cleanup. */
  on(name: string, handler: TEventHandler<any>, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void;
  /** Removes matching subscriptions for the named event. */
  off(name?: string | null, nmspace?: string | null): void;
  // remove event handlers by their namespace
  /** Removes subscriptions in a namespace across events. */
  offNS(nmspace?: string | null): void;
  /** Delivers a named event to its current listeners. */
  raise(name: string, args: any): void;
  /** Dispatches a named event and waits for asynchronous handlers. */
  raiseAsync(name: string, args: any): Promise<void>;
  /** Notifies listeners that a named property changed. */
  raiseProp(name: PropertyNames<T>): void;
  /** Sends a property change notification and waits for asynchronous handlers. */
  raisePropAsync(name: PropertyNames<T>): Promise<void>;
  // to subscribe for changes on all properties, pass in the prop parameter: '*'
  /** Registers a handler for changes to a named property. */
  onProp(prop: PropertyNames<T>, handler: TPropChangedHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void;
  /** Removes matching listeners for the specified property. */
  offProp(prop?: PropertyNames<T> | null, nmspace?: string | null): void;
}

/** Adds error and disposal notifications to the event interface. */
export interface IObjectEvents<T = any> extends IEvents<T> {
  /** Registers a handler that can mark a failure as handled. */
  addOnError(handler: TErrorHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void;
  /** Removes matching error handlers. */
  offOnError(nmspace?: string): void;
  /** Registers a listener for object disposal. */
  addOnDisposed(handler: TEventHandler<any>, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void;
  /** Removes matching disposal listeners. */
  offOnDisposed(nmspace?: string): void;
}

/** Creates an event dispatcher bound to an owner. */
export function createObjectEvents<T>(): IObjectEvents<T> {
  return new ObjectEvents<T>();
}

/** Inactive dispatcher used where notifications should have no effect. */
export const dummyEvents: IObjectEvents = {
  canRaise: (_name: string) => false,
  on: (_name: string, _handler: TEventHandler, _nmspace?: string | null, _context?: object | null, _priority?: TPriority | null): void => {
    throw new Error("Object disposed");
  },
  off: (_name?: string | null, _nmspace?: string | null): void => void 0,
  // remove event handlers by their namespace
  offNS: (_nmspace?: string | null): void => void 0,
  raise: (_name: string, _args: any): void => void 0,
  raiseAsync: (_name: string, _args: any): Promise<void> => Promise.reject("Object disposed"),
  raiseProp: (_name: string): void => void 0,
  raisePropAsync: (_name: string): Promise<void> => Promise.reject("Object disposed"),
  // to subscribe for changes on all properties, pass in the prop parameter: '*'
  onProp: (_prop: string, _handler: TPropChangedHandler, _nmspace?: string | null, _context?: object | null, _priority?: TPriority | null): void => {
    throw new Error("Object disposed");
  },
  offProp: (_prop?: string, _nmspace?: string): void => void 0,
  addOnDisposed: (_handler: TEventHandler, _nmspace?: string | null, _context?: object | null, _priority?: TPriority | null): void => {
    throw new Error("Object disposed");
  },
  offOnDisposed: (_nmspace?: string): void => {
    throw new Error("Object disposed");
  },
  addOnError: (_handler: TErrorHandler, _nmspace?: string | null, _context?: object | null, _priority?: TPriority | null): void => {
    throw new Error("Object disposed");
  },
  offOnError: (_nmspace?: string): void => {
    throw new Error("Object disposed");
  }
} as const;

/** ObjectEvents routes named events and property changes to listeners of an object. */
export class ObjectEvents<T> implements IObjectEvents<T> {
  private _events: IIndexer<IEventList> | null = null;
  private _properties: IIndexer<IEventList> | null = null;

  /** Indicates whether this event source can deliver notifications. */
  canRaise(name: string): boolean {
    return !!this._events && evHelper.count(this._events, name) > 0;
  }
  /** Registers a handler for a named event with an optional namespace for cleanup. */
  on(name: string, handler: TEventHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void {
    if (!this._events) {
      this._events = Indexer();
    }
    evHelper.add(this._events, name, handler, nmspace, context, priority);
  }
  /** Removes matching subscriptions for the named event. */
  off(name?: string | null, nmspace?: string | null): void {
    evHelper.remove(this._events, name, nmspace);
    if (!name) {
      evHelper.removeNS(this._properties, nmspace);
      if (!nmspace) {
        this._events = null;
        this._properties = null;
      }
    }
  }
  // remove event handlers by their namespace
  /** Removes subscriptions in a namespace across events. */
  offNS(nmspace?: string | null): void {
    this.off(null, nmspace);
  }
  /** Delivers a named event to its current listeners. */
  raise(name: string, args: any): void {
    if (!name) {
      throw new Error(ERRS.ERR_EVENT_INVALID!);
    }
    evHelper.raise(this._events, name, args);
  }
  /** Dispatches a named event and waits for asynchronous handlers. */
  raiseAsync(name: string, args: any): Promise<void> {
    if (!name) {
      return Promise.reject(new Error(ERRS.ERR_EVENT_INVALID!));
    }
    return evHelper.raiseAsync(this._events, name, args);
  }
  /** Notifies listeners that a named property changed. */
  raiseProp(name: PropertyNames<T>): void {
    if (!name) {
      throw new Error(ERRS.ERR_PROP_NAME_EMPTY);
    }
    if (typeof name == 'string') {
      evHelper.raiseProp(this._properties, name, { property: name });
    }
  }
  /** Sends a property change notification and waits for asynchronous handlers. */
  raisePropAsync(name: PropertyNames<T>): Promise<void> {
    if (!name) {
      return Promise.reject(new Error(ERRS.ERR_PROP_NAME_EMPTY!));
    }
    if (typeof name == 'string') {
      return evHelper.raisePropAsync(this._properties, name, { property: name });
    } else {
      return Promise.reject(new Error(ERRS.ERR_EVENT_INVALID!));
    }
  }
  // to subscribe for changes on all properties, pass in the prop parameter: '*'
  /** Registers a handler for changes to a named property. */
  onProp(prop: PropertyNames<T>, handler: TPropChangedHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void {
    if (!prop) {
      throw new Error(ERRS.ERR_PROP_NAME_EMPTY);
    }
    if (typeof prop === "string") {
      this._properties ??= Indexer();
      evHelper.add(this._properties, prop, handler, nmspace, context, priority);
    }
  }
  /** Omitting the property limits namespace cleanup to property listeners. */
  offProp(prop?: PropertyNames<T> | null, nmspace?: string | null): void {
    if (prop == null) {
      evHelper.removeNS(this._properties, nmspace);
    } else if (typeof prop === "string") {
      evHelper.remove(this._properties, prop, nmspace);
    }
  }
  /** Registers a listener for object disposal. */
  addOnDisposed(handler: TEventHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void {
    this.on(OBJ_EVENTS.disposed, handler, nmspace, context, priority);
  }
  /** Removes matching disposal listeners. */
  offOnDisposed(nmspace?: string | null): void {
    this.off(OBJ_EVENTS.disposed, nmspace);
  }
  /** Registers a handler that can mark a failure as handled. */
  addOnError(handler: TErrorHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void {
    this.on(OBJ_EVENTS.error, handler, nmspace, context, priority);
  }
  /** Removes matching error handlers. */
  offOnError(nmspace?: string | null): void {
    this.off(OBJ_EVENTS.error, nmspace);
  }
}
