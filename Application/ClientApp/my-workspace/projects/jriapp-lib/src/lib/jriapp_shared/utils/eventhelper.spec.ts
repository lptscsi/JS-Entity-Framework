import { ObjectEvents } from "../events";
import { TPriority } from "../int";
import { CoreUtils } from "./coreutils";
import { EventHelper, IEventList } from "./eventhelper";

describe("EventHelper", () => {
  let events: ObjectEvents<{ name: string }>;
  let calls: string[];

  beforeEach(() => {
    events = new ObjectEvents();
    calls = [];
  });

  it("isolates named events from properties even with the legacy prefix", () => {
    events.on("0name", () => calls.push("event"));
    events.onProp("name", () => calls.push("property"));
    events.raiseProp("name");
    events.raise("0name", {});
    expect(calls).toEqual(["property", "event"]);
  });

  it("limits offProp to properties and removes both kinds with offNS", () => {
    events.on("save", () => calls.push("save"), "editor");
    events.onProp("name", () => calls.push("name"), "editor");
    events.onProp("*", () => calls.push("all"), "other");
    events.offProp(null, "editor");
    events.raiseProp("name");
    events.raise("save", {});
    expect(calls).toEqual(["all", "save"]);
    events.onProp("name", () => calls.push("name"), "editor");
    events.offNS("editor");
    events.raiseProp("name");
    expect(events.canRaise("save")).toBeFalse();
    expect(calls).toEqual(["all", "save", "all"]);
  });

  it("clears both tables on disposal", () => {
    events.on("save", () => calls.push("save"));
    events.onProp("name", () => calls.push("name"));
    events.off();
    events.raiseProp("name");
    events.raise("save", {});
    expect(calls).toEqual([]);
  });

  it("preserves registration order within each priority across namespaces", () => {
    for (const ns of ["a", "2", "a", "1"]) {
      events.on("save", () => calls.push(ns), ns);
    }
    events.on("save", () => calls.push("above"), "a", null, TPriority.AboveNormal);
    events.on("save", () => calls.push("high"), "b", null, TPriority.High);
    events.raise("save", {});
    expect(calls).toEqual(["high", "above", "a", "2", "a", "1"]);
  });

  it("drops empty entries while preserving other namespaces", () => {
    const table = CoreUtils.Indexer<IEventList>();
    EventHelper.add(table, "save", () => {}, "a");
    EventHelper.add(table, "save", () => {}, "b", null, TPriority.High);
    EventHelper.add(table, "other", () => {}, "a");
    EventHelper.removeNS(table, "a");
    expect(Object.keys(table)).toEqual(["save"]);
    expect(EventHelper.count(table, "save")).toBe(1);
    EventHelper.remove(table, "save", "b");
    expect(Object.keys(table)).toEqual([]);
  });

  it("uses a stable snapshot and makes mutations visible to nested dispatch", () => {
    events.on("save", () => {
      calls.push("first");
      events.off("save");
      events.on("save", () => calls.push("new"));
      events.raise("save", {});
    });
    events.on("save", () => calls.push("last"));
    events.raise("save", {});
    expect(calls).toEqual(["first", "new", "last"]);
  });

  it("retains the receiver and arguments", () => {
    const receiver = {};
    const handler = jasmine.createSpy();
    events.on("save", handler, "a", receiver);
    events.raise("save", 42);
    expect(handler.calls.first().object).toBe(receiver);
    expect(handler).toHaveBeenCalledOnceWith(42);
  });

  it("rejects invalid handlers and priorities before storing them", () => {
    expect(() => events.on("save", null!)).toThrow();
    expect(() => events.on("save", () => {}, null, null, 9 as TPriority)).toThrow();
    expect(events.canRaise("save")).toBeFalse();
  });

  it("awaits callable thenables and promises in sequence", async () => {
    events.on("save", () => Object.assign(() => {}, {
      then(resolve: () => void) { calls.push("thenable"); resolve(); }
    }));
    events.on("save", async () => { await Promise.resolve(); calls.push("promise"); });
    events.on("save", () => calls.push("last"));
    await events.raiseAsync("save", {});
    expect(calls).toEqual(["thenable", "promise", "last"]);
  });

  it("propagates rejections without starting subsequent handlers", async () => {
    const failure = new Error("failed");
    events.on("save", () => Promise.reject(failure));
    events.on("save", () => calls.push("last"));
    await expectAsync(events.raiseAsync("save", {})).toBeRejectedWith(failure);
    expect(calls).toEqual([]);
  });

  it("dispatches wildcard handlers first and only once for a wildcard change", async () => {
    events.onProp("*", async () => { await Promise.resolve(); calls.push("all"); });
    events.onProp("name", () => calls.push("name"));
    await events.raisePropAsync("name");
    await events.raisePropAsync("*");
    expect(calls).toEqual(["all", "name", "all"]);
  });
});
