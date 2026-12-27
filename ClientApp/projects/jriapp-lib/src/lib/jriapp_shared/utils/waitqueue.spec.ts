import { fakeAsync, tick } from "@angular/core/testing";
import { BaseObject } from "../object";
import { IWaitQueueItem, WaitQueue } from "./waitqueue";

class Owner extends BaseObject {
  ready = false;
  other = false;

  markDirty(): void {
    this.setDisposing();
  }
}

class TestQueue extends WaitQueue {
  check(value: boolean): void {
    this._checkQueue("ready", value);
  }
}

describe("WaitQueue", () => {
  let owner: Owner;
  let queue: TestQueue;
  let log: string[];

  beforeEach(() => {
    owner = new Owner();
    queue = new TestQueue(owner);
    log = [];
  });

  function add(name: string, options: Partial<IWaitQueueItem> = {}): void {
    queue.enQueue({
      prop: "ready",
      predicate: (value: unknown) => !!value,
      action: () => log.push(name),
      onCancel: () => log.push("cancel " + name),
      ...options
    });
  }

  it("checks immediately and reads the latest value once per timer", fakeAsync(() => {
    const predicate = (value: unknown) => {
      log.push(String(value));
      return !!value;
    };
    add("first", { predicate });
    expect(log).toEqual(["false"]);
    owner.objEvents.raiseProp("ready");
    owner.objEvents.raiseProp("ready");
    tick();
    expect(log).toEqual(["false", "false", "false", "false"]);
    owner.objEvents.raiseProp("ready");
    owner.ready = true;
    tick();
    expect(log.slice(-2)).toEqual(["true", "first"]);
    add("immediate");
    expect(log.at(-1)).toBe("immediate");
    owner.ready = false;
    add("later", { predicate });
    log.length = 0;
    tick();
    expect(log).toEqual(["false", "false"]);
  }));

  it("subscribes once per property and releases empty queues independently", fakeAsync(() => {
    const on = spyOn(owner.objEvents, "onProp").and.callThrough();
    const off = spyOn(owner.objEvents, "offProp").and.callThrough();
    add("a");
    add("b");
    add("c", { prop: "other" });
    tick();
    expect(on).toHaveBeenCalledTimes(2);
    owner.ready = owner.other = true;
    owner.objEvents.raiseProp("other");
    owner.objEvents.raiseProp("ready");
    tick();
    expect(log).toEqual(["c", "a"]);
    expect(off).toHaveBeenCalledOnceWith("other", queue.uniqueID);
    owner.objEvents.raiseProp("ready");
    tick();
    expect(log).toEqual(["c", "a", "b"]);
    expect(off).toHaveBeenCalledWith("ready", queue.uniqueID);
    add("d");
    expect(on).toHaveBeenCalledTimes(3);
    tick();
  }));

  it("stops at the first eligible ungrouped task and keeps skipped entries", fakeAsync(() => {
    add("skip", { predicate: () => false });
    add("single", { groupName: "" });
    add("tail", { predicate: (value: unknown) => { log.push("predicate"); return !!value; } });
    tick();
    log.length = 0;
    queue.check(true);
    queue.dispose();
    expect(log).toEqual(["single", "cancel skip", "cancel tail"]);
  }));

  for (const lastWins of [false, true]) {
    it("uses the newest eligible group member's lastWins=" + lastWins, fakeAsync(() => {
      function entry(name: string, groupName: string, wins: boolean, enabled = true) {
        add(name, {
          groupName, lastWins: wins,
          predicate: (value: unknown) => {
            if (value) {
              log.push("check " + name);
            }
            return !!value && enabled;
          }
        });
      }
      entry("a", "x", !lastWins);
      entry("b", "y", false);
      entry("c", "x", !lastWins);
      entry("d", "", false);
      entry("e", "x", lastWins);
      entry("f", "x", !lastWins, false);
      tick();
      queue.check(true);
      queue.dispose();
      expect(log).toEqual([
        "check a", "check b", "check c", "check d", "check e", "check f",
        ...(lastWins ? ["cancel c", "cancel a", "e"] : ["e", "c", "a"]),
        "cancel b", "cancel d", "cancel f"
      ]);
    }));
  }

  it("preserves callback order across large interleaved groups", fakeAsync(() => {
    const ids = Array.from({ length: 300 }, (_, i) => i);
    for (const id of ids) {
      add(String(id), { groupName: String(id % 3), lastWins: id % 3 === 1 });
    }
    for (let group = 0; group < 3; group++) {
      queue.check(true);
    }
    tick();
    const members = (group: number) => ids.filter(id => id % 3 === group).reverse().map(String);
    const middle = members(1);
    expect(log).toEqual([
      ...members(0), ...middle.slice(1).map(id => "cancel " + id), middle[0], ...members(2)
    ]);
  }));

  it("binds the owner, forwards errors and continues the group", fakeAsync(() => {
    const error = new Error("action");
    const handle = spyOn(owner, "handleError").and.returnValue(true);
    add("next", { groupName: "x" });
    add("throw", {
      groupName: "x", actionArgs: [1, "two"],
      action: function (this: Owner, ...args: unknown[]) {
        expect(this).toBe(owner);
        expect(args).toEqual([1, "two"]);
        throw error;
      }
    });
    queue.check(true);
    expect(handle).toHaveBeenCalledOnceWith(error, queue);
    expect(log).toEqual(["next"]);
    tick();
  }));

  it("removes the batch before reentrant cancellations and actions", fakeAsync(() => {
    add("old", { groupName: "x", onCancel: () => add("from cancel") });
    add("win", { groupName: "x", lastWins: true, action: () => {
      log.push("winner");
      add("from action");
    } });
    owner.ready = true;
    queue.check(true);
    expect(log).toEqual(["from cancel", "winner", "from action"]);
    tick();
    expect(log.length).toBe(3);
  }));

  for (const dispose of [false, true]) {
    it("cancels the remaining batch when work stops, dispose=" + dispose, fakeAsync(() => {
      add("older", { groupName: "x" });
      add("stop", { groupName: "x", action: () => dispose ? queue.dispose() : owner.markDirty() });
      add("pending");
      queue.check(true);
      add("new");
      tick();
      expect(log).toEqual(dispose
        ? ["cancel pending", "cancel older", "cancel new"]
        : ["cancel older", "cancel new"]);
      queue.dispose();
      expect(log.filter(entry => entry === "cancel pending").length).toBe(1);
    }));
  }

  it("cancels pending tasks in object key order and ignores stale timers", fakeAsync(() => {
    const predicate = jasmine.createSpy().and.returnValue(false);
    for (const prop of ["ready", "10", "other", "2", "ready"]) {
      add(prop, { prop, predicate });
    }
    predicate.calls.reset();
    queue.dispose();
    tick();
    expect(predicate).not.toHaveBeenCalled();
    expect(log).toEqual(["cancel 2", "cancel 10", "cancel ready", "cancel ready", "cancel other"]);
  }));

  it("propagates predicate failures without removing the task", fakeAsync(() => {
    const error = new Error("predicate");
    expect(() => add("p", { predicate: () => { throw error; } })).toThrow(error);
    queue.dispose();
    expect(log).toEqual(["cancel p"]);
  }));

  it("uses only own enumerable options and supplies empty arguments by default", fakeAsync(() => {
    const action = jasmine.createSpy();
    const item = Object.assign(Object.create({ actionArgs: ["ignored"], lastWins: true }), {
      prop: "ready", predicate: (value: boolean) => value, groupName: "x", action
    });
    add("first", { groupName: "x" });
    queue.enQueue(item);
    queue.check(true);
    expect(action).toHaveBeenCalledOnceWith();
    expect(log).toEqual(["first"]);
    tick();
  }));

  it("stops disposal at a throwing cancellation callback", fakeAsync(() => {
    const error = new Error("cancel");
    add("first", { onCancel: () => { throw error; } });
    add("second");
    expect(() => queue.dispose()).toThrow(error);
    expect(queue.getIsStateDirty()).toBeTrue();
    expect(queue.getIsDisposed()).toBeFalse();
    tick();
    expect(log).toEqual([]);
  }));

  it("propagates cancellation failures after detaching the group", fakeAsync(() => {
    const error = new Error("cancel");
    add("a", { groupName: "x", onCancel: () => { throw error; } });
    add("b", { groupName: "x", lastWins: true });
    expect(() => queue.check(true)).toThrow(error);
    queue.dispose();
    tick();
    expect(log).toEqual([]);
  }));

  it("propagates errors from the owner's handler and removes the listener", fakeAsync(() => {
    const error = new Error("handler");
    spyOn(owner, "handleError").and.throwError(error);
    const off = spyOn(owner.objEvents, "offProp").and.callThrough();
    add("throw", { action: () => { throw new Error("action"); } });
    expect(() => queue.check(true)).toThrow(error);
    expect(off).toHaveBeenCalledOnceWith("ready", queue.uniqueID);
    tick();
  }));
});
