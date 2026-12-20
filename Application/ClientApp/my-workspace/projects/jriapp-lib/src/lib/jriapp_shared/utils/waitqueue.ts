/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseObject, IBaseObject } from "../object";
import { CoreUtils } from "./coreutils";

const { getNewID, Indexer, extend } = CoreUtils;

/** Work waiting for an observed property to satisfy a condition. */
export interface IWaitQueueItem {
  /** Owner property whose changes trigger a condition check. */
  prop: string;
  /** Groups related requests so newer work can supersede earlier work. */
  groupName?: string | null;
  /** Returns true when the current property value permits the action. */
  predicate: (val: any) => boolean;
  /** Callback to run once the condition is satisfied. */
  action: (...args: any[]) => void;
  /** Arguments passed to the callback. */
  actionArgs?: any[];
  /** Lets a newer request replace pending work in the same group. */
  lastWins?: boolean;
  /** Called instead of the action when the owner is disposed or a newer task wins. */
  onCancel?: () => void;
}

interface IWaitQueueTask {
  predicate: (value: unknown) => boolean;
  action: (...args: unknown[]) => void;
  group: string | null | undefined;
  lastWins: boolean;
  onCancel?: () => void;
  args: unknown[];
}

/** WaitQueue watches owner properties and runs queued actions when their conditions become true. */
export class WaitQueue extends BaseObject {
  private _uniqueID: string;
  private _owner: IBaseObject | null;
  private _queue: { [property: string]: IWaitQueueTask[] };
  constructor(owner: IBaseObject) {
    super();
    this._uniqueID = getNewID("wq");
    this._owner = owner;
    this._queue = Indexer();
  }
  /** Stops observing the owner and releases pending work. */
  override dispose(): void {
    if (this.getIsDisposed()) {
      return;
    }
    this.setDisposing();
    this._owner!.objEvents.offNS(this.uniqueID);
    const pending = Object.values(this._queue).flat();
    this._queue = Indexer();
    this._owner = null;
    for (const task of pending) {
      task.onCancel?.();
    }
    super.dispose();
  }
  protected _checkQueue(prop: string, value: unknown): void {
    if (!this._owner || this._owner.getIsStateDirty()) {
      return;
    }
    const queue = this._queue[prop];
    if (!queue?.length) {
      return;
    }

    const batch = this.selectTasks(queue, value);
    try {
      if (batch.length) {
        // Callbacks can enqueue more work and synchronously check this queue again.
        this.removeTasks(queue, batch);
        this.executeTasks(batch);
      }
    } finally {
      if (!queue.length && this._queue[prop] === queue && this._owner) {
        delete this._queue[prop];
        this._owner.objEvents.offProp(prop, this.uniqueID);
      }
    }
  }

  private selectTasks(queue: readonly IWaitQueueTask[], value: unknown): IWaitQueueTask[] {
    const batch: IWaitQueueTask[] = [];
    let group: string | undefined;
    for (const task of queue) {
      if (!task.predicate(value)) {
        continue;
      }
      if (!group) {
        if (!task.group) {
          return [task];
        }
        group = task.group;
      }
      if (task.group === group) {
        batch.push(task);
      }
    }
    return batch;
  }

  private removeTasks(queue: IWaitQueueTask[], batch: readonly IWaitQueueTask[]): void {
    const selected = new Set(batch);
    let write = 0;
    for (const task of queue) {
      if (!selected.has(task)) {
        queue[write++] = task;
      }
    }
    queue.length = write;
  }

  private executeTasks(batch: readonly IWaitQueueTask[]): void {
    // The newest match decides whether older matches are cancelled before it runs.
    const newest = batch.length - 1;
    if (batch[newest].lastWins) {
      for (let i = newest - 1; i >= 0; i--) {
        batch[i].onCancel?.();
      }
      this.executeTask(batch[newest]);
      return;
    }
    for (let i = newest; i >= 0; i--) {
      this.executeTask(batch[i]);
    }
  }

  private executeTask(task: IWaitQueueTask): void {
    if (!this._owner || this._owner.getIsStateDirty()) {
      task.onCancel?.();
      return;
    }
    try {
      task.action.apply(this._owner, task.args);
    } catch (error) {
      this._owner.handleError(error, this);
    }
  }
  /** Registers an action and checks whether the observed value already permits it. */
  enQueue(item: IWaitQueueItem): void {
    const { prop, task } = this.normalizeTask(item);
    if (!this._owner || this._owner.getIsStateDirty()) {
      item.onCancel?.();
      return;
    }

    let queue = this._queue[prop];
    if (!queue) {
      queue = [];
      this._queue[prop] = queue;
      this._owner.objEvents.onProp(prop, () => this.scheduleCheck(prop), this.uniqueID);
    }

    queue.push(task);
    this._checkQueue(prop, Reflect.get(this._owner, prop));
    this.scheduleCheck(prop);
  }

  private normalizeTask(item: IWaitQueueItem): { prop: string; task: IWaitQueueTask } {
    const opts = extend({ prop: "", groupName: null as string | null }, item);
    return {
      prop: opts.prop,
      task: {
        predicate: opts.predicate,
        action: opts.action,
        onCancel: opts.onCancel,
        group: opts.groupName,
        lastWins: opts.lastWins ?? false,
        args: opts.actionArgs || []
      }
    };
  }

  private scheduleCheck(prop: string): void {
    // Each timer can advance a separate batch, including work enqueued later.
    setTimeout(() => {
      if (!this.getIsStateDirty() && this._owner) {
        this._checkQueue(prop, Reflect.get(this._owner, prop));
      }
    }, 0);
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "WaitQueue " + this._uniqueID;
  }
  /** Identifier used to remove this queue's subscriptions. */
  get uniqueID(): string {
    return this._uniqueID;
  }
  /** Object whose properties determine when queued work can run. */
  get owner(): IBaseObject {
    return this._owner!;
  }
}
