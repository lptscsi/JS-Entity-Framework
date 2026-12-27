import { ChangeDetectorRef, Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { BehaviorSubject, Observable, Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { PaginatorState } from 'primeng/paginator';
import { Table } from 'primeng/table';
import {
  ChildDataView,
  DataView,
  IErrors,
  Utils
} from 'jriapp-lib';
import { Customer, CustomerAddress, SalesOrderDetail, SalesOrderHeader } from '../../../db/adwDB';
import {
  CUSTOMER_SEARCH_FIELDS,
  CustomerSearchField,
  CustomerService,
  DEFAULT_CUSTOMER_SEARCH_FIELD,
  formatCustomerName,
  getSalesOrderStatusLabel,
  getSalesOrderStatusSeverity,
  isSalesCustomerEligible,
  isSalesOrderHeaderEligible,
  resolveCustomerSearchField
} from '../../../services/customer.service';
import { CustomerEditorMode } from './customer-editor-dialog/customer-editor-dialog.component';

@Component({
  standalone: false,
  selector: 'app-customers',
  templateUrl: './customers.component.html',
  styleUrls: ['./customers.component.scss']
})
export class CustomersComponent implements OnInit, OnDestroy {
  @ViewChild('dt') dt!: Table;

  initialized$: Observable<boolean> = new BehaviorSubject<boolean>(false);

  pageIndex = 0;
  pageSize = 50;
  offset = 0;

  searchTerm = '';
  searchField = DEFAULT_CUSTOMER_SEARCH_FIELD;
  searchFields: CustomerSearchField[] = [...CUSTOMER_SEARCH_FIELDS];

  changeCount = 0;
  isSubmitting = false;
  isBusy = false;
  customersCount = 0;
  salesOrdersLoading = false;
  salesOrdersCount = 0;
  get isSalesOrdersLoading(): boolean {
    return this.salesOrdersLoading;
  }

  dialogVisible = false;
  dialogMode: CustomerEditorMode = 'edit';
  editItem: Customer | null = null;
  selectedCustomer: Customer | null = null;

  expandedSalesOrderKeys: { [key: string]: boolean } = {};
  detailLoading: { [salesOrderId: number]: boolean } = {};
  detailErrors: { [salesOrderId: number]: string } = {};

  private uniqueID = '';
  private salesOrderDetailsToken = 0;
  private sortState: { field: string; order: number } | null = null;
  private readonly searchSubject = new Subject<string>();
  private readonly subs = new Subscription();
  private pendingKeyboardCustomer: Customer | null = null;
  private tableWrapEl: HTMLElement | null = null;

  constructor(
    private readonly customerService: CustomerService,
    private readonly confirmService: ConfirmationService,
    private readonly messageService: MessageService,
    private readonly cdr: ChangeDetectorRef,
    private readonly ngZone: NgZone
  ) { }

  @ViewChild('customersTableWrap')
  set customersTableWrap(ref: ElementRef<HTMLElement> | undefined) {
    this.detachTableWrapListeners();
    this.tableWrapEl = ref?.nativeElement ?? null;
    if (this.tableWrapEl) {
      this.ngZone.runOutsideAngular(() => {
        this.tableWrapEl!.addEventListener('keydown', this.tableKeydownCapture, true);
        this.tableWrapEl!.addEventListener('keyup', this.tableKeyupCapture, true);
        this.tableWrapEl!.addEventListener('focusout', this.tableFocusoutCapture, true);
      });
    }
  }

  private readonly tableKeydownCapture = (event: KeyboardEvent): void => {
    if (this.handleCustomerGridKeydown(event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  private readonly tableKeyupCapture = (event: KeyboardEvent): void => {
    this.onCustomerGridKeyup(event);
  };

  private readonly tableFocusoutCapture = (event: FocusEvent): void => {
    const next = event.relatedTarget as Node | null;
    if (!next || !this.tableWrapEl?.contains(next)) {
      this.commitPendingKeyboardSelection();
    }
  };

  private detachTableWrapListeners(): void {
    if (!this.tableWrapEl) {
      return;
    }
    this.tableWrapEl.removeEventListener('keydown', this.tableKeydownCapture, true);
    this.tableWrapEl.removeEventListener('keyup', this.tableKeyupCapture, true);
    this.tableWrapEl.removeEventListener('focusout', this.tableFocusoutCapture, true);
  }

  async ngOnInit(): Promise<void> {
    const initialized = new BehaviorSubject<boolean>(false);
    this.initialized$ = initialized;
    this.uniqueID = Utils.core.getNewID('customers');

    this.subs.add(this.customerService.changeCount$.subscribe(count => {
      this.changeCount = count;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.customerService.isSubmitting$.subscribe(value => {
      this.isSubmitting = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.customerService.isBusy$.subscribe(value => {
      this.isBusy = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.customerService.customersCount$.subscribe(count => {
      this.customersCount = count;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.customerService.salesOrdersLoading$.subscribe(value => {
      this.salesOrdersLoading = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.customerService.salesOrdersCount$.subscribe(count => {
      this.salesOrdersCount = count;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe(term => {
      const trimmed = (term ?? '').trim();
      if (trimmed === this.customerService.searchTerm) {
        return;
      }
      this.customerService.setSearch(trimmed);
      this.reloadFirstPage();
    }));

    try {
      await this.customerService.initPromise;
      this.bindDbSetEvents();
      await this.customerService.load(0, this.pageSize);
    }
    catch {
      // the service reports initialization/query failures through the error toast
    }
    initialized.next(true);
  }

  ngOnDestroy(): void {
    this.detachTableWrapListeners();
    this.pendingKeyboardCustomer = null;
    try {
      this.customerService.dbSet.objEvents.offNS(this.uniqueID);
    }
    catch {
      // service may not have been initialized when the view is torn down early
    }
    this.subs.unsubscribe();
  }

  private bindDbSetEvents(): void {
    const dbSet = this.customerService.dbSet;
    const refresh = () => this.cdr.detectChanges();
    dbSet.addOnErrorsChanged(() => refresh(), this.uniqueID);
    dbSet.addOnStatusChanged(() => refresh(), this.uniqueID);
    dbSet.addOnCollChanged(() => refresh(), this.uniqueID);
    dbSet.addOnLoaded(() => refresh(), this.uniqueID);
  }

  get customers() {
    return this.customerService.dbSet;
  }

  get customersView(): DataView<Customer> {
    return this.customerService.customersView;
  }

  get salesOrdersView(): ChildDataView<SalesOrderHeader> {
    return this.customerService.salesOrdersView;
  }

  get hasSelectedCustomer(): boolean {
    return isSalesCustomerEligible(this.selectedCustomer);
  }

  get salesOrdersEmptyMessage(): string {
    return this.selectedCustomer
      ? 'No sales orders for this customer.'
      : 'Select a customer to see sales orders.';
  }

  get selectedCustomerSubtitle(): string {
    const customer = this.selectedCustomer;
    if (!customer) {
      return 'Select a customer';
    }
    const name = this.displayName(customer) || 'Customer';
    const id = customer.CustomerId;
    return `${name} - CustomerId ${id === null || id === undefined ? 'new' : id}`;
  }

  salesOrderStatusLabel(status: number | null | undefined): string {
    return getSalesOrderStatusLabel(status);
  }

  salesOrderStatusSeverity(status: number | null | undefined):
    'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    return getSalesOrderStatusSeverity(status);
  }

  salesOrderDetailsView(order: SalesOrderHeader | null | undefined): ChildDataView<SalesOrderDetail> | null {
    return this.customerService.getSalesOrderDetailsView(order);
  }

  isSalesOrderExpanded(order: SalesOrderHeader | null | undefined): boolean {
    const id = order?.SalesOrderId;
    return id === null || id === undefined ? false : !!this.expandedSalesOrderKeys[String(id)];
  }

  isSalesOrderDetailLoading(order: SalesOrderHeader | null | undefined): boolean {
    const id = order?.SalesOrderId;
    return id === null || id === undefined ? false : !!this.detailLoading[id];
  }

  salesOrderDetailError(order: SalesOrderHeader | null | undefined): string {
    const id = order?.SalesOrderId;
    return id === null || id === undefined ? '' : this.detailErrors[id] ?? '';
  }

  onSalesOrderExpand(order: SalesOrderHeader | null | undefined): void {
    if (!isSalesOrderHeaderEligible(order)) {
      return;
    }
    const id = order.SalesOrderId;
    const token = this.salesOrderDetailsToken;
    this.expandedSalesOrderKeys = { ...this.expandedSalesOrderKeys, [String(id)]: true };
    this.detailErrors[id] = '';
    this.detailLoading[id] = true;
    this.cdr.markForCheck();
    this.customerService.loadSalesOrderDetails(order)
      .then(() => {
        if (token !== this.salesOrderDetailsToken) {
          return;
        }
        this.detailLoading[id] = false;
        this.detailErrors[id] = '';
        this.cdr.markForCheck();
      })
      .catch(() => {
        if (token !== this.salesOrderDetailsToken) {
          return;
        }
        this.detailLoading[id] = false;
        this.detailErrors[id] = 'Could not load order details.';
        this.cdr.markForCheck();
      });
  }

  onSalesOrderCollapse(order: SalesOrderHeader | null | undefined): void {
    const id = order?.SalesOrderId;
    if (id === null || id === undefined) {
      return;
    }
    const next = { ...this.expandedSalesOrderKeys };
    delete next[String(id)];
    this.expandedSalesOrderKeys = next;
    this.cdr.markForCheck();
  }

  private resetSalesOrderDetailState(): void {
    this.salesOrderDetailsToken++;
    this.customerService.clearSalesOrderDetails();
    if (Object.keys(this.expandedSalesOrderKeys).length === 0 &&
        Object.keys(this.detailLoading).length === 0 &&
        Object.keys(this.detailErrors).length === 0) {
      return;
    }
    this.expandedSalesOrderKeys = {};
    this.detailLoading = {};
    this.detailErrors = {};
    this.cdr.markForCheck();
  }

  onCustomerSelected(customer: Customer): void {
    this.resetSalesOrderDetailState();
    this.selectedCustomer = customer;
    this.customerService.loadSalesOrdersForCustomer(customer).catch(() => undefined);
  }

  /**
   * ArrowUp/ArrowDown move the selection through the customer grid, scroll the focused row into view and
   * refresh the sales-order detail grid (through the debounced selection handler).
   *
   * The native capture listeners are attached outside Angular's zone so auto-repeat keydowns only move
   * DOM focus/scroll without triggering a full change-detection pass. Repeated keys are committed to
   * `selectedCustomer` on keyup (or when focus leaves the grid); single presses still update immediately.
   */
  onCustomerGridKeydown(event: KeyboardEvent): void {
    if (this.handleCustomerGridKeydown(event)) {
      event.preventDefault();
    }
  }

  onCustomerGridKeyup(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    this.commitPendingKeyboardSelection();
  }

  private handleCustomerGridKeydown(event: KeyboardEvent): boolean {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return false;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || this.dialogVisible) {
      return false;
    }
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') {
      return false;
    }
    if (target.closest('input, textarea, select, [contenteditable="true"]')) {
      return false;
    }
    const targetRow = target.closest('tr.p-datatable-selectable-row') as HTMLElement | null;
    if (!targetRow) {
      return false;
    }
    const items = this.customersView.items;
    if (!items || items.length === 0) {
      return false;
    }
    const host = event.currentTarget as HTMLElement | null;
    const rows = host
      ? Array.from(host.querySelectorAll('tr.p-datatable-selectable-row')) as HTMLElement[]
      : [];
    const selected = this.selectedCustomer;
    let currentIndex = rows.indexOf(targetRow);
    if (currentIndex < 0) {
      currentIndex = selected
        ? items.findIndex(item => item === selected || (!!item._key && item._key === selected._key))
        : -1;
    }
    if (currentIndex < 0) {
      currentIndex = rows.indexOf(targetRow);
    }
    let nextIndex: number;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < 0 ? 0 : Math.min(currentIndex + 1, items.length - 1);
    }
    else {
      nextIndex = currentIndex < 0 ? 0 : Math.max(currentIndex - 1, 0);
    }
    const next = items[nextIndex];
    if (!next) {
      return false;
    }
    const alreadySelected = selected === next || (!!selected && !!next._key && selected._key === next._key);
    if (event.repeat) {
      this.pendingKeyboardCustomer = alreadySelected ? null : next;
    }
    else {
      this.pendingKeyboardCustomer = null;
      if (!alreadySelected) {
        this.ngZone.run(() => this.onCustomerSelected(next));
      }
    }
    const row = rows[nextIndex];
    if (row) {
      try {
        if (document.activeElement !== row) {
          row.focus({ preventScroll: true });
        }
      }
      catch {
        if (document.activeElement !== row) {
          row.focus();
        }
      }
      if (typeof row.scrollIntoView === 'function') {
        row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    return true;
  }

  private commitPendingKeyboardSelection(): void {
    const pending = this.pendingKeyboardCustomer;
    if (!pending) {
      return;
    }
    this.pendingKeyboardCustomer = null;
    const selected = this.selectedCustomer;
    if (selected === pending || (!!selected && !!pending._key && selected._key === pending._key)) {
      return;
    }
    this.ngZone.run(() => this.onCustomerSelected(pending));
  }

  onCustomerUnselected(): void {
    this.selectedCustomer = null;
    this.clearSalesOrders();
  }

  private clearSalesOrders(): void {
    this.resetSalesOrderDetailState();
    this.customerService.loadSalesOrdersForCustomer(null).catch(() => undefined);
  }

  private isCustomerInSet(customer: Customer): boolean {
    try {
      return this.customerService.dbSet.getItemByKey(customer._key) === customer;
    }
    catch {
      return false;
    }
  }

  private findCurrentCustomer(customer: Customer): Customer | null {
    try {
      return this.customerService.dbSet.getItemByKey(customer._key) ?? null;
    }
    catch {
      return null;
    }
  }

  private reconcileSelectedCustomerAfterLoad(reloadForSelected: boolean): void {
    const selected = this.selectedCustomer;
    if (!selected) {
      this.clearSalesOrders();
      return;
    }
    let current = selected;
    let inSet = this.isCustomerInSet(selected);
    if (!inSet) {
      // Reloading the page may replace entity instances with new ones keyed by the same id.
      const match = this.findCurrentCustomer(selected);
      if (match) {
        current = match;
        inSet = true;
        if (match !== selected) {
          this.selectedCustomer = match;
          reloadForSelected = true;
        }
      }
    }
    if (inSet && !current._aspect.isDetached) {
      if (reloadForSelected || !isSalesCustomerEligible(current)) {
        this.resetSalesOrderDetailState();
        this.customerService.loadSalesOrdersForCustomer(current).catch(() => undefined);
      }
      return;
    }
    this.selectedCustomer = null;
    this.clearSalesOrders();
  }

  get hasChanges(): boolean {
    return this.changeCount > 0 || this.customerService.isHasChanges;
  }

  get submitLabel(): string {
    return this.changeCount > 0 ? `Submit changes (${this.changeCount})` : 'Submit changes';
  }

  get searchPlaceholder(): string {
    const option = this.searchFields.find(item => item.field === this.searchField);
    return option ? `Search by ${option.label.toLowerCase()}` : 'Search customers';
  }

  displayName(customer: Customer | null | undefined): string {
    if (!customer) {
      return '';
    }
    try {
      return customer.CustomerName.Name || formatCustomerName(customer);
    }
    catch {
      return formatCustomerName(customer);
    }
  }

  statusLabel(customer: Customer): string {
    switch (customer._aspect.status) {
      case 'Added': return 'New';
      case 'Updated': return 'Edited';
      case 'Deleted': return 'Deleted';
      default: return '';
    }
  }

  statusSeverity(customer: Customer): 'success' | 'info' | 'danger' | 'secondary' {
    switch (customer._aspect.status) {
      case 'Added': return 'success';
      case 'Updated': return 'info';
      case 'Deleted': return 'danger';
      default: return 'secondary';
    }
  }

  isDeleted(customer: Customer): boolean {
    return customer._aspect.isDeleted;
  }

  hasRowErrors(customer: Customer): boolean {
    const errs = this.customerService.dbSet.errors.getErrors(customer as any);
    return !!errs && Object.keys(errs).length > 0;
  }

  rowErrorText(customer: Customer): string {
    const errs = this.customerService.dbSet.errors.getErrors(customer as any) as IErrors | undefined;
    if (!errs) {
      return '';
    }
    return Object.keys(errs)
      .map(key => key === '*' || key === '' ? errs[key].join(' ') : `${key}: ${errs[key].join(', ')}`)
      .join('; ');
  }

  get selectedAddresses(): CustomerAddress[] {
    const customer = this.selectedCustomer;
    if (!customer) {
      return [];
    }
    try {
      return customer.CustomerAddress ?? [];
    }
    catch {
      return [];
    }
  }

  addressText(customerAddress: CustomerAddress): string {
    try {
      const address = customerAddress.Address;
      if (!address) {
        return `${customerAddress.AddressType}: Address #${customerAddress.AddressId}`;
      }
      const parts = [
        address.AddressLine1,
        address.AddressLine2,
        address.City,
        address.StateProvince,
        address.PostalCode,
        address.CountryRegion
      ].filter(part => !!part);
      return `${customerAddress.AddressType}: ${parts.join(', ')}`;
    }
    catch {
      return `${customerAddress.AddressType}: Address #${customerAddress.AddressId}`;
    }
  }

  private reloadFirstPage(): void {
    this.pageIndex = 0;
    this.offset = 0;
    this.customerService.load(0, this.pageSize)
      .then(() => this.reconcileSelectedCustomerAfterLoad(false))
      .catch(() => undefined);
  }

  onSearchChange(term: string): void {
    this.searchTerm = term ?? '';
    if (this.hasChanges) {
      return;
    }
    this.searchSubject.next(this.searchTerm);
  }

  onSearchFieldChange(): void {
    if (this.hasChanges) {
      return;
    }
    this.searchField = resolveCustomerSearchField(this.searchField);
    this.customerService.setSearchField(this.searchField);
    if (this.searchTerm.trim()) {
      this.reloadFirstPage();
    }
  }

  clearSearch(): void {
    if (this.hasChanges) {
      return;
    }
    this.searchTerm = '';
    this.customerService.setSearch('');
    this.searchSubject.next('');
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
          this.customerService.reject();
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
    this.customerService.sortChanged(field, order)
      .then(() => this.reconcileSelectedCustomerAfterLoad(false))
      .catch(() => undefined);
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
      this.customerService.load(page, rows)
        .then(() => this.reconcileSelectedCustomerAfterLoad(false))
        .catch(() => undefined);
    };
    if (this.hasChanges) {
      this.confirmDiscard(
        'Changing page discards unsaved changes. Continue?',
        () => {
          this.customerService.reject();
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

  onNewCustomer(): void {
    if (this.isSubmitting) {
      return;
    }
    const item = this.customerService.newCustomer();
    this.editItem = item;
    this.dialogMode = 'create';
    this.dialogVisible = true;
  }

  onEditCustomer(customer: Customer): void {
    if (!customer || customer._aspect.isDeleted || this.isSubmitting) {
      return;
    }
    if (!customer._aspect.isEditing) {
      const started = customer._aspect.beginEdit();
      if (!started && !customer._aspect.isEditing) {
        this.messageService.add({
          severity: 'warn',
          summary: 'Edit',
          detail: 'Another customer is currently being edited.'
        });
        return;
      }
    }
    this.editItem = customer;
    this.dialogMode = 'edit';
    this.dialogVisible = true;
  }

  onRowDoubleClick(customer: Customer): void {
    this.onEditCustomer(customer);
  }

  onDialogSaved(item: Customer): void {
    const name = this.displayName(item) || 'Customer';
    const detail = item._aspect.isNew
      ? `"${name}" was added locally. Submit changes to save it.`
      : `"${name}" was updated locally. Submit changes to save it.`;
    this.messageService.add({ severity: 'info', summary: 'Customer saved locally', detail });
    this.cdr.detectChanges();
  }

  onDialogCancelled(): void {
    this.cdr.detectChanges();
  }

  onDeleteCustomer(customer: Customer): void {
    this.confirmDeleteCustomer(customer, false);
  }

  onDialogDelete(customer: Customer): void {
    this.confirmDeleteCustomer(customer, true);
  }

  private confirmDeleteCustomer(customer: Customer, closeDialog: boolean): void {
    if (!customer || customer._aspect.isDeleted || this.isSubmitting) {
      return;
    }
    const name = this.displayName(customer) || 'this customer';
    this.confirmService.confirm({
      message: `Delete "${name}"?`,
      header: 'Delete customer',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (closeDialog) {
          this.dialogVisible = false;
        }
        if (customer._aspect.isEditing) {
          customer._aspect.cancelEdit();
        }
        const ok = this.customerService.deleteCustomer(customer);
        if (ok) {
          if (this.selectedCustomer === customer) {
            this.resetSalesOrderDetailState();
            this.customerService.loadSalesOrdersForCustomer(customer).catch(() => undefined);
          }
          const detail = customer._aspect.isDetached
            ? 'The new customer was discarded.'
            : 'The customer is marked for deletion. Submit changes to delete it.';
          this.messageService.add({ severity: 'info', summary: 'Customer deleted', detail });
        }
        if (closeDialog) {
          this.cdr.detectChanges();
        }
      }
    });
  }

  onRefresh(): void {
    if (this.hasChanges || this.isSubmitting || this.isBusy) {
      return;
    }
    this.customerService.refreshCurrentPage()
      .then(() => this.reconcileSelectedCustomerAfterLoad(true))
      .catch(() => undefined);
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
        this.customerService.submit()
          .then(() => {
            this.reconcileSelectedCustomerAfterLoad(true);
            this.cdr.detectChanges();
          })
          .catch(() => undefined);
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
        this.customerService.reject();
        this.messageService.add({ severity: 'info', summary: 'Changes discarded' });
        this.reconcileSelectedCustomerAfterLoad(true);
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
