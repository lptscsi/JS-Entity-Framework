import { Directive, forwardRef, InjectionToken, input, effect, OnDestroy } from "@angular/core";
import { Subject } from "rxjs";

/** Injection token for the enclosing data source directive. */
export const DATASOURCE = new InjectionToken<DataSourceDirective>(
  'jriapp framework datasource'
);

/** Makes the host directive available to descendant controls. */
export const datasourceBinding: any = {
  /** Token requested by descendant bindings. */
  provide: DATASOURCE,
  /** Resolves the token to the existing directive instance. */
  useExisting: forwardRef(() => DataSourceDirective)
};

/** DataSourceDirective supplies a shared data source to controls in its scope. */
@Directive({
  selector: "[datasource]",
  providers: [datasourceBinding]
})
export class DataSourceDirective implements OnDestroy {
  /** Notifies subscribers when the source changes. */
  readonly changes$ = new Subject<any>();

  constructor() {
    effect(() => {
      this.changes$.next(this.datasource());
    });
  }

  /** Object exposed to descendant bindings. Assign a new source to update them. */
  datasource = input.required<any>();

  /** Releases subscriptions when Angular removes the directive. */
  ngOnDestroy() {
    this.changes$.next({});
    this.changes$.complete();
  }
}
