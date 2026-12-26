import { ChangeDetectorRef, Directive, Host, Input, OnChanges, OnDestroy, Optional, Self, SimpleChanges } from "@angular/core";
import { DbSet, IErrors, Utils } from "jriapp-lib";
import { Table } from 'primeng/table';
import { IEntityItem } from "jriapp-lib";
import { BehaviorSubject, Observable } from "rxjs";


@Directive({
  selector: "p-table[dbset]",
})
export class TableJriapDirective implements OnChanges, OnDestroy {
  @Input({ alias: 'dbset', required: true }) dbSet: any;

  constructor(
    private cdr: ChangeDetectorRef,
    @Host() @Self() @Optional() public dt: Table) {

    this.uniqueID = Utils.core.getNewID("dt-primeng");
    this._dbSetErrorsSubject = new BehaviorSubject<{
      [key: string]: IErrors;
    } | null>(null);

    (function (old) {
      dt.saveRowEdit = function (rowData: any, rowElement: HTMLTableRowElement) {
        // if row has validation errors - then don't stop editing
        if (rowData && (rowData as IEntityItem)._aspect.getIsHasErrors()) {
          //NOOP
        }
        else {
          // invoke the original method
          return old.apply(this, arguments as any);
        }
      };
    })(dt.saveRowEdit);

  }

  private uniqueID: string;
  private _dbSetErrorsSubject: BehaviorSubject<{
    [key: string]: IErrors;
  } | null>;

  get datakey(): string | null | undefined {
    return this.dt.dataKey;
  }

  get errors$() {
    return this._dbSetErrorsSubject as Observable<{
      [key: string]: IErrors;
    } | null>;
  }

  ngOnDestroy(): void {
    if (!!this.dbSet) {
      this.dbSet.objEvents.offNS(this.uniqueID);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['dbSet']) {
      this.updateDbSet();
    }
  }

  private updateDbSet() {
    if (!this.dt) {
      return;
    }

    const dbSet: DbSet = this.dbSet;
    if (!!dbSet) {
      dbSet.objEvents.offNS(this.uniqueID);
    }

    dbSet!.addOnCollChanged((args) => {
      this.dt.value = dbSet!.items;
      this.cdr.markForCheck();
    }, this.uniqueID);

    dbSet!.addOnBeginEdit((args) => {
      this.dt.initRowEdit(args.item);
    }, this.uniqueID);

    dbSet!.addOnEndEdit((args) => {
      if (args.isCanceled) {
        this.dt.cancelRowEdit(args.item);
      }
      else {
        this.dt.cancelRowEdit(args.item);
      }
    }, this.uniqueID);


    dbSet!.addOnErrorsChanged((args) => {
      const itemsWithErrors = dbSet!.errors.getItemsWithErrors();
      const errs: { [key: string]: IErrors } = Object.create(null);
      let cnt = 0;
      for (var item of itemsWithErrors) {
        const itemErrors = dbSet!.errors.getErrors(item);
        if (itemErrors){
          errs[item._key] = itemErrors;
        }
        ++cnt;
      }
      this._dbSetErrorsSubject.next(cnt > 0 ? errs : null);
    }, this.uniqueID);
  }
}
