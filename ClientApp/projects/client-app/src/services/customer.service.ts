import { HttpClient } from '@angular/common/http';
import { Injectable, Optional, SkipSelf } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { MessageService } from 'primeng/api';
import { DataQuery, IQueryResult, Utils } from 'jriapp-lib';
import { Customer, DbContext } from '../db/adwDB';

const utils = Utils;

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

  private readonly _changeCountSubject = new BehaviorSubject<number>(0);
  private readonly _isSubmittingSubject = new BehaviorSubject<boolean>(false);
  private readonly _isBusySubject = new BehaviorSubject<boolean>(false);
  private readonly _customersCountSubject = new BehaviorSubject<number>(0);
  private readonly _loadedSubject = new BehaviorSubject<boolean>(false);

  readonly changeCount$: Observable<number> = this._changeCountSubject.asObservable();
  readonly isSubmitting$: Observable<boolean> = this._isSubmittingSubject.asObservable();
  readonly isBusy$: Observable<boolean> = this._isBusySubject.asObservable();
  readonly customersCount$: Observable<number> = this._customersCountSubject.asObservable();
  readonly loaded$: Observable<boolean> = this._loadedSubject.asObservable();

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
      this._bindEvents();
    }).catch(err => {
      this.notifyError(err);
      throw err;
    });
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

  load(pageIndex: number = 0, pageSize?: number): Promise<IQueryResult<Customer>> {
    const size = pageSize ?? this._pageSize;
    this._pageIndex = pageIndex;
    this._pageSize = size;
    const query = this._getOrCreateQuery(size);
    query.isClearPrevData = true;
    query.isPagingEnabled = true;
    query.loadPageCount = 1;
    query.pageSize = size;
    query.pageIndex = pageIndex;
    return query.load();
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
