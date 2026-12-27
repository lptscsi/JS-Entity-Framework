import { ChangeDetectorRef, Directive, Host, OnDestroy, Optional, Self, effect, input } from "@angular/core";
import { DbSet, IErrors, Utils } from "jriapp-lib";
import { Table } from 'primeng/table';
import { BehaviorSubject, Observable } from "rxjs";


@Directive({
  standalone: false,
  selector: "p-table[dbset]",
})
export class TableJriapDirective implements OnDestroy {
  /** DbSet or DataView projected by the host PrimeNG table. */
  readonly dbSet = input.required<any>({ alias: "dbset" });

  constructor(
    private cdr: ChangeDetectorRef,
    @Host() @Self() @Optional() public dt: Table) {

    this.uniqueID = Utils.core.getNewID("dt-primeng");
    this._dbSetErrorsSubject = new BehaviorSubject<{
      [key: string]: IErrors;
    } | null>(null);

    effect(() => {
      const dbSet = this.dbSet();
      this.updateDbSet(dbSet);
    });
  }

  private uniqueID: string;
  private _dbSet: DbSet | null = null;
  private _dbSetErrorsSubject: BehaviorSubject<{
    [key: string]: IErrors;
  } | null>;

  get datakey(): string | null | undefined {
    return this.dt?.dataKey;
  }

  get errors$() {
    return this._dbSetErrorsSubject as Observable<{
      [key: string]: IErrors;
    } | null>;
  }

  getErrors(itemKey: string): IErrors | null {
    const errs = this._dbSetErrorsSubject.value;
    return errs ? errs[itemKey] ?? null : null;
  }

  ngOnDestroy(): void {
    this._dbSet?.objEvents.offNS(this.uniqueID);
    this._dbSet = null;
  }

  private updateDbSet(dbSet: DbSet | null | undefined) {
    if (this._dbSet) {
      this._dbSet.objEvents.offNS(this.uniqueID);
    }
    this._dbSet = dbSet ?? null;
    if (!this.dt || !this._dbSet) {
      return;
    }

    const activeDbSet = this._dbSet;
    activeDbSet.addOnCollChanged((args) => {
      this.dt.value = activeDbSet.items;
      this.cdr.markForCheck();
    }, this.uniqueID);

    // The collection may already hold rows when the table is created (e.g. after an awaited load).
    this.dt.value = activeDbSet.items;
    this.cdr.markForCheck();

    activeDbSet.addOnErrorsChanged((args) => {
      const itemsWithErrors = activeDbSet.errors.getItemsWithErrors();
      const errs: { [key: string]: IErrors } = Object.create(null);
      let cnt = 0;
      for (const item of itemsWithErrors) {
        const itemErrors = activeDbSet.errors.getErrors(item);
        if (itemErrors) {
          errs[item._key] = itemErrors;
        }
        ++cnt;
      }
      this._dbSetErrorsSubject.next(cnt > 0 ? errs : null);
    }, this.uniqueID);
  }
}
