import { Component } from "@angular/core";
import { TestBed, fakeAsync, flush } from "@angular/core/testing";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { BaseObject } from "jriapp-lib";
import { BindDirective } from "./bind.directive";
import { DataSourceDirective } from "./datasource.directive";
import { IConverter } from "../logic/converter";

class Box extends BaseObject {
  constructor(public value: number) {
    super();
  }

  change(value: number): void {
    this.value = value;
    this.objEvents.raiseProp("value");
  }
}

const scale: IConverter = {
  convertToTarget: (value: number, factor: number) => value * factor,
  convertToSource: (value: number, factor: number) => value / factor
};

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, BindDirective, DataSourceDirective],
  template: `<div [datasource]="model">
    <input [formControl]="control" bind bindPath="value" bindMode="TwoWay"
      [converter]="converter" [converterParam]="factor">
  </div>`
})
class Host {
  readonly control = new FormControl(0);
  readonly model = new Box(3);
  readonly converter = scale;
  factor = 2;
}

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, BindDirective, DataSourceDirective],
  template: `
    <div [datasource]="folder">
      <input [formControl]="name" bind bindPath="Name" bindMode="TwoWay" />
      <input [formControl]="otherName" [bind]="other" bindPath="Name" bindMode="TwoWay" />
    </div>
  `
})
class BindingHost {
  folder = { Name: "Folder" };
  other = { Name: "Other" };
  readonly name = new FormControl("");
  readonly otherName = new FormControl("");
}

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, BindDirective, DataSourceDirective],
  template: `
    <div [datasource]="folder">
      <input [formControl]="name" bind="Name" bindMode="TwoWay" />
    </div>
  `
})
class LegacyBindingHost {
  readonly folder = { Name: "Folder" };
  readonly name = new FormControl("");
}

describe("BindDirective", () => {
  it("updates Angular form controls without clearing them on destruction", fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    flush();
    const host = fixture.componentInstance;
    expect(host.control.value).toBe(6);
    host.factor = 4;
    fixture.detectChanges();
    expect(host.control.value).toBe(12);
    host.control.setValue(20);
    expect(host.model.value).toBe(5);
    fixture.destroy();
    expect(host.control.value).toBe(20);
  }));

  it("inherits the enclosing datasource for bare bind and respects explicit sources", () => {
    TestBed.configureTestingModule({ imports: [BindingHost] });
    const fixture = TestBed.createComponent(BindingHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    expect(host.name.value).toBe("Folder");
    expect(host.otherName.value).toBe("Other");

    host.name.setValue("Updated folder");
    host.otherName.setValue("Updated other");
    expect(host.folder.Name).toBe("Updated folder");
    expect(host.other.Name).toBe("Updated other");
  });

  it("supports legacy bind='Path' syntax with the enclosing datasource", () => {
    TestBed.configureTestingModule({ imports: [LegacyBindingHost] });
    const fixture = TestBed.createComponent(LegacyBindingHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    expect(host.name.value).toBe("Folder");

    host.name.setValue("Updated legacy folder");
    expect(host.folder.Name).toBe("Updated legacy folder");
  });

  it("reacts to datasource and explicit source input changes", () => {
    TestBed.configureTestingModule({ imports: [BindingHost] });
    const fixture = TestBed.createComponent(BindingHost);
    fixture.detectChanges();
    TestBed.flushEffects();
    const host = fixture.componentInstance;
    expect(host.name.value).toBe("Folder");
    expect(host.otherName.value).toBe("Other");

    host.folder = { Name: "Folder 2" };
    host.other = { Name: "Other 2" };
    fixture.detectChanges();
    TestBed.flushEffects();

    expect(host.name.value).toBe("Folder 2");
    expect(host.otherName.value).toBe("Other 2");

    host.name.setValue("Folder 3");
    host.otherName.setValue("Other 3");
    expect(host.folder.Name).toBe("Folder 3");
    expect(host.other.Name).toBe("Other 3");
  });
});
