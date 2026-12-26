import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { UntypedFormBuilder } from '@angular/forms';
import { BehaviorSubject, Observable, Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { PaginatorState } from 'primeng/paginator';
import { Table } from 'primeng/table';
import { IErrors, Utils } from 'jriapp-lib';
import { Product, ProductCategory, ProductModel } from '../../../db/adwDB';
import { AdwService } from '../../../services/adw.service';
import { ProductEditorMode } from './product-editor-dialog/product-editor-dialog.component';

@Component({
  standalone: false,
  selector: 'app-products',
  templateUrl: './products.component.html',
  styleUrls: ['./products.component.scss']
})
export class ProductsComponent implements OnInit, OnDestroy {
  @ViewChild('dt') dt!: Table;

  initialized$: Observable<boolean> = new BehaviorSubject<boolean>(false);

  pageIndex = 0;
  pageSize = 50;
  offset = 0;

  searchTerm = '';
  selectedParentCategoryId: number | null = null;
  selectedChildCategoryId: number | null = null;
  parentCategories: ProductCategory[] = [];
  childCategories: ProductCategory[] = [];

  changeCount = 0;
  isSubmitting = false;
  isBusy = false;

  dialogVisible = false;
  dialogMode: ProductEditorMode = 'edit';
  editItem: Product | null = null;
  categories: ProductCategory[] = [];
  productModels: ProductModel[] = [];

  private uniqueID = '';
  private sortState: { field: string; order: number } | null = null;
  private readonly searchSubject = new Subject<string>();
  private readonly subs = new Subscription();

  constructor(
    private readonly adwService: AdwService,
    private readonly confirmService: ConfirmationService,
    private readonly messageService: MessageService,
    private readonly cdr: ChangeDetectorRef,
    readonly fb: UntypedFormBuilder
  ) { }

  async ngOnInit(): Promise<void> {
    const initialized = new BehaviorSubject<boolean>(false);
    this.initialized$ = initialized;
    this.uniqueID = Utils.core.getNewID('products');

    this.subs.add(this.adwService.changeCount$.subscribe(count => {
      this.changeCount = count;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.adwService.isSubmitting$.subscribe(value => {
      this.isSubmitting = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.adwService.isBusy$.subscribe(value => {
      this.isBusy = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe(term => {
      this.adwService.setSearch(term);
      this.reloadFirstPage();
    }));

    await this.adwService.initPromise;
    this.bindDbSetEvents();
    await this.adwService.loadStaticData();

    this.categories = [...this.adwService.categories];
    this.productModels = [...this.adwService.productModels];
    const filter = this.adwService.filter;
    if (filter) {
      // the DataViews refresh on collection events; make sure they reflect the static data before reading
      filter.parentCategories.refreshSync();
      filter.childCategories.refreshSync();
      this.parentCategories = [...(filter.parentCategories.items as ProductCategory[])];
    }

    await this.adwService.load(0, this.pageSize);
    initialized.next(true);
  }

  ngOnDestroy(): void {
    if (this.adwService.dbSet) {
      this.adwService.dbSet.objEvents.offNS(this.uniqueID);
    }
    this.subs.unsubscribe();
  }

  private bindDbSetEvents(): void {
    const dbSet = this.adwService.dbSet;
    const refresh = () => this.cdr.detectChanges();
    dbSet.addOnErrorsChanged(() => refresh(), this.uniqueID);
    dbSet.addOnStatusChanged(() => refresh(), this.uniqueID);
    dbSet.addOnCollChanged(() => refresh(), this.uniqueID);
    dbSet.addOnLoaded(() => refresh(), this.uniqueID);
  }

  get products() {
    return this.adwService.dbSet;
  }

  get productsCount(): number {
    return this.adwService.dbSet.totalCount;
  }

  get selectedProduct(): Product | null {
    return this.products.currentItem;
  }

  set selectedProduct(v: Product | null) {
    this.products.currentItem = v;
  }

  get hasChanges(): boolean {
    return this.changeCount > 0 || this.adwService.isHasChanges;
  }

  get submitLabel(): string {
    return this.changeCount > 0 ? `Submit changes (${this.changeCount})` : 'Submit changes';
  }

  statusLabel(product: Product): string {
    switch (product._aspect.status) {
      case 'Added': return 'New';
      case 'Updated': return 'Edited';
      case 'Deleted': return 'Deleted';
      default: return '';
    }
  }

  statusSeverity(product: Product): 'success' | 'info' | 'danger' | 'secondary' {
    switch (product._aspect.status) {
      case 'Added': return 'success';
      case 'Updated': return 'info';
      case 'Deleted': return 'danger';
      default: return 'secondary';
    }
  }

  isDeleted(product: Product): boolean {
    return product._aspect.isDeleted;
  }

  hasRowErrors(product: Product): boolean {
    return !!this.adwService.dbSet.errors.getErrors(product as any);
  }

  rowErrorText(product: Product): string {
    const errs = this.adwService.dbSet.errors.getErrors(product as any) as IErrors | undefined;
    if (!errs) {
      return '';
    }
    return Object.keys(errs)
      .map(key => key === '*' ? errs[key].join(' ') : `${key}: ${errs[key].join(', ')}`)
      .join('; ');
  }

  private reloadFirstPage(): void {
    this.pageIndex = 0;
    this.offset = 0;
    this.adwService.load(0, this.pageSize).catch(() => undefined);
  }

  onSearchChange(term: string): void {
    this.searchTerm = term ?? '';
    this.searchSubject.next(this.searchTerm);
  }

  onParentCategoryChange(): void {
    const filter = this.adwService.filter;
    if (!filter) {
      return;
    }
    filter.parentCategoryId = this.selectedParentCategoryId;
    this.selectedChildCategoryId = null;
    this.childCategories = [...(filter.childCategories.items as ProductCategory[])];
    this.applyCategoryFilter();
  }

  onChildCategoryChange(): void {
    this.applyCategoryFilter();
  }

  private applyCategoryFilter(): void {
    const filter = this.adwService.filter;
    let ids: number[] | null = null;
    if (this.selectedChildCategoryId != null) {
      ids = [this.selectedChildCategoryId];
    }
    else if (this.selectedParentCategoryId != null) {
      const childIds = ((filter?.childCategories.items ?? []) as ProductCategory[]).map(c => c.ProductCategoryId);
      ids = [this.selectedParentCategoryId, ...childIds];
    }
    this.adwService.setCategoryFilter(ids);
    this.reloadFirstPage();
  }

  customSort(event: SortEvent): void {
    const field = event.field;
    const order = event.order;
    if (!field || order === undefined) {
      return;
    }
    if (this.hasChanges) {
      this.confirmDiscard(
        'Sorting discards unsaved changes. Continue?',
        () => {
          this.adwService.reject();
          this.applySort(field, order);
        },
        () => this.restoreSortIndicator()
      );
      return;
    }
    this.applySort(field, order);
  }

  private applySort(field: string, order: number): void {
    this.sortState = { field, order };
    this.pageIndex = 0;
    this.offset = 0;
    this.adwService.sortChanged(field, order).catch(() => undefined);
  }

  private restoreSortIndicator(): void {
    const dt = this.dt as any;
    if (!dt) {
      return;
    }
    dt.sortField = this.sortState?.field;
    dt.sortOrder = this.sortState?.order;
    this.cdr.detectChanges();
  }

  onPageChange(event: PaginatorState): void {
    const first = event.first ?? 0;
    const rows = event.rows ?? this.pageSize;
    const page = event.page ?? 0;
    const apply = () => {
      this.offset = first;
      this.pageSize = rows;
      this.pageIndex = page;
      this.adwService.load(page, rows).catch(() => undefined);
    };
    if (this.hasChanges) {
      this.confirmDiscard(
        'Changing page discards unsaved changes. Continue?',
        () => {
          this.adwService.reject();
          apply();
        },
        () => this.restorePaginator()
      );
      return;
    }
    apply();
  }

  private restorePaginator(): void {
    const first = this.offset;
    const rows = this.pageSize;
    this.offset = first === 0 ? 1 : first - 1;
    this.cdr.detectChanges();
    this.offset = first;
    this.pageSize = rows;
    this.cdr.detectChanges();
  }

  private confirmDiscard(message: string, accept: () => void, dismiss?: () => void): void {
    this.confirmService.confirm({
      message,
      header: 'Unsaved changes',
      icon: 'pi pi-exclamation-triangle',
      accept: () => accept(),
      reject: () => dismiss?.()
    });
  }

  onNewProduct(): void {
    if (this.isSubmitting) {
      return;
    }
    const item = this.adwService.newProduct();
    this.editItem = item;
    this.dialogMode = 'create';
    this.dialogVisible = true;
  }

  onEditProduct(product: Product): void {
    if (!product || product._aspect.isDeleted || this.isSubmitting) {
      return;
    }
    if (!product._aspect.isEditing) {
      const started = product._aspect.beginEdit();
      if (!started && !product._aspect.isEditing) {
        this.messageService.add({
          severity: 'warn',
          summary: 'Edit',
          detail: 'Another product is currently being edited.'
        });
        return;
      }
    }
    this.editItem = product;
    this.dialogMode = 'edit';
    this.dialogVisible = true;
  }

  onRowDoubleClick(product: Product): void {
    this.onEditProduct(product);
  }

  onDialogSaved(item: Product): void {
    const detail = item._aspect.isNew
      ? `"${item.Name}" was added locally. Submit changes to save it.`
      : `"${item.Name}" was updated locally. Submit changes to save it.`;
    this.messageService.add({ severity: 'info', summary: 'Product saved locally', detail });
    this.cdr.detectChanges();
  }

  onDialogCancelled(): void {
    this.cdr.detectChanges();
  }

  onDeleteProduct(product: Product): void {
    if (!product || product._aspect.isDeleted || this.isSubmitting) {
      return;
    }
    const name = product.Name || product.ProductNumber || 'this product';
    this.confirmService.confirm({
      message: `Delete "${name}"?`,
      header: 'Delete product',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (product._aspect.isEditing) {
          product._aspect.cancelEdit();
        }
        const ok = this.adwService.deleteProduct(product);
        if (ok) {
          const detail = product._aspect.isDetached
            ? 'The new product was discarded.'
            : 'The product is marked for deletion. Submit changes to delete it.';
          this.messageService.add({ severity: 'info', summary: 'Product deleted', detail });
        }
      }
    });
  }

  onRefresh(): void {
    if (this.hasChanges || this.isSubmitting || this.isBusy) {
      return;
    }
    this.adwService.refreshCurrentPage().catch(() => undefined);
  }

  onSubmit(): void {
    if (!this.hasChanges || this.isSubmitting) {
      return;
    }
    const count = this.changeCount;
    this.confirmService.confirm({
      message: `Save ${count} pending change${count === 1 ? '' : 's'} to the server?`,
      header: 'Submit changes',
      icon: 'pi pi-check-circle',
      accept: () => {
        this.adwService.submit().catch(() => undefined);
      }
    });
  }

  onReject(): void {
    if (!this.hasChanges || this.isSubmitting) {
      return;
    }
    this.confirmService.confirm({
      message: 'Discard all unsaved changes?',
      header: 'Reject changes',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (this.dialogVisible) {
          this.dialogVisible = false;
        }
        this.adwService.reject();
        this.messageService.add({ severity: 'info', summary: 'Changes discarded' });
        this.cdr.detectChanges();
      }
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasChanges) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
