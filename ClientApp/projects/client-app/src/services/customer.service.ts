import { HttpClient } from '@angular/common/http';
import { Injectable, Optional, SkipSelf } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { MessageService } from 'primeng/api';
import {
  AbortError,
  ChildDataView,
  DataQuery,
  DataView,
  Debounce,
  IQueryResult,
  Utils
} from 'jriapp-lib';
import { Customer, DbContext, SalesOrderDetail, SalesOrderHeader } from '../db/adwDB';
import { item } from '@primeuix/themes/aura/breadcrumb';

const utils = Utils;

export const SALES_ORDERS_LOAD_DEBOUNCE_MS = 300;

export interface IOptions {
  service_url: string;
}

export interface CustomerSearchField {
  label: string;
  field: string;
}

export const CUSTOMER_SEARCH_FIELDS: CustomerSearchField[] = [
  { label: 'Last name', field: 'CustomerName.LastName' },
  { label: 'First name', field: 'CustomerName.FirstName' },
  { label: 'Company', field: 'CompanyName' },
  { label: 'Email', field: 'CustomerName.Contact.EmailAddress' },
  { label: 'Phone', field: 'CustomerName.Contact.Phone' }
];

export const DEFAULT_CUSTOMER_SEARCH_FIELD = 'CustomerName.LastName';

export interface CustomerSortCriterion {
  field: string;
  order: 'ASC' | 'DESC';
}

export function formatCustomerName(item: Customer | null | undefined): string {
  if (!item) {
    return '';
  }
  try {
    const name = item.CustomerName;
    return [name.FirstName, name.MiddleName, name.LastName]
      .map(part => (part ?? '').trim())
      .filter(part => part.length > 0)
      .join(' ');
  }
  catch {
    return '';
  }
}

export function resolveCustomerSearchField(field: string | null | undefined): string {
  const found = CUSTOMER_SEARCH_FIELDS.find(item => item.field === field);
  return found ? found.field : DEFAULT_CUSTOMER_SEARCH_FIELD;
}

/**
 * New customers need valid values for the hidden non-nullable PasswordHash/PasswordSalt fields
 * so client-side endEdit validation succeeds; CustomerDM.Insert replaces them server-side.
 */
export function setNewCustomerDefaults(item: Customer): Customer {
  item.PasswordHash = 'client-generated';
  item.PasswordSalt = 'client';
  return item;
}

export const SALES_ORDER_STATUS_LABELS: { [status: number]: string } = {
  1: 'In process',
  2: 'Approved',
  3: 'Backordered',
  4: 'Rejected',
  5: 'Shipped'
};

export function getSalesOrderStatusLabel(status: number | null | undefined): string {
  if (status === null || status === undefined) {
    return '-';
  }
  return SALES_ORDER_STATUS_LABELS[status] ?? String(status);
}

export function getSalesOrderStatusSeverity(status: number | null | undefined):
  'success' | 'info' | 'warn' | 'danger' | 'secondary' {
  switch (status) {
    case 1: return 'info';
    case 2: return 'success';
    case 3: return 'warn';
    case 4: return 'danger';
    case 5: return 'success';
    default: return 'secondary';
  }
}

function salesOrderTime(value: Date | null | undefined): number {
  return value instanceof Date && Number.isFinite(value.getTime()) ? value.getTime() : 0;
}

/** Orders by OrderDate DESC, then SalesOrderId DESC (deterministic for ChildDataView). */
export function compareSalesOrderHeaders(a: SalesOrderHeader, b: SalesOrderHeader): number {
  const dateDiff = salesOrderTime(b.OrderDate) - salesOrderTime(a.OrderDate);
  if (dateDiff !== 0) {
    return dateDiff;
  }
  return (b.SalesOrderId ?? 0) - (a.SalesOrderId ?? 0);
}

export function isSalesCustomerEligible(customer: Customer | null | undefined): customer is Customer {
  if (!customer) {
    return false;
  }
  const aspect = customer._aspect;
  return !!aspect && !aspect.isDetached && !aspect.isDeleted && !aspect.isNew &&
    customer.CustomerId !== null && customer.CustomerId !== undefined;
}

