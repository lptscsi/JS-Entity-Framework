import { fakeAsync, tick } from "@angular/core/testing";
import { BaseObject } from "../object";
import { BaseList, ListItem, ListItemAspect } from "./list";

class Rows extends BaseList<ListItem> {
  constructor() {
    super([{ name: "label", dtype: "String" }]);
    this.fillItems([{ label: "first" }, { label: "second" }]);
  }

  override itemFactory(aspect: ListItemAspect): ListItem {
    return new ListItem(aspect);
  }

  remap(item: ListItem, key: string): void {
    this._remapItem(item._key, key, item);
  }
}

describe("CollectionItem", () => {
  let rows: Rows;
  let item: ListItem;

  beforeEach(() => {
    rows = new Rows();
    item = rows.items[0];
  });

  it("releases the aspect and record once even on repeated disposal", () => {
    const disposed = jasmine.createSpy();
    item.objEvents.addOnDisposed(disposed);
    item.dispose();
    item.dispose();
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(item.getIsDisposed()).toBeTrue();
    expect(item._aspect.getIsDisposed()).toBeTrue();
    expect(rows.count).toBe(1);
  });

  for (const kind of ["item", "aspect", "object"]) {
    it("ignores recursive disposal of the " + kind, () => {
      const target = kind === "item" ? item : kind === "aspect" ? item._aspect : new BaseObject();
      let calls = 0;
      target.objEvents.addOnDisposed(() => {
        if (++calls === 1) {
          target.dispose();
        }
      });
      target.dispose();
      expect(calls).toBe(1);
      expect(target.getIsDisposed()).toBeTrue();
    });
  }

  it("finishes item cleanup and preserves the first disposal failure", () => {
    const failure = new Error("aspect");
    item._aspect.objEvents.addOnDisposed(() => { throw failure; });
    item.objEvents.addOnDisposed(() => { throw new Error("item"); });
    expect(() => item.dispose()).toThrow(failure);
    expect(item.getIsDisposed()).toBeTrue();
    expect(item._aspect.getIsDisposed()).toBeTrue();
  });

  it("cancels the active edit before removing the row", () => {
    item._aspect.beginEdit();
    item._aspect._setProp("label", "changed");
    rows.removeItem(item);
    expect(item._aspect._getProp("label")).toBe("first");
    expect(rows.isEditing).toBeFalse();
    expect(item._aspect.isDetached).toBeTrue();
    expect(item.getIsDisposed()).toBeTrue();
    expect(item._aspect.getIsDisposed()).toBeTrue();
    expect(rows.items[0]._aspect.beginEdit()).toBeTrue();
  });

  it("removes a new row only once when cancellation already disposes it", () => {
    const added = rows.addNew();
    const disposed = jasmine.createSpy();
    added.objEvents.addOnDisposed(disposed);
    rows.removeItem(added);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(rows.count).toBe(2);
    expect(rows.isEditing).toBeFalse();
    expect(added._aspect.getIsDisposed()).toBeTrue();
  });

  it("releases the editor during a batch update", () => {
    item._aspect.beginEdit();
    rows.isUpdating = true;
    rows.removeItem(item);
    rows.isUpdating = false;
    expect(rows.isEditing).toBeFalse();
    expect(item.getIsDisposed()).toBeTrue();
    expect(rows.count).toBe(1);
  });

  it("handles a second removal request from the cancellation listener", () => {
    item._aspect.beginEdit();
    rows.addOnBeforeEndEdit(() => rows.removeItem(item));
    rows.removeItem(item);
    expect(item.getIsDisposed()).toBeTrue();
    expect(rows.count).toBe(1);
  });

  it("finishes disposal if a listener interrupts cancellation", () => {
    item._aspect.beginEdit();
    rows.addOnBeforeEndEdit(() => { throw new Error("cancel"); });
    expect(() => item.dispose()).toThrowError("cancel");
    expect(rows.isEditing).toBeFalse();
    expect(item.getIsDisposed()).toBeTrue();
    expect(item._aspect.getIsDisposed()).toBeTrue();
    expect(rows.count).toBe(1);
  });

  it("follows key remapping through removal", () => {
    rows.remap(item, "server");
    expect(item._key).toBe("server");
    item.dispose();
    expect(rows.getItemByKey("server")).toBeUndefined();
  });

  it("releases every owned item after collection disposal", fakeAsync(() => {
    const items = rows.items.slice();
    rows.dispose();
    tick();
    for (const row of items) {
      expect(row.getIsDisposed()).toBeTrue();
      expect(row._aspect.getIsDisposed()).toBeTrue();
    }
  }));
});
