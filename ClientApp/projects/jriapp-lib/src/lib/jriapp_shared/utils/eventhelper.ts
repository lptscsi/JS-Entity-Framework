/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  TPriority, IIndexer, TEventHandler
} from "../int";
import { ERRS } from "../../lang";
import { Checks } from "./checks";
import { StringUtils } from "./strutils";
import { CoreUtils } from "./coreutils";
import { DEBUG } from "./debug";

const wildcard = "*";
const priorities = [TPriority.High, TPriority.AboveNormal, TPriority.Normal] as const;
const empty: readonly TEventNode[] = [];

/** Handler and receiver stored for one subscription. */
export type TEventNode = {
  context: object | null;
  fn: TEventHandler;
  readonly order?: number;
};

export type TEventNodeArray = TEventNode[];

export interface INamespaceMap {
  [namespace: string]: TEventNodeArray;
}

export interface IEventList {
  [priority: number]: INamespaceMap;
}

type EventTable = IIndexer<IEventList>;
type OptionalTable = EventTable | null | undefined;

class EventList {
  private static nextOrder = 0;
  private static readonly snapshots = new WeakMap<IEventList, readonly TEventNode[]>();

  static append(list: IEventList, handler: TEventHandler, context: object | null,
    namespace: string, priority: TPriority): void {
    const group = list[priority] ??= CoreUtils.Indexer<TEventNodeArray>();
    const handlers = group[namespace] ??= [];
    handlers.push({ fn: handler, context, order: this.nextOrder++ });
    this.snapshots.delete(list);
  }

  static remove(table: EventTable, name: string, namespace?: string | null): void {
    const list = table[name];
    if (!list) {
      return;
    }
    if (!namespace || namespace === wildcard) {
      delete table[name];
      return;
    }
    for (const priority of priorities) {
      const group = list[priority];
      if (group?.[namespace]) {
        delete group[namespace];
        this.snapshots.delete(list);
        if (!Object.keys(group).length) {
          delete list[priority];
        }
      }
    }
    if (!priorities.some(priority => list[priority])) {
      delete table[name];
    }
  }

  static count(list?: IEventList): number {
    if (!list) {
      return 0;
    }
    const snapshot = this.snapshots.get(list);
    if (snapshot) {
      return snapshot.length;
    }
    let count = 0;
    for (const priority of priorities) {
      const group = list[priority];
      if (group) {
        for (const namespace of Object.keys(group)) {
          count += group[namespace].length;
        }
      }
    }
    return count;
  }

  /** A running dispatch keeps its snapshot even when a listener edits the table. */
  static snapshot(list?: IEventList): readonly TEventNode[] {
    if (!list) {
      return empty;
    }
    const cached = this.snapshots.get(list);
    if (cached) {
      return cached;
    }
    const result: TEventNode[] = [];
    for (const priority of priorities) {
      const group = list[priority];
      if (group) {
        const handlers = Object.values(group).flat();
        // Namespace enumeration can reorder interleaved or numeric keys.
        handlers.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        for (const handler of handlers) {
          result.push(handler);
        }
      }
    }
    this.snapshots.set(list, result);
    return result;
  }
}

/** Maintains subscriptions and dispatches events in priority and registration order. */
export class EventHelper {
  static removeNS(table: OptionalTable, namespace?: string | null): void {
    if (table) {
      for (const name of Object.keys(table)) {
        EventList.remove(table, name, namespace);
      }
    }
  }

  static add(table: EventTable, name: string, handler: TEventHandler, namespace?: string | null,
    context?: object | null, priority?: TPriority | null): void {
    if (!table) {
      DEBUG.checkStartDebugger();
      throw new Error(StringUtils.format(ERRS.ERR_ASSERTION_FAILED!, "ev is a valid object"));
    }
    if (!Checks.isFunc(handler)) {
      throw new Error(ERRS.ERR_EVENT_INVALID_FUNC!);
    }
    if (!name) {
      throw new Error(StringUtils.format(ERRS.ERR_EVENT_INVALID!, "[Empty]"));
    }
    const rank = priority ?? TPriority.Normal;
    if (!priorities.includes(rank)) {
      throw new RangeError(StringUtils.format(ERRS.ERR_PARAM_INVALID!, "priority", rank));
    }
    const list = table[name] ??= CoreUtils.Indexer<INamespaceMap>();
    EventList.append(list, handler, context ?? null, namespace || wildcard, rank);
  }

  static remove(table: OptionalTable, name?: string | null, namespace?: string | null): void {
    if (!name) {
      EventHelper.removeNS(table, namespace);
    } else if (table) {
      EventList.remove(table, name, namespace);
    }
  }

  static count(table: OptionalTable, name: string): number {
    return name ? EventList.count(table?.[name]) : 0;
  }

  static raise(table: OptionalTable, name: string, args: unknown): void {
    for (const { fn, context } of EventList.snapshot(table?.[name])) {
      fn.call(context, args);
    }
  }

  /** Synchronous handlers run immediately. Await asynchronous handlers in sequence. */
  static async raiseAsync(table: OptionalTable, name: string, args: unknown): Promise<void> {
    for (const { fn, context } of EventList.snapshot(table?.[name])) {
      const result: unknown = fn.call(context, args);
      if (Checks.isThenable(result)) {
        await result;
      }
    }
  }

  static raiseProp(properties: OptionalTable, prop: string, args: unknown): void {
    if (!properties || !prop) {
      return;
    }
    if (prop !== wildcard) {
      EventHelper.raise(properties, wildcard, args);
    }
    EventHelper.raise(properties, prop, args);
  }

  static async raisePropAsync(properties: OptionalTable, prop: string, args: unknown): Promise<void> {
    if (!properties || !prop) {
      return;
    }
    if (prop !== wildcard) {
      await EventHelper.raiseAsync(properties, wildcard, args);
    }
    await EventHelper.raiseAsync(properties, prop, args);
  }
}
