import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { IErrors, Utils } from 'jriapp-lib';
import { Product, ProductCategory, ProductModel } from '../../../../db/adwDB';
import { AdwService } from '../../../../services/adw.service';
import { dateConverter, decimalConverter } from '../../../../logic/converter';

export type ProductEditorMode = 'create' | 'edit';

interface FieldErrorMap {
  [field: string]: string[];
}

@Component({
  standalone: false,
  selector: 'app-product-editor-dialog',
  templateUrl: './product-editor-dialog.component.html',
  styleUrls: ['./product-editor-dialog.component.scss']
})
export class ProductEditorDialogComponent implements OnInit, OnChanges, OnDestroy {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @Input() item: Product | null = null;
  @Input() mode: ProductEditorMode = 'edit';
  @Input() categories: ProductCategory[] = [];
  @Input() productModels: ProductModel[] = [];

  @Output() saved = new EventEmitter<Product>();
  @Output() cancelled = new EventEmitter<void>();

  readonly decimalConverter = decimalConverter;
  readonly dateConverter = dateConverter;

  readonly productForm: UntypedFormGroup;
  errors: FieldErrorMap = {};
  itemError = '';
  isRefreshing = false;

  private uniqueID = '';
  private handled = false;
  private isDestroyed = false;

  constructor(
    private readonly fb: UntypedFormBuilder,
    private readonly adwService: AdwService,
    private readonly cdr: ChangeDetectorRef,
    private readonly el: ElementRef
  ) {
    this.productForm = this.fb.group({
      Name: [null, []],
      ProductNumber: [null, []],
      ListPrice: [null, []],
      StandardCost: [null, []],
      SellStartDate: [null, []],
      SellEndDate: [null, []],
      DiscontinuedDate: [null, []],
      Color: [null, []],
      Size: [null, []],
      Weight: [null, []],
      ProductCategoryId: [null, []],
      ProductModelId: [null, []]
    });
  }

  ngOnInit(): void {
    this.uniqueID = Utils.core.getNewID('product-editor');
    this.adwService.dbSet.addOnErrorsChanged(args => {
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
    this.adwService.dbSet.objEvents.offNS(this.uniqueID);
  }

  get dialogTitle(): string {
    return this.mode === 'create' ? 'New product' : 'Edit product';
  }

  get productId(): number | null {
    return this.item ? this.item.ProductId : null;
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

  get canRefresh(): boolean {
    const item = this.item;
    return this.mode === 'edit' && !!item && !item._aspect.isNew && !item._aspect.isDeleted;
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
      this.adwService.dbSet.errors.removeAllErrors(item as any);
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

  private syncFormFromItem(item: Product): void {
    this.productForm.patchValue({
      Name: item.Name,
      ProductNumber: item.ProductNumber,
      ListPrice: this.decimalConverter.convertToTarget(item.ListPrice, null),
      StandardCost: this.decimalConverter.convertToTarget(item.StandardCost, null),
      SellStartDate: this.dateConverter.convertToTarget(item.SellStartDate, null),
      SellEndDate: this.dateConverter.convertToTarget(item.SellEndDate, null),
      DiscontinuedDate: this.dateConverter.convertToTarget(item.DiscontinuedDate, null),
      Color: item.Color,
      Size: item.Size,
      Weight: this.decimalConverter.convertToTarget(item.Weight, null),
      ProductCategoryId: item.ProductCategoryId,
      ProductModelId: item.ProductModelId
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
      const errs = this.adwService.dbSet.errors.getErrors(item as any) as IErrors | undefined;
      if (errs) {
        for (const key of Object.keys(errs)) {
          const messages = (errs[key] || []) as string[];
          if (!messages.length) {
            continue;
          }
          if (key === '*' || key === '') {
            itemErr = messages.join(' ');
          }
          else {
            map[key] = [...messages];
          }
        }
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