export function isSalesOrderHeaderEligible(header: SalesOrderHeader | null | undefined): header is SalesOrderHeader {
  if (!header) {
    return false;
  }
  const aspect = header._aspect;
  return !!aspect && !aspect.isDetached && !aspect.isDeleted && !aspect.isNew &&
    header.SalesOrderId !== null && header.SalesOrderId !== undefined;
}

/** Orders details by SalesOrderDetailId ascending (deterministic for ChildDataView). */
export function compareSalesOrderDetails(a: SalesOrderDetail, b: SalesOrderDetail): number {
  return (a.SalesOrderDetailId ?? 0) - (b.SalesOrderDetailId ?? 0);
}

export function getCustomerSortCriteria(field: string, order: number): CustomerSortCriterion[] {
  const direction: 'ASC' | 'DESC' = order > 0 ? 'ASC' : 'DESC';
  switch (field) {
    case 'Name':
      return [
        { field: 'CustomerName.LastName', order: direction },
        { field: 'CustomerName.FirstName', order: direction }
      ];
    case 'CustomerId':
    case 'CompanyName':
    case 'AddressCount':
    case 'ModifiedDate':
    case 'CustomerName.Contact.EmailAddress':
    case 'CustomerName.Contact.Phone':
      return [{ field, order: direction }];
    default:
      return [
        { field: 'CustomerName.LastName', order: direction },
        { field: 'CustomerName.FirstName', order: direction }
      ];
  }
}

@Injectable({
  providedIn: 'root',
})
export class CustomerService {
  private _dbContext: DbContext;
  private _uniqueID: string;
  private _initPromise: Promise<void>;
  private _pageIndex = 0;
  private _pageSize = 50;
  private _sort: { field: string; order: number } | null = null;
  private _searchTerm = '';
  private _searchField = DEFAULT_CUSTOMER_SEARCH_FIELD;
  private _query: DataQuery<Customer> | null = null;
  private _queryKey = '';
  private _customersView: DataView<Customer> | null = null;
  private _salesOrdersView: ChildDataView<SalesOrderHeader> | null = null;
  private _salesOrdersDebounce: Debounce | null = null;
  private _salesOrdersQuery: DataQuery<SalesOrderHeader> | null = null;
  private _salesOrdersRequestId = 0;
  private _salesOrdersPending = false;
  private _salesOrderDetailsViews = new Map<number, ChildDataView<SalesOrderDetail>>();
  private _salesOrderDetailsRequests = new Map<number, Promise<IQueryResult<SalesOrderDetail> | null>>();
  private _salesOrderDetailsLoaded = new Set<number>();
  private _salesOrderDetailsGeneration = 0;

  private readonly _changeCountSubject = new BehaviorSubject<number>(0);
  private readonly _isSubmittingSubject = new BehaviorSubject<boolean>(false);
  private readonly _isBusySubject = new BehaviorSubject<boolean>(false);
  private readonly _customersCountSubject = new BehaviorSubject<number>(0);
  private readonly _loadedSubject = new BehaviorSubject<boolean>(false);
  private readonly _salesOrdersLoadingSubject = new BehaviorSubject<boolean>(false);
  private readonly _salesOrdersCountSubject = new BehaviorSubject<number>(0);

  readonly changeCount$: Observable<number> = this._changeCountSubject.asObservable();
  readonly isSubmitting$: Observable<boolean> = this._isSubmittingSubject.asObservable();
  readonly isBusy$: Observable<boolean> = this._isBusySubject.asObservable();
  readonly customersCount$: Observable<number> = this._customersCountSubject.asObservable();
  readonly loaded$: Observable<boolean> = this._loadedSubject.asObservable();
  readonly salesOrdersLoading$: Observable<boolean> = this._salesOrdersLoadingSubject.asObservable();
  readonly salesOrdersCount$: Observable<number> = this._salesOrdersCountSubject.asObservable();

  constructor(
    @Optional() @SkipSelf() existingService: CustomerService,
    private readonly http: HttpClient,
    private readonly messageService: MessageService
  ) {
    if (existingService) {
      throw Error(
        'The service has already been provided in the app. Avoid providing it again in child modules'
      );
    }

    const self = this, options: IOptions = { service_url: '/api/demo' };
    this._uniqueID = utils.core.getNewID('customers');
    this._dbContext = new DbContext();

    this._initPromise = this._dbContext.initialize({
      serviceUrl: options.service_url,
      http: http
    }).then(() => {
      this.dbSet.defineCustomerName_NameField(item => formatCustomerName(item));
      
      this._dbContext.dbSets.SalesOrderDetail.defineProductNameField((item) => {
          //const product = this.productsDbSet.findEntity(item.ProductId);
          const product = item.Product;
          return product?.Name ?? "";
      });
      this._initViews();
      this._bindEvents();
    }).catch(err => {
      this.notifyError(err);
      throw err;
    });
  }

