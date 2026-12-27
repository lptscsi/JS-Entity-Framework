import { ChangeDetectorRef, Directive, OnDestroy, OnInit, effect, inject, input } from "@angular/core";
import { NgControl } from "@angular/forms";
import { BaseObject, Binding, getBindingOptions, TBindingInfo } from "jriapp-lib";
import { IConverter } from "../logic/converter";
import { Subscription } from "rxjs";
import { DATASOURCE } from "./datasource.directive";

/** BindTarget adapts an Angular form control to JRIApp property notifications. */
class BindTarget extends BaseObject {
  private readonly ngControl: NgControl;
  private readonly changeDetectorRef: ChangeDetectorRef;
  private readonly subscription: Subscription = new Subscription();

  constructor(control: NgControl,
    changeDetectorRef: ChangeDetectorRef) {
    super();
    this.ngControl = control;
    this.changeDetectorRef = changeDetectorRef;

    if (!this.ngControl?.valueChanges) {
      return;
    }

    this.subscription.add(this.ngControl.valueChanges.subscribe(() => this.objEvents.raiseProp("value")));
  }

  /** Reads the form control's current value or writes a new one through the binding. */
  get value(): any {
    return this.ngControl.control?.value;
  }

  set value(v: any) {
    if (this.value !== v) {
      this.ngControl.control?.setValue(v);
      // probably not needed here, because NgControl handles this (but it does not hurt)
      this.changeDetectorRef.markForCheck();
    }
  }

  /** Unsubscribes from form control changes. */
  override dispose(): void {
    this.subscription.unsubscribe();
    super.dispose();
  }
}

/** Direction in which changes travel between a control and its source. */
export type TBindingMode = "OneTime" | "OneWay" | "TwoWay" | "BackWay";

/** BindDirective connects an Angular form control to a property on a data source. */
@Directive({
  selector: "[bind]"
})
export class BindDirective implements OnDestroy, OnInit {
  private readonly ngControl = inject(NgControl, { optional: true });
  private readonly dataSourceDirective = inject(DATASOURCE, { optional: true });
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  private target: BindTarget | null = null;
  private binding: Binding | null = null;

  /** Object that supplies the value at the binding path. */
  get dataSource(): any {
    if (this.hasExplicitDataSource) {
      return this.localDataSource();
    }
    return this.dataSourceDirective?.datasource() ?? null;
  }

  /**
   * Source supplied directly to this control. A non-empty string without a
   * `bindPath` is treated as a legacy property path using the enclosing
   * datasource. Angular passes an empty string for a bare bind attribute.
   */
  readonly localDataSource = input<any | null>(null, { alias: "bind" });

  /** Property path to read or update on the source. */
  readonly path = input<string>("", { alias: "bindPath" });

  /** Selects which side can propagate changes. */
  readonly mode = input<TBindingMode>("OneWay", { alias: "bindMode" });

  /** Converts between source values and values displayed by the control. */
  readonly converter = input<IConverter | null>(null, { alias: "converter" });

  /** Additional value passed to the converter. */
  readonly converterParam = input<any>(null, { alias: "converterParam" });

  constructor() {
    if (!this.ngControl) {
      throw new Error(
        `NgControl not injected in ${this.constructor.name}!\n Use [(ngModel)] or [formControl] or formControlName for correct work.`,
      );
    }

    // Track input and datasource signal changes and update the live binding.
    effect(() => {
      const source = this.dataSource;
      const converter = this.converter();
      const converterParam = this.converterParam();
      if (!this.binding) {
        return;
      }
      this.binding.source = source;
      this.binding.converter = converter;
      this.binding.param = converterParam;
    });
  }

  /** Sets up the binding once Angular has assigned the inputs. */
  ngOnInit() {
    this.target = new BindTarget(this.ngControl!, this.changeDetectorRef);
    this.binding = this.bindDataSource();
  }

  /** Releases subscriptions when Angular removes the directive. */
  ngOnDestroy() {
    this.binding?.dispose();
    this.binding = null;

    this.target?.dispose();
    this.target = null;
  }

  /** Name used to identify the bound form control. */
  public get controlName(): string | null {
    return this.ngControl?.name?.toString() ?? null;
  }

  private bindDataSource(): Binding {
    let bindInfo: TBindingInfo = {
      targetPath: "value",
      sourcePath: this.resolvedPath || undefined,
      source: this.dataSource,
      target: this.target,
      mode: this.mode(),
      converter: this.converter(),
      converterParam: this.converterParam()
    };
    const bindOptions = getBindingOptions(bindInfo, this.target!, this.dataSource);

    return new Binding(bindOptions);
  }

  private get hasExplicitDataSource(): boolean {
    const localDataSource = this.localDataSource();
    if (localDataSource == null || localDataSource === "") {
      return false;
    }
    // Legacy `bind="Field"` syntax: a string without `bindPath` is a property path.
    return !(typeof localDataSource === "string" && !this.path());
  }

  private get resolvedPath(): string | null {
    const path = this.path();
    if (path) {
      return path;
    }
    const localDataSource = this.localDataSource();
    if (typeof localDataSource === "string" && localDataSource.length > 0) {
      return localDataSource;
    }
    return this.controlName;
  }
}
