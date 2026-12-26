import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { IErrors, Utils } from 'jriapp-lib';
import { Customer } from '../../../../db/adwDB';
import { CustomerService, formatCustomerName } from '../../../../services/customer.service';

export type CustomerEditorMode = 'create' | 'edit';

interface FieldErrorMap {
  [field: string]: string[];
}

@Component({
  standalone: false,
  selector: 'app-customer-editor-dialog',
  templateUrl: './customer-editor-dialog.component.html',
  styleUrls: ['./customer-editor-dialog.component.scss']
})
export class CustomerEditorDialogComponent implements OnInit, OnChanges, OnDestroy {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @Input() item: Customer | null = null;
  @Input() mode: CustomerEditorMode = 'edit';

  @Output() saved = new EventEmitter<Customer>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() deleteRequested = new EventEmitter<Customer>();

  readonly customerForm: UntypedFormGroup;
  errors: FieldErrorMap = {};
  itemError = '';
  isRefreshing = false;

  private uniqueID = '';
  private handled = false;
  private isDestroyed = false;

  constructor(
    private readonly fb: UntypedFormBuilder,
    private readonly customerService: CustomerService,
    private readonly cdr: ChangeDetectorRef,
    private readonly el: ElementRef
  ) {
    this.customerForm = this.fb.group({
      FirstName: [null, []],
      MiddleName: [null, []],
      LastName: [null, []],
      EmailAddress: [null, []],
      Phone: [null, []],
      CompanyName: [null, []],
      Title: [null, []],
      Suffix: [null, []],
      SalesPerson: [null, []],
      NameStyle: [false, []]
    });
  }