  private _initViews(): void {
    this._customersView = new DataView<Customer>({
      dataSource: this.dbSet,
      refreshTimeout: 0
    });
    this._salesOrdersView = new ChildDataView<SalesOrderHeader>({
      association: this._dbContext.associations.getSalesOrderHeader_Customer(),
      fn_sort: compareSalesOrderHeaders,
      refreshTimeout: 0,
      explicitRefresh: true
    });
    this._salesOrdersView.addOnViewRefreshed(() => {
      this._salesOrdersCountSubject.next(this._salesOrdersView ? this._salesOrdersView.count : 0);
    });
    this._salesOrdersDebounce = new Debounce(SALES_ORDERS_LOAD_DEBOUNCE_MS);
  }

  private _bindEvents(): void {
    const ctx = this._dbContext;
    const dbSet = this.dbSet;

    ctx.addOnError(args => {
      this.notifyError(args.error);
    }, this.uniqueID);

    ctx.addOnSubmitError(args => {
      args.isHandled = true;
      this.notifyError(args.error);
    }, this.uniqueID);

    ctx.addOnSubmitted(() => {
      this.messageService.add({
        severity: 'success',
        summary: 'Saved',
        detail: 'Changes were saved.'
      });
    }, this.uniqueID);

    ctx.objEvents.onProp('isHasChanges', () => this._refreshChangeCount(), this.uniqueID);
    ctx.objEvents.onProp('isSubmiting', () => {
      this._isSubmittingSubject.next(ctx.isSubmiting);
      this._notifyBusy();
    }, this.uniqueID);

    dbSet.objEvents.onProp('isLoading', () => this._notifyBusy(), this.uniqueID);
    dbSet.addOnTotalCountChanged(() => this._customersCountSubject.next(dbSet.totalCount), this.uniqueID);
    dbSet.addOnStatusChanged(() => this._refreshChangeCount(), this.uniqueID);
    dbSet.addOnCollChanged(() => {
      this._refreshChangeCount();
      this._customersCountSubject.next(dbSet.totalCount);
    }, this.uniqueID);
    dbSet.addOnLoaded(() => {
      this._refreshChangeCount();
      this._customersCountSubject.next(dbSet.totalCount);
      this._loadedSubject.next(true);
    }, this.uniqueID);
  }

  private _refreshChangeCount(): void {
    let count = 0;
    try {
      count = this.dbSet._getInternal().getChanges().length;
    }
    catch {
      count = 0;
    }
    if (this._changeCountSubject.value !== count) {
      this._changeCountSubject.next(count);
    }
  }

  private _notifyBusy(): void {
    const busy = this.isBusy;
    if (this._isBusySubject.value !== busy) {
      this._isBusySubject.next(busy);
    }
  }

  private _errorText(error: unknown): string {
    if (error instanceof Error) {
      return error.message || error.name;
    }
    if (error && typeof error === 'object' && 'message' in error) {
      return String((error as { message: unknown }).message);
    }
    return String(error);
  }

  private notifyError(error: unknown): void {
    this.messageService.add({
      severity: 'error',
      summary: 'Operation failed',
      detail: this._errorText(error),
      life: 8000
    });
  }

  private _queryKeyFor(pageSize: number): string {
    return JSON.stringify({
      sort: this._sort,
      searchTerm: this._searchTerm,
      searchField: this._searchField,
      includeNav: true,
      pageSize
    });
  }

