import { fakeAsync, tick } from "@angular/core/testing";
import { DataView } from "../../jriapp_db/dataview";
import { Binding } from "../utils/binding/binding";
import { BINDING_MODE } from "../utils/binding/int";
import { BaseObject } from "../object";
import { BaseDictionary } from "./dictionary";
import { BaseList, ListItem, ListItemAspect } from "./list";

class Row extends ListItem {
  get id(): string { return this._aspect._getProp("id"); }
  get label(): string { return this._aspect._getProp("label"); }
  set label(value: string) { this._aspect._setProp("label", value); }
}

class Rows extends BaseList<Row> {
  constructor() { super([{ name: "label", dtype: "String" }]); }
  override itemFactory(aspect: ListItemAspect): Row { return new Row(aspect); }
}

class Dictionary extends BaseDictionary<Row> {
  readonly created: Row[] = [];
  constructor() {
    super("id", [{ name: "id", dtype: "String" }, { name: "label", dtype: "String" }]);
  }
  override itemFactory(aspect: ListItemAspect): Row {
    const row = new Row(aspect);
    this.created.push(row);
    return row;
  }
}

describe("BaseList", () => {
  it("isolates edits and cancellation from supplied objects", () => {
    const rows = new Rows();
    const input = { label: "original" };
    rows.fillItems([input]);
    const row = rows.items[0];
    row._aspect.beginEdit();
    row.label = "changed";
    row._aspect.cancelEdit();
    expect(input.label).toBe("original");
    input.label = "external";
    expect(row.label).toBe("original");
  });

  it("rejects stale writes before and after queued disposal", fakeAsync(() => {
    const rows = new Rows();
    rows.fillItems([{ label: "old" }]);
    const stale = rows.items[0];
    rows.fillItems([{ label: "current" }], true);
    rows.addOnValidateField(args => args.errors.push("stale"));
    expect(() => stale.label = "late").toThrow();
    expect(rows.items[0]._aspect.getAllErrors()).toEqual([]);
    tick();
    expect(() => stale.label = "later").toThrow();
    expect(stale.label).toBe("old");
    expect(rows.items[0]._aspect.getAllErrors()).toEqual([]);
  }));

  it("keeps validation messages from non-Error exceptions", () => {
    const rows = new Rows();
    rows.fillItems([{}]);
    rows.addOnValidateField(() => { throw "invalid"; });
    expect(() => rows.items[0].label = "bad").toThrow();
    expect(rows.items[0]._aspect.getErrorString()).toBe("label: invalid");
  });

  it("rejects duplicate metadata", () => {
    class Duplicate extends BaseList<Row> {
      override itemFactory(aspect: ListItemAspect): Row { return new Row(aspect); }
    }
    expect(() => new Duplicate([{ name: "id", dtype: "String" },
      { name: "id", dtype: "String" }])).toThrow();
  });

  it("tracks locally added records separately from loaded records", () => {
    const rows = new Rows();
    rows.fillItems([{}]);
    const added = rows.addNew();
    expect(rows.getNewItems()).toEqual([added]);
    rows.resetStatus();
    expect(rows.getNewItems()).toEqual([]);
  });

  it("allows initialization of a new key and then protects the index", () => {
    const rows = new Dictionary();
    rows.addOnItemAdded(({ item }) => item._aspect._setProp("id", "new"));
    const added = rows.addNew();
    expect(rows.getItemByKey("new")).toBe(added);
    expect(() => added._aspect._setProp("id", "other")).toThrow();
    expect(added._aspect.endEdit()).toBeTrue();
  });

  it("disposes prepared records when a later row fails", () => {
    const rows = new Dictionary();
    expect(() => rows.fillItems([{ id: "valid" }, {}])).toThrow();
    expect(rows.created[0].getIsDisposed()).toBeTrue();
    expect(rows.created[0]._aspect.getIsDisposed()).toBeTrue();
    expect(rows.count).toBe(0);
  });

  it("keeps the last duplicate value and reads each input key once", () => {
    const rows = new Dictionary();
    const readKey = jasmine.createSpy().and.returnValue("a");
    rows.fillItems([{ get id() { return readKey(); }, label: "first" }, { id: "a", label: "last" }]);
    expect(readKey).toHaveBeenCalledTimes(1);
    expect(rows.created.length).toBe(1);
    expect(rows.items[0].label).toBe("last");
  });

  it("prevents changes to an indexed key", () => {
    const rows = new Dictionary();
    rows.fillItems([{ id: "a" }]);
    const row = rows.items[0];
    expect(() => row._aspect._setProp("id", "b")).toThrow();
    expect(row.id).toBe("a");
    expect(rows.getItemByKey("a")).toBe(row);
    expect(rows.getItemByKey("b")).toBeUndefined();
  });

  for (const replace of [false, true]) {
    it("preserves existing rows on invalid " + (replace ? "replacement" : "append"), () => {
      const rows = new Dictionary();
      rows.fillItems([{ id: "a", label: "old" }]);
      const row = rows.items[0];
      const changed = jasmine.createSpy();
      rows.addOnFill(changed);
      rows.addOnCollChanged(changed);
      rows.objEvents.onProp("count", changed);
      expect(() => rows.fillItems([{ id: "a", label: "new" }, { id: "b" }, {}], replace)).toThrow();
      expect(rows.count).toBe(1);
      expect(rows.items[0]).toBe(row);
      expect(row.label).toBe("old");
      expect(changed).not.toHaveBeenCalled();
    });
  }

  it("rejects invalid refreshes before publishing other changes", () => {
    const rows = new Dictionary();
    rows.fillItems([{ id: "a", label: "one" }, { id: "b", label: "two" }]);
    rows.addOnValidateField(args => {
      if (args.item.label === "bad") {
        args.errors.push("invalid");
      }
    });
    expect(() => rows.fillItems([{ id: "a", label: "new" }, { id: "b", label: "bad" }])).toThrow();
    expect(rows.items.map(row => row.label)).toEqual(["one", "two"]);
  });

  it("refreshes duplicate keys without temporary records and notifies bindings", fakeAsync(() => {
    const rows = new Dictionary();
    rows.fillItems([{ id: "a", label: "one" }]);
    const row = rows.items[0];
    const view = new DataView<Row>({ dataSource: rows });
    view.refresh().catch(fail);
    tick();
    const target = Object.assign(new BaseObject(), { value: "" });
    const binding = new Binding({ source: row, target, sourcePath: "label",
      targetPath: "value", mode: BINDING_MODE.OneWay });
    const events: string[] = [];
    rows.objEvents.onProp("count", () => events.push("count"));
    rows.addOnCollChanged(() => events.push("reset"));
    rows.addOnFill(() => events.push("fill"));
    rows.fillItems([{ id: "a", label: "two" }, { id: "b" }, { id: "b" }]);
    tick();
    expect(rows.created.length).toBe(2);
    expect(rows.count).toBe(2);
    expect(view.items[0]).toBe(row);
    expect(target.value).toBe("two");
    expect(events).toEqual(["count", "reset", "fill"]);
    binding.dispose();
    view.dispose();
  }));
});