  ngOnInit(): void {
    this.uniqueID = Utils.core.getNewID('customer-editor');
    this.customerService.dbSet.addOnErrorsChanged(args => {
      if (this.visible && args.item === this.item) {
        this.readErrors();
        this.cdr.markForCheck();
      }
    }, this.uniqueID);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.handled = false;
      this.readErrors();
    }
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    try {
      this.customerService.dbSet.objEvents.offNS(this.uniqueID);
    }
    catch {
      // service may not have been initialized when the view is torn down early
    }
  }

  get dialogTitle(): string {
    return this.mode === 'create' ? 'New customer' : 'Edit customer';
  }

  get customerId(): number | null {
    return this.item ? this.item.CustomerId : null;
  }

  get modifiedDate(): Date | null {
    return this.item ? this.item.ModifiedDate : null;
  }

  get statusLabel(): string {
    const status = this.item?._aspect.status;
    switch (status) {
      case 'Added': return 'New';
      case 'Updated': return 'Edited';
      case 'Deleted': return 'Deleted';
      default: return '';
    }
  }

  get statusSeverity(): 'success' | 'info' | 'danger' | 'secondary' | undefined {
    switch (this.item?._aspect.status) {
      case 'Added': return 'success';
      case 'Updated': return 'info';
      case 'Deleted': return 'danger';
      default: return 'secondary';
    }
  }

  get hasErrors(): boolean {
    return Object.keys(this.errors).length > 0 || !!this.itemError;
  }

  get canDelete(): boolean {
    const item = this.item;
    return this.mode === 'edit' && !!item && !item._aspect.isNew && !item._aspect.isDeleted;
  }

  get canRefresh(): boolean {
    const item = this.item;
    return this.mode === 'edit' && !!item && !item._aspect.isNew && !item._aspect.isDeleted;
  }

  get computedName(): string {
    const item = this.item;
    if (!item) {
      return '';
    }
    try {
      return item.CustomerName.Name || formatCustomerName(item);
    }
    catch {
      return formatCustomerName(item);
    }
  }

  get complexPropertyJson(): string {
    const item = this.item;
    if (!item) {
      return '{}';
    }
    try {
      const name = item.CustomerName;
      const nameErrors: { [key: string]: string[] } = {};
      Object.keys(this.errors)
        .filter(key => key.startsWith('CustomerName.'))
        .forEach(key => { nameErrors[key] = this.errors[key]; });
      return JSON.stringify({
        CustomerName: {
          FirstName: name.FirstName ?? null,
          MiddleName: name.MiddleName ?? null,
          LastName: name.LastName ?? null,
          Name: this.computedName || null,
          Contact: {
            EmailAddress: name.Contact.EmailAddress ?? null,
            Phone: name.Contact.Phone ?? null
          }
        },
        errors: nameErrors
      }, null, 2);
    }
    catch {
      return '{}';
    }
  }

  fieldErrors(field: string): string[] {
    return this.errors[field] ?? [];
  }

  onDialogVisibleChange(value: boolean): void {
    if (!value) {
      this.visibleChange.emit(false);
    }
  }

  save(): void {
    const item = this.item;
    if (!item || this.handled) {
      return;
    }
    let ok = false;
    try {
      ok = item._aspect.endEdit();
    }
    catch {
      ok = false;
    }
    if (!ok) {
      this.readErrors();
      this.cdr.detectChanges();
      this.focusFirstInvalid();
      return;
    }
    this.handled = true;
    this.errors = {};
    this.itemError = '';
    this.saved.emit(item);
    this.visibleChange.emit(false);
    this.cdr.markForCheck();
  }

  cancel(): void {
    this.revert();
    this.visibleChange.emit(false);
  }

  requestDelete(): void {
    const item = this.item;
    if (!item || !this.canDelete || this.handled) {
      return;
    }
    this.deleteRequested.emit(item);
  }

  async refresh(): Promise<void> {
    const item = this.item;
    if (!item || !this.canRefresh || this.isRefreshing) {
      return;
    }
    this.isRefreshing = true;
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
    try {
      await item._aspect.refresh();
      if (this.isDestroyed) {
        return;
      }
      this.customerService.dbSet.errors.removeAllErrors(item as any);
      this.errors = {};
      this.itemError = '';
      this.syncFormFromItem(item);
      this.readErrors();
      this.cdr.detectChanges();
    }
    catch {
      // the service reports refresh failures through the global error toast
    }
    finally {
      this.isRefreshing = false;
      if (!this.isDestroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  private syncFormFromItem(item: Customer): void {
    this.customerForm.patchValue({
      FirstName: item.CustomerName.FirstName,
      MiddleName: item.CustomerName.MiddleName,
      LastName: item.CustomerName.LastName,
      EmailAddress: item.CustomerName.Contact.EmailAddress,
      Phone: item.CustomerName.Contact.Phone,
      CompanyName: item.CompanyName,
      Title: item.Title,
      Suffix: item.Suffix,
      SalesPerson: item.SalesPerson,
      NameStyle: item.NameStyle
    }, { emitEvent: false });
  }

  onHide(): void {
    if (this.handled) {
      this.handled = false;
      return;
    }
    this.revert();
  }

  private revert(): void {
    if (this.handled) {
      return;
    }
    this.handled = true;
    const item = this.item;
    if (item) {
      if (item._aspect.isEditing) {
        item._aspect.cancelEdit();
      }
      if (this.mode === 'create' && !item._aspect.isDetached && item._aspect.isNew) {
        item._aspect.deleteItem();
      }
    }
    this.errors = {};
    this.itemError = '';
    this.cancelled.emit();
  }

  private readErrors(): void {
    const item = this.item;
    const map: FieldErrorMap = {};
    let itemErr = '';
    if (item) {
      try {
        const errs = this.customerService.dbSet.errors.getErrors(item as any) as IErrors | undefined;
        if (errs) {
          for (const key of Object.keys(errs)) {
            const messages = (errs[key] || []) as string[];
            if (!messages.length) {
              continue;
            }
            // Defensive remap for older backends that still return the legacy path.
            const normalized = key === 'CustomerContact.Phone' ? 'CustomerName.Contact.Phone' : key;
            if (normalized === '*' || normalized === '') {
              itemErr = messages.join(' ');
            }
            else {
              map[normalized] = [...(map[normalized] ?? []), ...messages];
            }
          }
        }
      }
      catch {
        // no error map available
      }
    }
    this.errors = map;
    this.itemError = itemErr;
  }

  private focusFirstInvalid(): void {
    setTimeout(() => {
      const target = this.el.nativeElement.querySelector('.p-invalid') as HTMLElement | null;
      if (target) {
        target.focus();
      }
    });
  }
}