  private _getOrCreateQuery(pageSize: number): DataQuery<Customer> {
    const key = this._queryKeyFor(pageSize);
    if (this._query && this._queryKey === key && !this._query.getIsStateDirty()) {
      return this._query;
    }
    const query = this.dbSet.createReadCustomerQuery({ includeNav: true });
    if (this._sort) {
      const criteria = getCustomerSortCriteria(this._sort.field, this._sort.order);
      criteria.forEach((criterion, index) => {
        if (index === 0) {
          query.orderBy(criterion.field, criterion.order);
        }
        else {
          query.thenBy(criterion.field, criterion.order);
        }
      });
    }
    else {
      query
        .orderBy('CustomerName.LastName', 'ASC')
        .thenBy('CustomerName.FirstName', 'ASC');
    }
    if (this._searchTerm) {
      query.where(this._searchField, 'Contains', this._searchTerm);
    }
    this._query = query;
    this._queryKey = key;
    return query;
  }

  async load(pageIndex: number = 0, pageSize?: number): Promise<IQueryResult<Customer>> {
    const size = pageSize ?? this._pageSize;
    this._pageIndex = pageIndex;
    this._pageSize = size;
    const query = this._getOrCreateQuery(size);
    query.isClearPrevData = true;
    query.isPagingEnabled = true;
    query.loadPageCount = 1;
    query.pageSize = size;
    query.pageIndex = pageIndex;
    const result = await query.load();
    if (this._customersView) {
      this._customersView.refreshSync();
    }
    return result;
  }

  private _setSalesParent(customer: Customer | null): void {
    const view = this._salesOrdersView;
    if (!view) {
      return;
    }
    if (view.parentItem === customer) {
      return;
    }
    view.parentItem = customer;
  }

  private _setSalesOrdersLoading(value: boolean): void {
    if (this._salesOrdersLoadingSubject.value !== value) {
      this._salesOrdersLoadingSubject.next(value);
    }
  }

  private _setSalesOrdersCount(value: number): void {
    if (this._salesOrdersCountSubject.value !== value) {
      this._salesOrdersCountSubject.next(value);
    }
  }

  private _clearSalesOrders(): void {
    this._salesOrdersPending = false;
    this._salesOrdersDebounce?.cancel();
    const query = this._salesOrdersQuery;
    this._salesOrdersQuery = null;
    if (query) {
      try {
        query.dispose();
      }
      catch {
        // ignore disposal of an already disposed query
      }
    }
    try {
      this._dbContext.dbSets.SalesOrderHeader.clear();
    }
    catch {
      // the set may not be initialized yet
    }
    this.clearSalesOrderDetails();
    this._setSalesOrdersCount(0);
  }

  /** Returns a cached ChildDataView over the details of a live sales-order header. */
  getSalesOrderDetailsView(header: SalesOrderHeader | null | undefined): ChildDataView<SalesOrderDetail> | null {
    if (!isSalesOrderHeaderEligible(header)) {
      return null;
    }
    const id = header.SalesOrderId;
    const existing = this._salesOrderDetailsViews.get(id);
    if (existing) {
      try {
        if (existing.parentItem !== header) {
          existing.parentItem = header;
        }
      }
      catch {
        return null;
      }
      return existing;
    }
    try {
      const view = new ChildDataView<SalesOrderDetail>({
        association: this._dbContext.associations.getSalesOrderDetail_SalesOrder(),
        fn_sort: compareSalesOrderDetails,
        refreshTimeout: 0,
        explicitRefresh: true
      });
      view.parentItem = header;
      this._salesOrderDetailsViews.set(id, view);
      return view;
    }
    catch {
      return null;
    }
  }

  /**
   * Loads the SalesOrderDetail rows for one sales-order header from the backend and projects them through
   * its cached ChildDataView. Details already loaded for the current customer stay cached until cleared;
   * concurrent requests for the same order share one promise.
   */
  async loadSalesOrderDetails(header: SalesOrderHeader | null | undefined): Promise<IQueryResult<SalesOrderDetail> | null> {
    if (!isSalesOrderHeaderEligible(header)) {
      return null;
    }
    const id = header.SalesOrderId;
    const existingRequest = this._salesOrderDetailsRequests.get(id);
    if (existingRequest) {
      return existingRequest;
    }
    if (this._salesOrderDetailsLoaded.has(id) && this._salesOrderDetailsViews.has(id)) {
      const view = this.getSalesOrderDetailsView(header);
      if (view) {
        view.refreshSync();
      }
      return null;
    }
    const generation = this._salesOrderDetailsGeneration;
    const view = this.getSalesOrderDetailsView(header);
    if (!view) {
      return null;
    }
    const request = this._loadSalesOrderDetailsNow(id, generation);
    this._salesOrderDetailsRequests.set(id, request);
    try {
      return await request;
    }
    finally {
      if (this._salesOrderDetailsRequests.get(id) === request) {
        this._salesOrderDetailsRequests.delete(id);
      }
    }
  }

