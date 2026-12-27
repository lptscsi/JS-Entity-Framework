import { HttpClient, provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { fakeAsync, TestBed, tick } from "@angular/core/testing";
import { IFieldInfo } from "../jriapp_shared/collection/int";
import { DbContext } from "./dbcontext";
import { IEntityItem } from "./int";
import { ChildDataView } from "./child_dataview";
import { BaseList, ListItem, ListItemAspect } from "../jriapp_shared/collection/list";
import { DataView } from "./dataview";

class Row extends ListItem {
  rank = 0;
}

class Rows extends BaseList<Row> {
  constructor(...ranks: number[]) {
    super([{ name: "rank", dtype: "Integer" }]);
    this.fillItems(ranks.map(() => ({})));
    this.items.forEach((row, i) => row.rank = ranks[i]);
    this.moveFirst();
  }

  override itemFactory(aspect: ListItemAspect): Row {
    return new Row(aspect);
  }

  remap(item: Row, key: string): void {
    const old = item._key;
    this._remapItem(old, key, item);
    this._onCollectionChanged({
      changeType: "Remap", reason: "None", oper: "Commit", items: [item], old_key: old, new_key: key
    });
  }

  status(item: Row): void {
    this._onItemStatusChanged(item, "None");
  }

  repeatAdd(item: Row): void {
    this._onCollectionChanged({ changeType: "Add", reason: "None", oper: "Fill", items: [item] });
  }
}

const ascending = (a: Row, b: Row) => a.rank - b.rank;
const ranks = (view: DataView<Row>) => view.items.map(row => row.rank);

describe("JRIApp DataView", () => {
  it("coalesces requests and delivers fill before selection and refresh", fakeAsync(() => {
    const rows = new Rows(3, 1, 2);
    const view = new DataView({ dataSource: rows, refreshTimeout: 20, fn_filter: row => row.rank > 1 });
    const log: string[] = [];
    view.addOnCollChanged(e => log.push([e.changeType, e.oper, e.reason, e.items.length].join("/")));
    view.addOnFill(e => log.push("fill/" + e.newItems.length));
    view.addOnViewRefreshed(() => log.push("selected/" + view.currentItem?.rank));
    const first = view.refresh();
    first.then(() => log.push("done"));
    tick(10);
    expect(view.refresh()).toBe(first);
    tick(19);
    expect(log).toEqual([]);
    tick(1);
    expect(log).toEqual(["Reset/Fill/Refresh/2", "fill/2", "selected/3", "done"]);
    expect(ranks(view)).toEqual([3, 2]);
    expect(view.totalCount).toBe(2);
    expect(view.appendItems([rows.items[1], rows.items[1]])).toEqual([rows.items[1]]);
    expect(view.totalCount).toBe(3);
    expect(view.currentItem).toBe(rows.items[0]);
  }));

  it("supports delegated and local sorting, pages and empty results", fakeAsync(() => {
    const rows = new Rows(3, 1, 2);
    const handler = jasmine.createSpy().and.resolveTo();
    const view = new DataView({ dataSource: rows, fn_sortHandler: handler, fn_filter: () => true });
    view.sort(["rank"], "DESC").catch(fail);
    expect(handler).toHaveBeenCalledWith(["rank"], "DESC");
    view.pageSize = 2;
    view.isPagingEnabled = true;
    tick();
    view.sortLocal(["rank"], "ASC").catch(fail);
    tick();
    expect(ranks(view)).toEqual([1, 2]);
    view.pageIndex = 1;
    tick();
    expect(view.pageIndex).toBe(1);
    expect(view.totalCount).toBe(3);
    expect(ranks(view)).toEqual([3]);
    view.fn_filter = () => false;
    tick();
    expect(view.currentItem).toBeNull();
    expect(view.totalCount).toBe(0);
    expect(view.pageIndex).toBe(0);
  }));

  it("propagates edits, status, deletion veto, remap, removal and reset", fakeAsync(() => {
    const rows = new Rows(3, 1);
    const view = new DataView({ dataSource: rows, fn_filter: row => row.rank > 1 });
    view.refreshSync();
    const [a, b] = rows.items;
    const events: string[] = [];
    view.addOnBeginEdit(() => events.push("begin"));
    view.addOnEndEdit(e => events.push(e.isCanceled ? "cancel" : "end"));
    view.addOnStatusChanged(() => events.push("status"));
    a._aspect.beginEdit();
    view.cancelEdit();
    a._aspect.beginEdit();
    view.endEdit();
    rows.status(a);
    expect(events).toEqual(["begin", "cancel", "begin", "end", "status"]);
    const old = a._key;
    rows.remap(a, "server");
    expect(view.getItemByKey(old)).toBeFalsy();
    expect(view.getItemByKey("server")).toBe(a);
    view.addOnItemDeleting(e => e.isCancel = true);
    expect(a._aspect.deleteItem()).toBeFalse();
    b.rank = 4;
    rows.status(b);
    expect(ranks(view)).toEqual([3, 4]);
    rows.removeItem(a);
    expect(ranks(view)).toEqual([4]);
    rows.clear();
    tick();
    expect(view.count).toBe(0);
  }));

  it("recovers from a failed add and shares the new record once", fakeAsync(() => {
    const rows = new Rows(3);
    const view = new DataView({ dataSource: rows });
    view.refreshSync();
    view.addOnItemAdding(e => e.isCancel = true, "veto");
    expect(() => view.addNew()).toThrow();
    view.objEvents.offNS("veto");
    const added = view.addNew();
    expect(view.currentItem).toBe(added);
    expect(added._aspect.isEditing).toBeTrue();
    view.endEdit();
    rows.repeatAdd(added);
    expect(view.items).toEqual(rows.items);
    tick();
  }));

  it("runs a listener refresh in the next batch and settles disposal", fakeAsync(() => {
    const rows = new Rows(3);
    const view = new DataView({ dataSource: rows, refreshTimeout: 10 });
    let count = 0;
    view.addOnViewRefreshed(() => {
      if (++count === 1) {
        view.refresh().catch(fail);
      }
    });
    view.refreshSync();
    expect(count).toBe(1);
    tick(10);
    expect(count).toBe(2);
    const done = jasmine.createSpy();
    view.refresh().then(done, fail);
    view.sortLocal(["rank"], "ASC").catch(fail);
    view.dispose();
    view.dispose();
    rows.addNew();
    tick(20);
    expect(done).toHaveBeenCalledTimes(1);
    expect(count).toBe(2);
    expect(view.count).toBe(0);
    expect(rows.items[0]._aspect.isDetached).toBeFalse();
  }));

  it("sorts borrowed arrays without changing source selection or another view", () => {
    const rows = new Rows(3, 1, 2);
    const sibling = new DataView({ dataSource: rows, fn_filter: row => row.rank !== 1 });
    const shared = rows.items.slice();
    const first = rows.currentItem;
    sibling.refreshSync();
    for (const fn_itemsProvider of [undefined, () => shared]) {
      const view = new DataView<Row>({ dataSource: rows, fn_itemsProvider, fn_sort: ascending });
      view.refreshSync();
      expect(ranks(view)).toEqual([1, 2, 3]);
    }
    expect(rows.items.map(r => r.rank)).toEqual([3, 1, 2]);
    expect(rows.currentItem === first).toBeTrue();
    expect(shared.map(r => r.rank)).toEqual([3, 1, 2]);
    expect(ranks(sibling)).toEqual([3, 2]);
  });

  it("keeps source validation when one filter excludes a row", () => {
    const rows = new Rows(3, 1, 2);
    const first = new DataView({ dataSource: rows, fn_filter: row => row.rank > 1 });
    const second = new DataView({ dataSource: rows, fn_filter: row => row.rank !== 2 });
    first.refreshSync();
    second.refreshSync();
    const item = rows.items[0];
    rows.errors.addError(item, "rank", ["invalid"]);
    item.rank = 0;
    rows.status(item);
    expect(ranks(first)).toEqual([2]);
    expect(second.errors.getErrors(item)?.["rank"]).toEqual(["invalid"]);
    expect(rows.errors.getErrors(item)?.["rank"]).toEqual(["invalid"]);
  });

  for (const action of ["refresh", "sort", "clear", "dispose", "page"]) {
    it("protects the source edit on " + action, fakeAsync(() => {
      const rows = new Rows(3, 1, 2);
      const view = new DataView({ dataSource: rows });
      view.pageSize = 2;
      view.isPagingEnabled = true;
      tick();
      const item = rows.items[1];
      item._aspect.beginEdit();
      switch (action) {
        case "refresh": view.refreshSync(); break;
        case "sort": view.sortLocal(["rank"], "ASC").catch(fail); break;
        case "clear": view.clear(); break;
        case "dispose": view.dispose(); break;
        case "page": view.pageIndex = 1; break;
      }
      tick();
      expect(item._aspect.isEditing).toBeTrue();
      expect(view.isEditing).toBe(view.items.includes(item));
      rows.cancelEdit();
      expect(view.isEditing).toBeFalse();
    }));
  }

  it("reorders after adding and editing a sort key and preserves visible selection", fakeAsync(() => {
    const rows = new Rows(3, 1, 2);
    const view = new DataView({ dataSource: rows, fn_sort: ascending });
    view.refreshSync();
    view.moveLast();
    const selected = view.currentItem;
    const added = rows.addNew();
    added.rank = 0;
    rows.endEdit();
    tick();
    expect(ranks(view)).toEqual([0, 1, 2, 3]);
    expect(view.currentItem === selected).toBeTrue();
    added._aspect.beginEdit();
    added.rank = 5;
    rows.endEdit();
    tick();
    expect(ranks(view)).toEqual([1, 2, 3, 5]);
    expect(view.currentItem === selected).toBeTrue();
  }));

  it("maintains page boundaries, counts and key lookup through insert and remove", fakeAsync(() => {
    const rows = new Rows(3, 1, 2, 4);
    const view = new DataView({ dataSource: rows, fn_sort: ascending });
    view.pageSize = 2;
    view.isPagingEnabled = true;
    tick();
    view.pageIndex = 1;
    tick();
    const added = rows.addNew();
    added.rank = 0;
    rows.endEdit();
    tick();
    expect(ranks(view)).toEqual([2, 3]);
    expect(view.totalCount).toBe(5);
    expect(view.pageIndex).toBe(1);
    expect(!!view.getItemByKey(added._key)).toBeFalse();
    view.pageIndex = 2;
    tick();
    expect(ranks(view)).toEqual([4]);
    rows.removeItem(view.items[0]);
    tick();
    expect(view.pageIndex).toBe(1);
    expect(view.totalCount).toBe(4);
    expect(ranks(view)).toEqual([2, 3]);
  }));

  it("respects provider exclusions and releases callbacks on disposal", fakeAsync(() => {
    const rows = new Rows(3, 1, 2);
    const allowed = rows.items.slice(1);
    const view = new DataView({ dataSource: rows, fn_itemsProvider: () => allowed });
    view.refreshSync();
    const added = rows.addNew();
    rows.endEdit();
    rows.repeatAdd(added);
    tick();
    expect(ranks(view)).toEqual([1, 2]);
    view.dispose();
    expect(view.fn_itemsProvider).toBeNull();
  }));

  it("pins a view-created row while editing and reapplies projection on completion", fakeAsync(() => {
    const rows = new Rows(3, 1);
    const view = new DataView({ dataSource: rows, fn_filter: r => r.rank > 0, fn_sort: ascending });
    view.refreshSync();
    const item = view.addNew();
    rows.status(item);
    view.refreshSync();
    expect(view.currentItem === item).toBeTrue();
    expect(item._aspect.isEditing).toBeTrue();
    item.rank = 2;
    view.endEdit();
    tick();
    expect(ranks(view)).toEqual([1, 2, 3]);
    expect(view.totalCount).toBe(3);
  }));

  it("keeps an edited row until cancellation restores the filter", () => {
    const rows = new Rows(3, 1);
    const view = new DataView({ dataSource: rows, fn_filter: row => row.rank > 1 });
    view.refreshSync();
    const item = rows.items[0];
    item._aspect.beginEdit();
    item.rank = 0;
    rows.status(item);
    item.rank = 3;
    rows.cancelEdit();
    expect(view.count).toBe(1);
    expect(view.isEditing).toBeFalse();
    expect(view.currentItem === item).toBeTrue();
  });

  it("keeps a view-created row in source order after cancellation and retry", fakeAsync(() => {
    const rows = new Rows(3, 1);
    const view = new DataView({ dataSource: rows, fn_filter: row => row.rank > 0 });
    view.refreshSync();
    const item = view.addNew();
    view.cancelEdit();
    tick();
    expect(view.items.includes(item)).toBeFalse();
    expect(view.totalCount).toBe(2);
    const next = view.addNew();
    next.rank = 2;
    view.endEdit();
    expect(ranks(view)).toEqual([3, 1, 2]);
    expect(view.totalCount).toBe(3);
  }));

  it("tracks page size changes and removes off-page rows from totals", fakeAsync(() => {
    const rows = new Rows(4, 3, 2, 1);
    const view = new DataView({ dataSource: rows });
    view.pageSize = 2;
    view.isPagingEnabled = true;
    tick();
    rows.removeItem(rows.items[3]);
    tick();
    expect(ranks(view)).toEqual([4, 3]);
    expect(view.totalCount).toBe(3);
    view.pageSize = 1;
    tick();
    expect(ranks(view)).toEqual([4]);
  }));

  it("matches the current source projection after each incremental change", fakeAsync(() => {
    const rows = new Rows(4, 3, 1, 2);
    const filter = (row: Row) => row.rank >= 1;
    const view = new DataView({ dataSource: rows, fn_filter: filter, fn_sort: ascending });
    view.pageSize = 2;
    view.isPagingEnabled = true;
    tick();
    view.pageIndex = 1;
    tick();
    const check = () => {
      const expected = rows.items.filter(filter).sort(ascending);
      const start = view.pageIndex * view.pageSize;
      const visible = expected.slice(start, start + view.pageSize);
      expect(view.totalCount).toBe(expected.length);
      expect(view.items).toEqual(visible);
      for (const row of rows.items) {
        expect(!!view.getItemByKey(row._key)).toBe(visible.includes(row));
      }
    };
    check();
    const row = rows.addNew();
    row.rank = 3;
    rows.endEdit();
    check();
    rows.repeatAdd(row);
    check();
    rows.remap(row, "saved");
    check();
    row._aspect.beginEdit();
    row.rank = 0;
    rows.endEdit();
    check();
    rows.removeItem(rows.items[1]);
    check();
    rows.clear();
    tick();
    check();
  }));

  it("settles a queued refresh after the source is disposed", fakeAsync(() => {
    const rows = new Rows(3);
    const view = new DataView({ dataSource: rows, refreshTimeout: 10 });
    view.refreshSync();
    const done = jasmine.createSpy();
    view.refresh().then(done, fail);
    rows.dispose();
    tick(10);
    expect(done).toHaveBeenCalledTimes(1);
    expect(view.count).toBe(0);
    view.dispose();
  }));

  it("keeps explicit selection and cancellation connected to the source", fakeAsync(() => {
    const rows = new Rows(3, 1);
    const view = new DataView({ dataSource: rows });
    view.refreshSync();
    rows.items[0]._aspect.beginEdit();
    view.moveLast();
    expect(rows.isEditing).toBeFalse();
    const item = view.addNew();
    view.refreshSync();
    expect(item._aspect.isEditing).toBeTrue();
    view.cancelEdit();
    expect(item._aspect.isEditing).toBeFalse();
    tick();
  }));

  it("updates membership on a remap that changes a key filter", fakeAsync(() => {
    const rows = new Rows(3, 1);
    const item = rows.items[0];
    const view = new DataView({ dataSource: rows, fn_filter: row => row._key === "server" });
    view.refreshSync();
    rows.remap(item, "server");
    expect(view.getItemByKey("server")).toBe(item);
    rows.remap(item, "next");
    expect(view.count).toBe(0);
    tick();
  }));

  it("mirrors an active edit through a synchronous refresh and accepted change", () => {
    const rows = new Rows(2, 1);
    const view = new DataView({ dataSource: rows, fn_sort: ascending });
    const row = rows.items[0];
    row._aspect.beginEdit();
    view.refreshSync();
    expect(row._aspect.isEditing).toBeTrue();
    expect(view.isEditing).toBeTrue();
    row.rank = 0;
    view.endEdit();
    expect(row._aspect.isEditing).toBeFalse();
    expect(ranks(view)).toEqual([0, 1]);
  });
});

interface Parent extends IEntityItem {
  id: string;
  children: Child[];
}

interface Child extends IEntityItem {
  id: string;
  parentId: string | null;
  parent: Parent | null;
}

class TestContext extends DbContext {
  protected override _onDataOperError(): boolean { return true; }
}

describe("JRIApp ChildDataView", () => {
  function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const field = (fieldName: string, fieldType: IFieldInfo["fieldType"] = "None"): IFieldInfo => ({
      fieldName, fieldType, dataType: "String", isPrimaryKey: 0, isNullable: true,
      isReadOnly: false, isAutoGenerated: false, isNeedOriginal: false, maxLength: 0,
      dateConversion: "None", allowClientDefault: false, dependentOn: null, nested: null
    });
    const context = new TestContext();
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }, {
      serverTimezone: 0, methods: [],
      dbSets: [
        { enablePaging: false, pageSize: 10, dbSetName: "Items", fieldInfos: [
          { ...field("id"), isPrimaryKey: 1 }, field("parentId"),
          field("parent", "Navigation")
        ] },
        { enablePaging: false, pageSize: 10, dbSetName: "Parents", fieldInfos: [
          { ...field("id"), isPrimaryKey: 1 }, field("children", "Navigation")
        ] }
      ],
      associations: [{
        name: "family", childDbSetName: "Items", parentDbSetName: "Parents",
        childToParentName: "parent", parentToChildrenName: "children", onDeleteAction: "NoAction",
        fieldRels: [{ childField: "parentId", parentField: "id" }]
      }]
    });
    tick();

    const parents = context.getDbSet("Parents");
    const items = context.getDbSet("Items");
    const assoc = context.getAssociation("family");
    const [one, two] = parents.fillItems([{ id: "10" }, { id: "2" }]).items as Parent[];
    const children = items.fillItems(["a", "b", "c"].map(id => ({ id, parentId: "10" }))).items as Child[];
    tick(100);

    return { context, parents, items, assoc, one, two, children };
  }

  it("resets empty pages and respects the configured delay", fakeAsync(() => {
    const { context, assoc, one, two } = setup();
    const view = new ChildDataView<Child>({ association: assoc, parentItem: one, refreshTimeout: 25 });
    view.pageSize = 1;
    view.isPagingEnabled = true;
    tick(24);
    expect(view.count).toBe(0);
    tick(1);
    expect(view.totalCount).toBe(3);
    view.pageIndex = 5;
    tick(25);
    expect(view.count).toBe(0);
    view.parentItem = two;
    expect(view.pageIndex).toBe(0);
    expect(view.totalCount).toBe(0);
    view.dispose();
    context.dispose();
    tick();
  }));

  it("releases the view when the association is disposed during startup", fakeAsync(() => {
    const { context, assoc, one } = setup();
    const view = new ChildDataView<Child>({ association: assoc, parentItem: one });
    assoc.dispose();
    tick(350);
    expect(view.getIsDisposed()).toBeTrue();
    expect(view.parentItem).toBeNull();
    expect(view.count).toBe(0);
    context.dispose();
    tick();
  }));

  it("keeps a pending edit on the source when switching parents", fakeAsync(() => {
    const { context, items, assoc, one, two } = setup();
    const view = new ChildDataView<Child>({ association: assoc, parentItem: one, explicitRefresh: true });
    view.refreshSync();
    const draft = view.addNew();
    expect(draft.parentId).toBe(one.id);
    view.parentItem = two;
    tick(350);
    expect(view.count).toBe(0);
    expect(view.isEditing).toBeFalse();
    expect(items.isEditing).toBeTrue();
    expect(draft._aspect.isEditing).toBeTrue();
    view.parentItem = null;
    tick(350);
    expect(view.count).toBe(0);
    items.cancelEdit();
    view.dispose();
    context.dispose();
    tick();
  }));

  it("requires a live parent from the associated set", fakeAsync(() => {
    const { context, parents, items, assoc, one, children } = setup();
    const view = new ChildDataView<Child>({ association: assoc });
    expect(() => view.addNew()).toThrow();
    expect(items.count).toBe(3);
    expect(() => view.parentItem = children[0]).toThrow();
    view.parentItem = one;
    tick(350);
    parents.removeItem(one);
    expect(view.parentItem).toBeNull();
    expect(view.count).toBe(0);
    expect(() => view.parentItem = one).toThrow();
    view.dispose();
    context.dispose();
    tick();
  }));

  it("coalesces startup with rapid changes and releases the parent on disposal", fakeAsync(() => {
    const { context, assoc, one, two } = setup();
    const view = new ChildDataView<Child>({ association: assoc, parentItem: one });
    const refreshed = jasmine.createSpy();
    view.addOnViewRefreshed(refreshed);
    view.parentItem = two;
    view.parentItem = one;
    tick(349);
    expect(refreshed).not.toHaveBeenCalled();
    tick(1);
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(view.count).toBe(3);
    view.dispose();
    expect(view.parentItem).toBeNull();
    expect(view.association).toBeNull();
    context.dispose();
    tick();
  }));

  it("keeps association constraints after replacing providers and filters", fakeAsync(() => {
    const { context, assoc, one, two, children } = setup();
    const view = new ChildDataView<Child>({ association: assoc, parentItem: two, explicitRefresh: true });
    view.fn_itemsProvider = () => children;
    view.fn_filter = () => true;
    tick(350);
    expect(view.count).toBe(0);
    view.parentItem = one;
    view.fn_filter = row => row.id === "a";
    tick(350);
    expect(view.items).toEqual([children[0]]);
    view.dispose();
    context.dispose();
    tick();
  }));

  it("tracks reparenting, filtering and debounced parent switches without sorting the live group", fakeAsync(() => {
    const { context, assoc, one, two, children } = setup();
    const group = one.children;
    const view = new ChildDataView<Child>({
      association: assoc, parentItem: one, explicitRefresh: true,
      fn_sort: (a, b) => b.id.localeCompare(a.id), fn_filter: item => item.id !== "b"
    });
    tick(350);
    expect(view.count).toBe(0);
    view.refreshSync();
    expect(view.items.map(item => item.id)).toEqual(["c", "a"]);
    expect(group.map(item => item.id)).toEqual(["a", "b", "c"]);
    const child = children[0];
    child._aspect.beginEdit();
    child.parent = two;
    child._aspect.endEdit();
    tick();
    expect(view.items.map(item => item.id)).toEqual(["c"]);
    expect(one.children).toBe(group);
    view.parentItem = two;
    tick(349);
    expect(view.count).toBe(0);
    tick(1);
    expect(view.items).toEqual([child]);
    view.parentItem = null;
    tick(350);
    expect(view.count).toBe(0);
    view.parentItem = one;
    view.dispose();
    tick(350);
    expect(view.count).toBe(0);
    context.dispose();
    tick();
  }));
});
