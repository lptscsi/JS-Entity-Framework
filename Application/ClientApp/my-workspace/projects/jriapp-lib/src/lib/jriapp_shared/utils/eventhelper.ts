/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  TPriority, IIndexer, TEventHandler
} from "../int";
import { ERRS } from "../../lang";
import { Checks } from "./checks";
import { StringUtils } from "./strutils";
import { CoreUtils } from "./coreutils";
import { DEBUG } from "./debug";

const { Indexer } = CoreUtils, { isFunc, isThenable } = Checks, { format } = StringUtils, debug = DEBUG;


/** Handler and receiver stored for one subscription. */
export type TEventNode = {
  /** Object used as the handler's receiver. */
  context: any
  /** Callback invoked when the event fires. */
  fn: TEventHandler;
};

/** Ordered subscriptions for an event. */
export type TEventNodeArray = TEventNode[];

/** Groups subscriptions for removal by namespace. */
export interface INamespaceMap {
  /** Handlers registered under this namespace. */
  [ns: string]: TEventNodeArray;
}

/** Lookup table for event subscriptions. */
export interface IEventList {
  /** Subscriptions stored under this key. */
  [priority: number]: INamespaceMap;
}

/** EventList manages event handlers grouped by namespace and priority. */
class EventList {
  /** Creates an empty subscription table. */
  static Create(): IEventList {
    return {};
  }
  /** Pairs a handler with the receiver used when invoking it. */
  static Node(handler: TEventHandler, context?: any): TEventNode {
    return { fn: handler, context: !context ? null : context };
  }
  /** Counts handlers in the subscription table. */
  static count(list: IEventList): number {
    if (!list) {
      return 0;
    }
    let nsKeys: string[], cnt: number = 0, obj: INamespaceMap;
    for (let j = TPriority.Normal; j <= TPriority.High; ++j) {
      obj = list[j];
      if (!!obj) {
        nsKeys = Object.keys(obj);
        for (let i = 0; i < nsKeys.length; ++i) {
          cnt += obj[nsKeys[i]].length;
        }
      }
    }
    return cnt;
  }
  /** Adds a subscription to the event list. */
  static append(list: IEventList, node: TEventNode, ns: string, priority: TPriority = TPriority.Normal): void {
    if (!ns) {
      ns = "*";
    }
    let obj = list[priority];
    if (!obj) {
      list[priority] = obj = Indexer();
    }

    let arr = obj[ns];
    if (!arr) {
      obj[ns] = arr = [];
    }
    arr.push(node);
  }
  /** Removes matching subscriptions from the list. */
  static remove(list: IEventList, ns: string): void {
    if (!list) {
      return;
    }
    let nsKeys: string[], obj: INamespaceMap;
    if (!ns) {
      ns = "*";
    }
    for (let j = TPriority.Normal; j <= TPriority.High; ++j) {
      obj = list[j];
      if (!!obj) {
        if (ns === "*") {
          nsKeys = Object.keys(obj);
          for (let i = 0; i < nsKeys.length; ++i) {
            delete obj[nsKeys[i]];
          }
        } else {
          delete obj[ns];
        }
      }
    }
  }
  /** Collects handlers for dispatch. */
  static toArray(list: IEventList): TEventNode[] {
    if (!list) {
      return [];
    }
    const res: TEventNodeArray = [];
    // from highest priority to the lowest
    for (let k = TPriority.High; k >= TPriority.Normal; k -= 1) {
      const obj: INamespaceMap = list[k];
      if (!!obj) {
        const nsKeys = Object.keys(obj);
        for (let i = 0; i < nsKeys.length; ++i) {
          const arr: TEventNodeArray = obj[nsKeys[i]];
          for (let j = 0; j < arr.length; ++j) {
            res.push(arr[j]);
          }
        }
      }
    }
    return res;
  }
}

const evList = EventList;