  private async _loadSalesOrderDetailsNow(id: number, generation: number): Promise<IQueryResult<SalesOrderDetail> | null> {
    try {
      const detailDbSet = this._dbContext.dbSets.SalesOrderDetail;
      const query = detailDbSet.createReadSalesOrderDetailQuery();
      query.isClearPrevData = false;
      query.isPagingEnabled = false;
      query.isIncludeTotalCount = false;
      query.pageIndex = -1;
      query.where('SalesOrderId', 'Equals', id);
      query.orderBy('SalesOrderDetailId', 'ASC');
      const result = await query.load();
      if (generation !== this._salesOrderDetailsGeneration) {
        return null;
      }
      this._salesOrderDetailsLoaded.add(id);
      const view = this._salesOrderDetailsViews.get(id);
      if (view) {
        view.refreshSync();
      }
      return result;
    }
    catch (err) {
      if (generation !== this._salesOrderDetailsGeneration || err instanceof AbortError ||
          (err as { name?: string } | null)?.name === 'AbortError') {
        return null;
      }
      throw err;
    }
  }

  /** Clears cached detail views/rows and invalidates pending detail requests. */
  clearSalesOrderDetails(): void {
    this._salesOrderDetailsGeneration++;
    if (this._salesOrderDetailsViews.size === 0 &&
        this._salesOrderDetailsRequests.size === 0 &&
        this._salesOrderDetailsLoaded.size === 0) {
      return;
    }
    for (const view of this._salesOrderDetailsViews.values()) {
      try {
        view.dispose();
      }
      catch {
        // ignore disposal of an already disposed view
      }
    }
    this._salesOrderDetailsViews.clear();
    this._salesOrderDetailsRequests.clear();
    this._salesOrderDetailsLoaded.clear();
    try {
      this._dbContext.dbSets.SalesOrderDetail.clear();
    }
    catch {
      // the set may not be initialized yet
    }
  }

  /**
   * Schedules loading of the sales-order headers for the selected customer through the 300 ms Debounce.
   * Rapid selection changes while scrolling the customer grid coalesce to the latest customer only.
   * Passing null/ineligible customers cancels any pending load and clears the detail view immediately.
   */
  async loadSalesOrdersForCustomer(customer: Customer | null): Promise<IQueryResult<SalesOrderHeader> | null> {
    const requestId = ++this._salesOrdersRequestId;
    const view = this._salesOrdersView;
    if (!view) {
      return null;
    }
    if (!isSalesCustomerEligible(customer)) {
      this._setSalesOrdersLoading(false);
      this._setSalesOrdersCount(0);
      try {
        this._setSalesParent(null);
      }
      catch {
        // parent is already gone/invalid
      }
      this._clearSalesOrders();
      return null;
    }

    const debounce = this._salesOrdersDebounce;
    if (!debounce) {
      return null;
    }

    // Only the first selection in a debounce burst updates the parent/view, clears cached details and
    // flips the loading state; rapid keyboard scrolling only resets the debounce timer afterwards.
    if (!this._salesOrdersPending) {
      try {
        this._setSalesParent(customer);
      }
      catch {
        this._setSalesOrdersLoading(false);
        this._setSalesOrdersCount(0);
        this._setSalesParentSafe(null);
        this._clearSalesOrders();
        return null;
      }
      this.clearSalesOrderDetails();
      this._setSalesOrdersLoading(true);
      this._setSalesOrdersCount(0);
      this._salesOrdersPending = true;
    }

    const result = await debounce.enque(async () => {
      if (requestId !== this._salesOrdersRequestId) {
        return null;
      }
      this._salesOrdersPending = false;
      try {
        this._setSalesParent(customer);
      }
      catch {
        this._setSalesOrdersLoading(false);
        this._setSalesOrdersCount(0);
        this._setSalesParentSafe(null);
        this._clearSalesOrders();
        return null;
      }
      return this._loadSalesOrdersNow(customer, requestId);
    });
    return requestId === this._salesOrdersRequestId ? (result ?? null) : null;
  }

