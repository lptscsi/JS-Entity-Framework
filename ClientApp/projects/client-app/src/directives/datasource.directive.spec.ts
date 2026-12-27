import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { DataSourceDirective } from "./datasource.directive";

@Component({
  standalone: true,
  imports: [DataSourceDirective],
  template: `<div [datasource]="source"></div>`
})
class Host {
  source: any = { Name: "First" };
}

describe("DataSourceDirective", () => {
  it("exposes the signal input and emits datasource changes", () => {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    TestBed.flushEffects();

    const host = fixture.componentInstance;
    const directive = fixture.debugElement
      .query(By.directive(DataSourceDirective))
      .injector.get(DataSourceDirective);

    expect(directive.datasource()).toBe(host.source);

    const emissions: any[] = [];
    const sub = directive.changes$.subscribe(value => emissions.push(value));
    expect(emissions[emissions.length - 1]).toBe(host.source);

    const next = { Name: "Second" };
    host.source = next;
    fixture.detectChanges();
    TestBed.flushEffects();

    expect(directive.datasource()).toBe(next);
    expect(emissions[emissions.length - 1]).toBe(next);

    sub.unsubscribe();
  });

  it("completes changes$ when the directive is destroyed", () => {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    TestBed.flushEffects();

    const directive = fixture.debugElement
      .query(By.directive(DataSourceDirective))
      .injector.get(DataSourceDirective);
    let completed = false;
    directive.changes$.subscribe({ complete: () => completed = true });

    fixture.destroy();
    expect(completed).toBeTrue();
  });
});
