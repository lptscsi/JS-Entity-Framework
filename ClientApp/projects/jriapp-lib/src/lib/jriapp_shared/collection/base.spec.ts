import { fakeAsync, tick } from "@angular/core/testing";
import { DataView } from "../../jriapp_db/dataview";
import { AbortError } from "../errors";
import { BaseList, ListItem, ListItemAspect } from "./list";

class Row extends ListItem {
  rank?: number | null;
  label = "";
}

class Rows extends BaseList<Row> {
  constructor(count = 0) {
    super([{ name: "label", dtype: "String" }]);
    this.fillItems(Array.from({ length: count }, () => ({})));
  }

  override itemFactory(aspect: ListItemAspect): Row {
    return new Row(aspect);
  }

  remap(item: Row, key: string): void {
    this._remapItem(item._key, key, item);
  }
}

describe("BaseCollection", () => {
  it("removes only the requested before-edit namespace", () => {
    const rows = new Rows(1);
    const removed = jasmine.createSpy();
    const retained = jasmine.createSpy();
    rows.addOnBeforeEndEdit(removed, "removed");
    rows.addOnBeforeEndEdit(retained, "retained", rows);
    rows.removeBeforeOnEndEdit("removed");
    rows.items[0]._aspect.beginEdit();
    rows.endEdit();
    expect(removed).not.toHaveBeenCalled();
    expect(retained).toHaveBeenCalledTimes(1);
    expect(retained.calls.first().object).toBe(rows);
  });

  it("rejects a foreign item with the same key without disposing it", () => {
    const rows = new Rows(1);
    const other = new Rows(1);
    const foreign = other.items[0];
    expect(() => rows.removeItem(foreign)).toThrow();
    expect(foreign.getIsDisposed()).toBeFalse();
    expect(other.getItemByKey(foreign._key)).toBe(foreign);
    expect(rows.count).toBe(1);
  });

  it("searches from the requested boundary when skipping deleted rows", () => {
    const rows = new Rows(5);
    spyOnProperty(rows.items[0]._aspect, "isDeleted").and.returnValue(true);
    spyOnProperty(rows.items[4]._aspect, "isDeleted").and.returnValue(true);
    rows.goTo(2);
    expect(rows.moveFirst(true)).toBeTrue();
    expect(rows.currentPos).toBe(1);
    rows.goTo(2);
    expect(rows.moveLast(true)).toBeTrue();
    expect(rows.currentPos).toBe(3);
  });

  it("does not commit intermediate positions in a deleted range", () => {
    const rows = new Rows(3);
    rows.moveFirst();
    for (const row of rows.items) {
      spyOnProperty(row._aspect, "isDeleted").and.returnValue(true);
    }
    const changed = jasmine.createSpy();
    rows.addOnCurrentChanged(changed);
    expect(rows.moveNext(true)).toBeFalse();
    expect(rows.currentPos).toBe(0);
    expect(rows.moveLast(true)).toBeFalse();
    expect(changed).not.toHaveBeenCalled();
  });

  it("scans long deleted ranges without recursion", () => {
    const rows = new Rows(2);
    const deleted = rows.items[1];
    spyOnProperty(deleted._aspect, "isDeleted").and.returnValue(true);
    rows.items.push(...Array<Row>(15000).fill(deleted));
    rows.moveFirst();
    expect(rows.moveNext(true)).toBeFalse();
    expect(rows.currentPos).toBe(0);
  });

  it("refuses duplicate remaps before changing either entry", () => {
    const rows = new Rows(2);
    const [a, b] = rows.items;
    const old = a._key;
    expect(() => rows.remap(a, b._key)).toThrow();
    expect(a._key).toBe(old);
    expect(rows.getItemByKey(old)).toBe(a);
    expect(rows.getItemByKey(b._key)).toBe(b);
  });

  it("moves validation errors with the key", () => {
    const rows = new Rows(1);
    const item = rows.items[0];
    const old = item._key;
    rows.errors.addError(item, "label", ["invalid"]);
    rows.remap(item, "server");
    expect(rows.getItemByKey(old)).toBeUndefined();
    expect(rows.getItemByKey("server")).toBe(item);
    expect(rows.getItemsWithErrors()).toEqual([item]);
    expect(rows.errors.getErrors(item)?.["label"]).toEqual(["invalid"]);
  });

  for (const queued of [false, true]) {
    for (const source of ["comparator", "reset", "loading"]) {
      it("rejects and reports a failed " + source + " once, queued=" + queued, fakeAsync(() => {
        const rows = new Rows(2);
        const [selected, other] = rows.items;
        selected.rank = 2;
        other.rank = 1;
        rows.currentItem = selected;
        const failure = new Error(source);
        const report = spyOn(rows, "handleError").and.returnValue(true);
        const failed = jasmine.createSpy();
        if (queued) {
          rows._getInternal().setIsLoading(true);
        }
        const throwFailure = () => { throw failure; };
        if (source === "comparator") {
          Object.defineProperty(selected, "rank", { get: throwFailure });
        } else if (source === "reset") {
          rows.addOnCollChanged(throwFailure);
        } else {
          rows.objEvents.onProp("isLoading", () => {
            if (rows.isLoading) {
              throwFailure();
            }
          });
        }
        rows.sortLocal(["rank"], "ASC").then(fail, failed);
        if (queued) {
          tick();
          rows._getInternal().setIsLoading(false);
        }
        tick();
        expect(failed).toHaveBeenCalledOnceWith(failure);
        expect(report).toHaveBeenCalledTimes(1);
        expect(rows.isLoading).toBeFalse();
        expect(rows.currentItem).toBe(selected);
      }));
    }
  }

  it("ignores reentrant disposal during clearing", fakeAsync(() => {
    const rows = new Rows(1);
    const clearing = jasmine.createSpy().and.callFake(() => rows.dispose());
    rows.addOnClearing(clearing);
    rows.dispose();
    tick();
    expect(clearing).toHaveBeenCalledTimes(1);
    expect(rows.getIsDisposed()).toBeTrue();
  }));

  it("finishes disposal even when clearing and disposal handlers throw", fakeAsync(() => {
    const rows = new Rows(1);
    const item = rows.items[0];
    const error = new Error("clear");
    rows.addOnClearing(() => { throw error; });
    rows.objEvents.addOnDisposed(() => { throw new Error("dispose"); });
    expect(() => rows.dispose()).toThrow(error);
    tick();
    expect(rows.getIsDisposed()).toBeTrue();
    expect(rows.count).toBe(0);
    expect(item.getIsDisposed()).toBeTrue();
  }));

  it("preserves empty, unselected and repeated navigation behavior", () => {
    const rows = new Rows();
    expect(rows.moveFirst()).toBeFalse();
    expect(rows.moveLast()).toBeFalse();
    expect(rows.getItemByKey("missing")).toBeUndefined();
    rows.fillItems([{}]);
    expect(rows.currentItem).toBeNull();
    expect(rows.moveNext()).toBeFalse();
    expect(rows.movePrev()).toBeFalse();
    const log: string[] = [];
    rows.addOnCurrentChanging(() => log.push("before"));
    rows.addOnCurrentChanged(() => log.push("after"));
    expect(rows.moveFirst()).toBeTrue();
    expect(rows.moveFirst()).toBeTrue();
    expect(rows.moveLast()).toBeFalse();
    expect(rows.goTo(0)).toBeFalse();
    rows.currentItem = rows.items[0];
    expect(log).toEqual(["before", "after", "before", "after"]);
  });

  it("keeps fill, edit, removal and clear notifications ordered", fakeAsync(() => {
    const rows = new Rows();
    const log: string[] = [];
    rows.addOnCollChanged(args => log.push(args.changeType));
    rows.addOnFill(() => log.push("filled"));
    rows.addOnCurrentChanged(() => log.push("selected"));
    rows.objEvents.onProp("count", () => log.push("count"));
    rows.fillItems([{}]);
    const original = rows.items[0];
    expect(log).toEqual(["count", "Reset", "filled"]);
    log.length = 0;
    const added = rows.addNew();
    expect(rows.isEditing).toBeTrue();
    expect(rows.getItemByKey(added._key)).toBe(added);
    rows.endEdit();
    expect(rows.isEditing).toBeFalse();
    rows.removeItem(added);
    expect(added.getIsDisposed()).toBeTrue();
    expect(rows.currentItem).toBe(original);
    expect(log).toEqual(["Add", "count", "selected", "Remove", "count", "selected"]);
    rows.clear();
    expect(rows.count).toBe(0);
    expect(original._aspect.isDetached).toBeTrue();
    expect(original.getIsDisposed()).toBeFalse();
    tick();
    expect(original.getIsDisposed()).toBeTrue();
  }));

  it("honors paging and cancellation", () => {
    const rows = new Rows();
    rows.pageIndex = 1;
    expect(rows.pageIndex).toBe(0);
    rows.options.enablePaging = true;
    rows.pageSize = 3;
    rows.totalCount = 7;
    expect(rows.pageCount).toBe(3);
    rows.pageIndex = 1;
    rows.addOnPageChanging(args => { args.isCancel = true; });
    rows.pageIndex = 2;
    expect(rows.pageIndex).toBe(1);
  });

  it("keeps field and item errors separate and drops empty entries", () => {
    const rows = new Rows(1);
    const item = rows.items[0];
    rows.errors.addError(item, null, ["row"]);
    rows.errors.addError(item, "rank", ["field"]);
    rows.errors.addError(item, "rank", []);
    expect(rows.errors.getErrors(item)?.["*"]).toEqual(["row"]);
    rows.errors.removeError(item, "");
    expect(rows.errors.getErrors(item)).toBeUndefined();
    expect(rows.getItemsWithErrors()).toEqual([]);
  });

  it("orders nullish values and secondary keys and restores the selected object", fakeAsync(() => {
    const rows = new Rows(4);
    const [a, b, c, d] = rows.items;
    a.rank = b.rank = 1;
    a.label = "z";
    b.label = "a";
    c.rank = null;
    rows.currentItem = a;
    rows.sortLocal(["rank", "label"], "ASC").catch(fail);
    tick();
    expect(rows.items).toEqual([c, d, b, a]);
    expect(rows.currentItem).toBe(a);
    rows.sortLocal(["rank", "label"], "DESC").catch(fail);
    tick();
    expect(rows.items).toEqual([a, b, c, d]);
  }));

  it("refreshes and disposes a view without disposing source items", fakeAsync(() => {
    const rows = new Rows(2);
    const view = new DataView<Row>({ dataSource: rows });
    view.refresh().catch(fail);
    tick();
    expect(view.items[0]).toBe(rows.items[0]);
    expect(view.currentItem).toBe(rows.items[0]);
    view.moveLast();
    view.refresh().catch(fail);
    tick();
    expect(view.currentItem).toBe(rows.items[0]);
    view.dispose();
    tick();
    expect(rows.items[0].getIsDisposed()).toBeFalse();
    expect(rows.items[0]._aspect.isDetached).toBeFalse();
  }));

  it("cancels a pending sort on disposal", fakeAsync(() => {
    const rows = new Rows(1);
    rows._getInternal().setIsLoading(true);
    const failed = jasmine.createSpy();
    rows.sortLocal(["rank"], "ASC").catch(failed);
    rows.dispose();
    rows.dispose();
    tick();
    expect(failed).toHaveBeenCalledOnceWith(jasmine.any(AbortError));
    expect(failed.calls.first().args[0].reason).toBe("Sort cancelled");
  }));
});