/** EventHelper maintains listener lists and delivers events on behalf of framework objects. */
export class EventHelper {
  /** Removes handlers registered under a common namespace. */
  static removeNS(ev: IIndexer<IEventList> | null | undefined, ns?: string | null): void {
    if (!ev) {
      return;
    }
    if (!ns) {
      ns = "*";
    }
    const keys = Object.keys(ev);
    for (let i = 0; i < keys.length; i += 1) {
      if (ns === "*") {
        delete ev[keys[i]];
      } else {
        evList.remove(ev[keys[i]], ns);
      }
    }
  }
  /** Inserts a listener at the requested priority. */
  static add(ev: IIndexer<IEventList>, name: string, handler: TEventHandler, nmspace?: string | null, context?: object | null, priority?: TPriority | null): void {
    if (!ev) {
      debug.checkStartDebugger();
      throw new Error(format(ERRS.ERR_ASSERTION_FAILED!, "ev is a valid object"));
    }
    if (!isFunc(handler)) {
      throw new Error(ERRS.ERR_EVENT_INVALID_FUNC!);
    }

    if (!name) {
      throw new Error(format(ERRS.ERR_EVENT_INVALID!, "[Empty]"));
    }

    const n = name, ns = !nmspace ? "*" : "" + nmspace;

    let list = ev[n];
    const node: TEventNode = evList.Node(handler, context);

    if (!list) {
      ev[n] = list = evList.Create();
    }

    evList.append(list, node, ns, priority ?? TPriority.Normal);
  }
  /** Removes matching listeners from the event table. */
  static remove(ev: IIndexer<IEventList> | null | undefined, name?: string | null, nmspace?: string | null): void {
    if (!ev) {
      return;
    }
    const ns = !nmspace ? "*" : "" + nmspace;

    if (!name) {
      EventHelper.removeNS(ev, ns);
    } else {
      // arguments supplied is name (and optionally nmspace)
      if (ns === "*") {
        delete ev[name];
      } else {
        evList.remove(ev[name], ns);
      }
    }
  }
  /** Counts the listeners registered for the event. */
  static count(ev: IIndexer<IEventList>, name: string): number {
    if (!ev) {
      return 0;
    }
    return (!name) ? 0 : evList.toArray(ev[name]).length;
  }
  /** Dispatches the supplied event arguments to the registered listeners. */
  static raise(ev: IIndexer<IEventList>, name: string, args: any): void {
    if (!ev) {
      return;
    }
    if (!!name) {
      const arr = evList.toArray(ev[name]), len = arr.length;

      for (let i = 0; i < len; i++) {
        const node: TEventNode = arr[i];
        node.fn.apply(node.context, [args]);
      }
    }
  }
  /** Invokes listeners and waits for asynchronous results. */
  static async raiseAsync(ev: IIndexer<IEventList>, name: string, args: any): Promise<any> {
    if (!ev) {
      return;
    }
    if (!!name) {
      const arr = evList.toArray(ev[name]), len = arr.length;

      for (let i = 0; i < len; i++) {
        const node: TEventNode = arr[i];
        const res: any = node.fn.apply(node.context, [args]);
        if (!!res && isThenable(res)) {
          await res as Promise<any>;
        }
      }
    }
  }
  /** Sends a change notification for a named property. */
  static raiseProp(ev: IIndexer<IEventList>, prop: string, args: any): void {
    if (!ev) {
      return;
    }
    if (!!prop) {
      const isAllProp = prop === "*";

      if (!isAllProp) {
        // notify clients who subscribed for all properties changes
        EventHelper.raise(ev, "0*", args);
      }

      EventHelper.raise(ev, "0" + prop, args);
    }
  }
  /** Waits for asynchronous property listeners to finish. */
  static async raisePropAsync(ev: IIndexer<IEventList>, prop: string, args: any): Promise<any> {
    if (!ev) {
      return;
    }
    if (!!prop) {
      const isAllProp = prop === "*";

      if (!isAllProp) {
        // notify clients who subscribed for all properties changes
        await EventHelper.raiseAsync(ev, "0*", args);
      }

      await EventHelper.raiseAsync(ev, "0" + prop, args);
    }
  }
}
