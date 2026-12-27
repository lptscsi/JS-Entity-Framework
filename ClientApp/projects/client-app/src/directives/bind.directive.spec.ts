import { Component, NgModule } from "@angular/core";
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
  standalone: false,
  template: `<div [datasource]="model">
    <input [formControl]="control" [bind]="'value'" bindMode="TwoWay"
      [converter]="converter" [converterParam]="factor">
  </div>`
})
class Host {
  readonly control = new FormControl(0);
  readonly model = new Box(3);
  readonly converter = scale;
  factor = 2;
}

@NgModule({
  declarations: [Host, BindDirective, DataSourceDirective],
  imports: [ReactiveFormsModule]
})
class HostModule {
}

describe("BindDirective", () => {
  it("updates Angular form controls without clearing them on destruction", fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [HostModule] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    // BindDirective creates its Binding through the deferred task queue.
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
});
