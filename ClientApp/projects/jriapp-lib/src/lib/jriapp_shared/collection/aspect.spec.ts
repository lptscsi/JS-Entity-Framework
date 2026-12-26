import { BaseList, ListItem, ListItemAspect } from "./list";

class Rows extends BaseList<ListItem> {
  constructor() {
    super([{ name: "label", dtype: "String" }]);
    this.fillItems([{ label: "first" }, { label: "second" }]);
  }

  override itemFactory(aspect: ListItemAspect): ListItem {
    return new ListItem(aspect);
  }
}

describe("ItemAspect", () => {
  let rows: Rows;
  let parent: ListItemAspect;
  let child: ListItemAspect;

  beforeEach(() => {
    rows = new Rows();
    parent = rows.items[0]._aspect;
    child = new Rows().items[0]._aspect;
  });

  function rejectParent(): void {
    rows.addOnValidateItem(args => {
      args.result.push({ fieldName: "label", errors: ["invalid"] });
    });
  }

  it("keeps the active row when its edit is refused without validation errors", () => {
    parent.setCustomVal("child", child);
    parent.beginEdit();
    spyOn(child, "endEdit").and.returnValue(false);
    expect(rows.items[1]._aspect.beginEdit()).toBeFalse();
    expect(parent.isEditing).toBeTrue();
    expect(rows.currentItem).toBe(rows.items[0]);
  });

  it("allows retry after correcting parent validation", () => {
    parent.setCustomVal("child", child);
    rows.addOnValidateItem(args => {
      if (parent._getProp("label") === "first") {
        args.result.push({ fieldName: "label", errors: ["invalid"] });
      }
    });
    parent.beginEdit();
    expect(parent.endEdit()).toBeFalse();
    expect(child.isEditing).toBeTrue();
    parent._setProp("label", "fixed");
    expect(parent.endEdit()).toBeTrue();
    expect(child.isEditing).toBeFalse();
  });

  it("rolls back a child after parent validation fails", () => {
    rejectParent();
    parent.setCustomVal("child", child);
    parent.beginEdit();
    child._setProp("label", "changed");
    expect(parent.endEdit()).toBeFalse();
    expect(parent.cancelEdit()).toBeTrue();
    expect(child._getProp("label")).toBe("first");
  });

  it("updates ownership without subscribing or starting the edit twice", () => {
    const changed = jasmine.createSpy();
    parent.addOnErrorsChanged(changed);
    parent.beginEdit();
    const begin = spyOn(child, "beginEdit").and.callThrough();
    parent.setCustomVal("child", child);
    parent.setCustomVal("child", child, false);
    child.raiseErrorsChanged();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(begin).toHaveBeenCalledTimes(1);
    parent.setCustomVal("child", null);
    expect(child.getIsDisposed()).toBeFalse();
  });

  it("preserves other subscriptions to the same borrowed value", () => {
    const other = rows.items[1]._aspect;
    const changed = jasmine.createSpy();
    other.addOnErrorsChanged(changed);
    parent.setCustomVal("child", child, false);
    other.setCustomVal("child", child, false);
    parent.setCustomVal("child", null);
    child.raiseErrorsChanged();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("reports child validation errors in the parent's formatted errors", () => {
    parent.setCustomVal("child", child);
    child.coll.errors.addError(child.item, "label", ["invalid"]);
    expect(parent.getErrorString()).toBe("label: invalid");
  });

  it("keeps a failed child edit cancellable after an exception", () => {
    parent.setCustomVal("child", child);
    parent.beginEdit();
    child._setProp("label", "changed");
    spyOn(child, "endEdit").and.throwError("failed");
    expect(() => parent.endEdit()).toThrowError("failed");
    expect(parent.cancelEdit()).toBeTrue();
    expect(child._getProp("label")).toBe("first");
  });

  it("finishes disposing other values when one cleanup fails", () => {
    const other = new Rows().items[0]._aspect;
    parent.setCustomVal("child", child);
    parent.setCustomVal("other", other);
    spyOn(child, "dispose").and.throwError("failed");
    expect(() => parent.dispose()).toThrowError("failed");
    expect(other.getIsDisposed()).toBeTrue();
    expect(parent.getIsDisposed()).toBeTrue();
  });

  it("disposes an owned value once and rejects edits after detachment", () => {
    const dispose = spyOn(child, "dispose").and.callThrough();
    parent.setCustomVal("child", child);
    parent.dispose();
    parent.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(() => parent.beginEdit()).toThrow();
  });
});
