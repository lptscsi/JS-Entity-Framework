import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { TableModule } from "primeng/table";
import { TableJriapDirective } from "./table-jriap.directive";

function createDbSetStub(items: any[] = []) {
  let collChangedHandler: ((args: any) => void) | null = null;
  let errorsChangedHandler: ((args: any) => void) | null = null;
  const errorsByKey = new Map<any, any>();
  const errorsByItem = new Map<any, any>();

  return {
    items,
    objEvents: {
      offNS: jasmine.createSpy("offNS")
    },
    addOnCollChanged: (fn: (args: any) => void) => {
      collChangedHandler = fn;
    },
    addOnErrorsChanged: (fn: (args: any) => void) => {
      errorsChangedHandler = fn;
    },
    errors: {
      getItemsWithErrors: () => Array.from(errorsByItem.keys()),
      getErrors: (item: any) => errorsByItem.get(item) ?? null
    },
    triggerCollChanged() {
      collChangedHandler?.({});
    },
    setErrors(item: any, errors: any) {
      if (errors) {
        errorsByKey.set(item._key, errors);
        errorsByItem.set(item, errors);
      } else {
        errorsByKey.delete(item._key);
        errorsByItem.delete(item);
      }
      errorsChangedHandler?.({});
    }
  };
}

@Component({
  standalone: false,
  template: `
    <p-table [dbset]="dbSet" dataKey="id">
      <ng-template pTemplate="body" let-row>{{ row.name }}</ng-template>
    </p-table>
  `
})
class TableHost {
  dbSet: any;
}

describe("TableJriapDirective", () => {
  it("binds the table value, errors and reacts to dbSet signal changes", () => {
    TestBed.configureTestingModule({
      declarations: [TableHost, TableJriapDirective],
      imports: [TableModule]
    });
    const fixture = TestBed.createComponent(TableHost);
    const first = createDbSetStub([{ _key: "1", id: 1, name: "One" }]);
    fixture.componentInstance.dbSet = first;
    fixture.detectChanges();
    TestBed.flushEffects();

    const directive = fixture.debugElement
      .query(By.directive(TableJriapDirective))
      .injector.get(TableJriapDirective);

    expect(directive.dbSet()).toBe(first);
    expect((directive.dt as any).value).toEqual(first.items);

    const errors = { getErrors: () => [] } as any;
    first.setErrors(first.items[0], errors);
    expect(directive.getErrors("1")).toBe(errors);

    const nextItems = [{ _key: "2", id: 2, name: "Two" }];
    first.items = nextItems;
    first.triggerCollChanged();
    expect((directive.dt as any).value).toEqual(nextItems);

    const second = createDbSetStub([{ _key: "3", id: 3, name: "Three" }]);
    fixture.componentInstance.dbSet = second;
    fixture.detectChanges();
    TestBed.flushEffects();

    expect(directive.dbSet()).toBe(second);
    expect(first.objEvents.offNS).toHaveBeenCalled();
    expect((directive.dt as any).value).toEqual(second.items);

    fixture.destroy();
    expect(second.objEvents.offNS).toHaveBeenCalled();
  });
});
