import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { BindDirective } from "../../../directives/bind.directive";
import { IConverter, IValidationInfo } from "../../int";
import { BaseObject } from "../../object";
import { Binding, getBindingOptions } from "./binding";
import { BINDING_MODE, TBindingOptions } from "./int";

class Box extends BaseObject {
  child: Box | null = null;
  other = 0;
  validationErrors: IValidationInfo[] = [];

  constructor(public value: number) {
    super();
  }

  change(value: number): void {
    this.value = value;
    this.objEvents.raiseProp("value");
  }

  replace(child: Box | null): void {
    this.child = child;
    this.objEvents.raiseProp("child");
  }
}

class Model extends Box {
  getIErrorNotification() { return this; }
  getIsHasErrors() { return !!this.validationErrors.length; }
  getFieldErrors() { return this.validationErrors; }
  getAllErrors() { return this.validationErrors; }
  addOnErrorsChanged(fn: () => void, id: string) { this.objEvents.on("errors", fn, id); }
  offOnErrorsChanged(id: string) { this.objEvents.off("errors", id); }
}

const scale: IConverter = {
  convertToTarget: (value: number, factor: number) => value * factor,
  convertToSource: (value: number, factor: number) => value / factor
};

@Component({
  imports: [ReactiveFormsModule, BindDirective],
  template: `<input [formControl]="control" [bind]="model" bindPath="value"
    bindMode="TwoWay" [converter]="converter" [converterParam]="factor">`
})
class Host {
  readonly control = new FormControl(0);
  readonly model = new Box(3);
  readonly converter = scale;
  factor = 2;
}

describe("Binding", () => {
  let source: Box;
  let target: Box;

  beforeEach(() => {
    source = new Box(3);
    target = new Box(8);
  });

  function bind(options: Partial<TBindingOptions> = {}) {
    return new Binding({ source, target, sourcePath: "value", targetPath: "value",
      mode: BINDING_MODE.OneWay, ...options });
  }

  it("disconnects without writing to either endpoint", () => {
    const binding = bind({ mode: BINDING_MODE.BackWay });
    expect(source.value).toBe(8);
    binding.isDisabled = true;
    expect(source.value).toBe(8);
    target.change(12);
    expect(source.value).toBe(8);
    binding.isDisabled = false;
    expect(source.value).toBe(12);
    binding.dispose();
    expect(source.value).toBe(12);
  });

  it("updates conversions immediately in the configured direction", () => {
    const binding = bind({ converterParam: 2 });
    binding.converter = scale;
    expect(target.value).toBe(6);
    binding.param = 4;
    expect(target.value).toBe(12);
    binding.dispose();
    const back = bind({ mode: BINDING_MODE.BackWay, converter: scale, converterParam: 2 });
    back.param = 3;
    expect(source.value).toBe(4);
  });

  it("refreshes validation on both ends and ignores notifications from old sources", () => {
    const invalid = new Model(1);
    invalid.validationErrors = [{ fieldName: "value", errors: ["invalid"] }];
    const binding = bind({ source: invalid });
    expect(target.validationErrors).toEqual(invalid.validationErrors);
    binding.source = source;
    invalid.objEvents.raise("errors", {});
    expect(target.validationErrors).toEqual([]);
    binding.source = invalid;
    const next = new Box(0);
    binding.target = next;
    expect(next.validationErrors).toEqual(invalid.validationErrors);
  });

  it("keeps the target listener when a shared source is replaced", () => {
    const binding = bind({ target: source, targetPath: "other", mode: BINDING_MODE.TwoWay });
    binding.source = target;
    source.other = 22;
    source.objEvents.raiseProp("other");
    expect(target.value).toBe(22);
  });

  it("reads nested paths once in OneTime mode", () => {
    source.child = new Box(5);
    bind({ sourcePath: "child.value", mode: BINDING_MODE.OneTime });
    source.replace(new Box(9));
    expect(target.value).toBe(5);
  });

  it("reconnects nested paths and stops observing old children", () => {
    const old = new Box(4);
    source.child = old;
    target.child = new Box(1);
    bind({ sourcePath: "child.value", targetPath: "child.value" });
    source.replace(new Box(6));
    target.replace(new Box(2));
    old.change(20);
    expect(target.child.value).toBe(6);
    source.replace(null);
    expect(target.child.value).toBeNull();
    source.replace(new Box(7));
    expect(target.child.value).toBe(7);
  });

  it("preserves falsy parameters and literal sources", () => {
    for (const value of [false, 0, ""]) {
      const options = getBindingOptions({ targetPath: "value", converterParam: value,
        source: value }, target, source);
      expect(options.converterParam).toBe(value);
      expect(options.source).toBe(value);
      expect(options.isSourceFixed).toBeTrue();
    }
  });

  it("protects paths and refuses subscriptions after disposal", () => {
    const binding = bind();
    binding.sourcePath.pop();
    binding.targetPath.pop();
    source.change(9);
    expect(target.value).toBe(9);
    binding.dispose();
    binding.source = source;
    binding.target = target;
    expect(binding.source).toBeNull();
    expect(binding.target).toBeNull();
  });

  it("uses the latest endpoints and parameters after resuming", () => {
    const binding = bind({ converter: scale, converterParam: 2 });
    binding.isDisabled = true;
    const next = new Box(4);
    binding.source = next;
    binding.param = 5;
    source.change(10);
    expect(target.value).toBe(6);
    binding.isDisabled = false;
    expect(target.value).toBe(20);
    source.change(7);
    expect(target.value).toBe(20);
    next.change(2);
    expect(target.value).toBe(10);
  });

  it("stops synchronous two-way conversion feedback", () => {
    const binding = bind({ mode: BINDING_MODE.TwoWay });
    const reverse = jasmine.createSpy().and.returnValue(99);
    binding.converter = {
      convertToTarget(value: number) {
        target.change(value);
        return value;
      },
      convertToSource: reverse
    };
    source.change(12);
    expect(reverse).not.toHaveBeenCalled();
    expect(target.value).toBe(12);
    target.change(13);
    expect(reverse).toHaveBeenCalledTimes(1);
    expect(source.value).toBe(99);
  });

  it("reports converter failures and allows later updates", () => {
    const binding = bind();
    const handle = spyOn(binding, "handleError").and.returnValue(true);
    const failure = new Error("conversion failed");
    binding.converter = { ...scale, convertToTarget: () => { throw failure; } };
    expect(handle).toHaveBeenCalledWith(failure, binding);
    binding.converter = null;
    source.change(12);
    expect(target.value).toBe(12);
  });

  it("avoids clearing the model when a nested BackWay target disappears", () => {
    target.child = new Box(8);
    bind({ targetPath: "child.value", mode: BINDING_MODE.BackWay });
    target.replace(null);
    expect(source.value).toBe(8);
    target.replace(new Box(7));
    expect(source.value).toBe(7);
  });

  it("ignores undefined conversion results and preserves explicit nulls", () => {
    const binding = bind();
    binding.converter = { ...scale, convertToTarget: () => undefined };
    expect(target.value).toBe(3);
    binding.converter = { ...scale, convertToTarget: () => null };
    expect(target.value).toBeNull();
  });

  it("updates Angular form controls without clearing them on destruction", () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    expect(host.control.value).toBe(6);
    host.factor = 4;
    fixture.detectChanges();
    expect(host.control.value).toBe(12);
    host.control.setValue(20);
    expect(host.model.value).toBe(5);
    fixture.destroy();
    expect(host.control.value).toBe(20);
  });
});
