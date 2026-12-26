import { DataView } from "../../jriapp_db/dataview";
import { IValidationInfo } from "../int";
import { BaseObject } from "../object";
import { Binding } from "../utils/binding/binding";
import { BINDING_MODE } from "../utils/binding/int";
import { BaseList, ListItem, ListItemAspect } from "./list";

class Rows extends BaseList<ListItem> {
  constructor() {
    super([{ name: "label", dtype: "String" }]);
    this.fillItems([{}, {}]);
  }

  override itemFactory(aspect: ListItemAspect): ListItem {
    return new ListItem(aspect);
  }

  remap(item: ListItem, key: string): void {
    this._remapItem(item._key, key, item);
  }
}

describe("Collection validation errors", () => {
  let rows: Rows;
  let item: ListItem;

  beforeEach(() => {
    rows = new Rows();
    item = rows.items[0];
  });

  it("isolates foreign records with matching keys", () => {
    const foreign = new Rows().items[0];
    const errors = rows.errors;
    errors.addError(item, "label", ["own"]);
    expect(errors.getErrors(foreign)).toBeUndefined();
    errors.addError(foreign, "label", ["foreign"]);
    errors.removeAllErrors(foreign);
    expect(item._aspect.getErrorString()).toBe("label: own");
    expect(errors.getItemsWithErrors()).toEqual([item]);
  });

  it("releases removed items and ignores late writes after key reuse", () => {
    const key = item._key;
    rows.errors.addError(item, "label", ["old"]);
    rows.removeItem(item);
    const replacement = rows.items[0];
    rows.remap(replacement, key);
    rows.errors.addError(item, "label", ["late"]);
    expect(rows.errors.getItemsWithErrors()).toEqual([]);
    expect(replacement._aspect.getIsHasErrors()).toBeFalse();
  });

  it("protects messages from input and output mutation", () => {
    const input = ["bad"];
    rows.errors.addError(item, "label", input);
    input.length = 0;
    const snapshot = rows.errors.getErrors(item)!;
    snapshot["label"].push("extra");
    delete snapshot["label"];
    item._aspect.getFieldErrors("label")[0]?.errors.pop();
    expect(item._aspect.getErrorString()).toBe("label: bad");
  });

  it("merges repeated field and record messages and notifies once", () => {
    const changed = jasmine.createSpy();
    item._aspect.addOnErrorsChanged(changed);
    rows.errors.addErrors(item, [
      { fieldName: "label", errors: ["a"] }, { fieldName: null, errors: ["b"] },
      { fieldName: "label", errors: ["c"] }, { fieldName: "*", errors: ["d"] }
    ]);
    expect(item._aspect.getFieldErrors("label")[0].errors).toEqual(["a", "c"]);
    expect(item._aspect.getFieldErrors("*")[0].errors).toEqual(["b", "d"]);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("skips unchanged batches and preserves explicit suppression", () => {
    const changed = jasmine.createSpy();
    rows.addOnErrorsChanged(changed);
    rows.errors.addErrors(item, []);
    rows.errors.addError(item, "label", ["a"], true);
    rows.errors.addError(item, "label", ["a"]);
    rows.errors.addErrors(item, [{ fieldName: "label", errors: ["a"] }]);
    expect(changed).not.toHaveBeenCalled();
    rows.errors.addErrors(item, [{ fieldName: "label", errors: [] }]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(rows.errors.getErrors(item)).toBeUndefined();
  });

  it("clears the validation messages displayed by an active binding", () => {
    const target = Object.assign(new BaseObject(), { value: "", validationErrors: [] as IValidationInfo[] });
    const binding = new Binding({ source: item, target, sourcePath: "label",
      targetPath: "value", mode: BINDING_MODE.OneWay });
    rows.errors.addError(item, "label", ["invalid"]);
    expect(target.validationErrors.length).toBe(1);
    rows.errors.clear();
    expect(target.validationErrors).toEqual([]);
    binding.dispose();
  });

  it("still notifies the item after a collection listener throws", () => {
    const failure = new Error("listener");
    const changed = jasmine.createSpy();
    rows.addOnErrorsChanged(() => { throw failure; });
    item._aspect.addOnErrorsChanged(changed);
    expect(() => rows.errors.addError(item, null, ["bad"])).toThrow(failure);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("notifies all affected records on clear despite listener failures", () => {
    const other = rows.items[1];
    const changed = jasmine.createSpy();
    rows.errors.addError(item, null, ["bad"]);
    rows.errors.addError(other, null, ["bad"]);
    item._aspect.addOnErrorsChanged(() => { throw new Error("listener"); });
    other._aspect.addOnErrorsChanged(changed);
    expect(() => rows.errors.clear()).toThrowError("listener");
    expect(changed).toHaveBeenCalledTimes(1);
    expect(rows.getItemsWithErrors()).toEqual([]);
  });

  it("excludes filtered records without clearing their source errors", () => {
    const view = new DataView({ dataSource: rows, fn_filter: row => row !== item });
    view.refreshSync();
    rows.errors.addError(item, null, ["hidden"]);
    expect(view.getItemsWithErrors()).toEqual([]);
    expect(rows.getItemsWithErrors()).toEqual([item]);
    view.dispose();
  });

  it("shares errors with a view across key changes", () => {
    const view = new DataView({ dataSource: rows });
    view.refreshSync();
    view.errors.addError(item, "label", ["invalid"]);
    rows.remap(item, "server");
    expect(view.getItemsWithErrors()).toEqual([item]);
    expect(rows.getItemsWithErrors()).toEqual([item]);
    view.dispose();
    expect(item._aspect.getIsHasErrors()).toBeTrue();
  });
});