  private async _loadSalesOrdersNow(customer: Customer, requestId: number): Promise<IQueryResult<SalesOrderHeader> | null> {
    try {
      const salesDbSet = this._dbContext.dbSets.SalesOrderHeader;
      const query = salesDbSet.createReadSalesOrderHeaderQuery();
      query.isClearPrevData = true;
      query.isPagingEnabled = false;
      query.isIncludeTotalCount = false;
      query.pageIndex = -1;
      query.where('CustomerId', 'Equals', customer.CustomerId);
      query.orderBy('OrderDate', 'DESC').thenBy('SalesOrderId', 'DESC');
      this._salesOrdersQuery = query;
      const result = await query.load();
      if (requestId !== this._salesOrdersRequestId) {
        return null;
      }
      this._salesOrdersView?.refreshSync();
      this._setSalesOrdersCount(this._salesOrdersView ? this._salesOrdersView.count : 0);
      return result;
    }
    catch (err) {
      if (requestId !== this._salesOrdersRequestId || err instanceof AbortError ||
          (err as { name?: string } | null)?.name === 'AbortError') {
        return null;
      }
      throw err;
    }
    finally {
      if (requestId === this._salesOrdersRequestId) {
        this._setSalesOrdersLoading(false);
      }
    }
  }

  private _setSalesParentSafe(customer: Customer | null): void {
    try {
      this._setSalesParent(customer);
    }
    catch {
      // ignore invalid parent cleanup
    }
  }

  sortChanged(field: string, order: number): Promise<IQueryResult<Customer>> {
    this._sort = field ? { field, order } : null;
    this._pageIndex = 0;
    return this.load(0, this._pageSize);
  }

  refreshCurrentPage(): Promise<IQueryResult<Customer>> {
    return this.load(this._pageIndex, this._pageSize);
  }

  setSearch(term: string): void {
    this._searchTerm = (term ?? '').trim();
  }

  setSearchField(field: string | null | undefined): string {
    this._searchField = resolveCustomerSearchField(field);
    return this._searchField;
  }

  clearCustomerFilters(): void {
    this._searchTerm = '';
    this._searchField = DEFAULT_CUSTOMER_SEARCH_FIELD;
  }

  newCustomer(): Customer {
    return setNewCustomerDefaults(this.dbSet.addNew() as Customer);
  }

  deleteCustomer(item: Customer): boolean {
    return item._aspect.deleteItem();
  }

  submit(): Promise<void> {
    return this._dbContext.submitChanges();
  }

  reject(): void {
    this._dbContext.rejectChanges();
  }

  get initPromise(): Promise<void> {
    return this._initPromise;
  }
  get dbContext(): DbContext { return this._dbContext; }
  get dbSet() { return this._dbContext.dbSets.Customer; }
  get customersView(): DataView<Customer> {
    if (!this._customersView) {
      throw new Error('CustomerService is not initialized');
    }
    return this._customersView;
  }
  get salesOrdersView(): ChildDataView<SalesOrderHeader> {
    if (!this._salesOrdersView) {
      throw new Error('CustomerService is not initialized');
    }
    return this._salesOrdersView;
  }
  get salesOrdersDbSet() { return this._dbContext.dbSets.SalesOrderHeader; }
  get salesOrderDetailsDbSet() { return this._dbContext.dbSets.SalesOrderDetail; }
  get salesOrdersCount(): number {
    return this._salesOrdersCountSubject.value;
  }
  get productsDbSet() { return this._dbContext.dbSets.Product; }
  get currentItem(): Customer | null {
    return this.dbSet.currentItem;
  }
  get isHasChanges(): boolean {
    return this._dbContext.isHasChanges;
  }
  get isSubmitting(): boolean {
    return this._dbContext.isSubmiting;
  }
  get isBusy(): boolean {
    return this.dbSet.isLoading || this._dbContext.isBusy;
  }
  get totalCount(): number {
    return this.dbSet.totalCount;
  }
  get pageSize(): number {
    return this._pageSize;
  }
  get searchField(): string {
    return this._searchField;
  }
  get searchTerm(): string {
    return this._searchTerm;
  }
  get uniqueID(): string {
    return this._uniqueID;
  }
}
