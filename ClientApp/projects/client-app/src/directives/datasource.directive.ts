import { Directive, forwardRef, InjectionToken, input } from "@angular/core";
import { toObservable } from "@angular/core/rxjs-interop";
import { Observable } from "rxjs";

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
export class DataSourceDirective {
  /** Object exposed to descendant bindings. Assign a new source to update them. */
  readonly datasource = input.required<any>();

  /** Emits the current data source whenever the signal input changes. */
  readonly changes$: Observable<any>;

  constructor() {
    this.changes$ = toObservable(this.datasource);
  }
}
