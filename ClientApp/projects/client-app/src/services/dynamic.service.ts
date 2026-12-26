import { HttpClient } from '@angular/common/http';
import { Injectable, Optional, SkipSelf } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { MessageService } from 'primeng/api';
import {
  AbortError,
  ChildDataView,
  DataQuery,
  DbContext,
  DbSet,
  IEntityItem,
  IFieldInfo,
  IQueryResult,
  Utils
} from 'jriapp-lib';

const utils = Utils;

/** Concrete context using the framework's default untyped DbSets; rows are created from runtime metadata. */
class DynamicDbContext extends DbContext { }

export const DYNAMIC_SERVICE_URL = '/api/dynamic';
export const DYNAMIC_DBSET_NAME = 'DynamicItem';
export const DYNAMIC_DETAIL_DBSET_NAME = 'DynamicItemDetail';
export const DYNAMIC_QUERY_NAME = 'ReadDynamicItems';
export const DYNAMIC_DETAIL_QUERY_NAME = 'ReadDynamicItemDetails';
export const DYNAMIC_DETAIL_ASSOCIATION_NAME = 'DynamicItemDetail_DynamicItem';
export const DYNAMIC_SYSTEM_FIELDS = ['Id', 'ModifiedDate'];
export const DYNAMIC_DATA_TYPES = ['String', 'Integer', 'Decimal', 'Bool', 'Date', 'DateTime'];

/** Runtime-created entity item: fields are exposed as accessors by metadata field name. */
export type DynamicRecord = IEntityItem & { [fieldName: string]: any };

/** Returns the numeric Id of a dynamic record, or null when it has no usable numeric key yet. */
export function getDynamicId(item: any): number | null {
  const raw = item?.Id;
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const id = Number(raw);
  return Number.isFinite(id) ? id : null;
}

/** A dynamic parent row can own detail rows only after it has a persisted numeric Id and is live. */
export function isDynamicParentEligible(parent: DynamicRecord | null | undefined): parent is DynamicRecord {
  if (!parent) {
    return false;
  }
  const aspect = parent._aspect;
  if (!aspect || aspect.isDetached || aspect.isDeleted || aspect.isNew) {
    return false;
  }
  return getDynamicId(parent) !== null;
}

/** Orders detail rows by Id ascending (deterministic for ChildDataView). */
export function compareDynamicDetails(a: IEntityItem, b: IEntityItem): number {
  return (getDynamicId(a) ?? 0) - (getDynamicId(b) ?? 0);
}

/** Client-calculated StockValue = Quantity * Price (null/invalid values contribute 0). */
export function getItemStockValue(item: any): number {
  const quantity = Number(item?.Quantity ?? 0);
  const price = Number(item?.Price ?? 0);
  return Number.isFinite(quantity) && Number.isFinite(price) ? quantity * price : 0;
}

/** Client-calculated LineTotal = Quantity * UnitPrice (null/invalid values contribute 0). */
export function getDetailLineTotal(item: any): number {
  const quantity = Number(item?.Quantity ?? 0);
  const unitPrice = Number(item?.UnitPrice ?? 0);
  return Number.isFinite(quantity) && Number.isFinite(unitPrice) ? quantity * unitPrice : 0;
}

/** Server filter/sort accepts stored fields and ServerCalculated fields; Calculated/Navigation are client-only. */
export function isSortableField(field: IFieldInfo | null | undefined): boolean {
  return !!field && (field.fieldType === 'None' || field.fieldType === 'ServerCalculated');
}

/** True for navigation fields, which are object/array references rather than scalar grid cells. */
export function isNavigationField(field: IFieldInfo | null | undefined): boolean {
  return !!field && field.fieldType === 'Navigation';
}

/** True for client-calculated read-only fields. */
export function isCalculatedField(field: IFieldInfo | null | undefined): boolean {
  return !!field && field.fieldType === 'Calculated';
}

/** Metadata fields rendered as scalar grid columns (navigation fields are shown by dedicated UI). */
export function getDisplayFields(fields: IFieldInfo[] | null | undefined): IFieldInfo[] {
  return (fields ?? []).filter(field => !isNavigationField(field));
}

const DYNAMIC_CALCULATED_GETTERS: {
  [setName: string]: { [fieldName: string]: (item: any) => any };
} = {
  [DYNAMIC_DBSET_NAME]: {
    StockValue: getItemStockValue
  },
  [DYNAMIC_DETAIL_DBSET_NAME]: {
    LineTotal: getDetailLineTotal
  }
};

/** Wire shape expected by the server's AddField invoke method (PascalCase, case-sensitive serializer). */
export interface DynamicFieldDef {
  Name: string;
  DataType: string;
  IsNullable: boolean;
  MaxLength: number;
  Range: string;
  Regex: string;
}

export interface DynamicFieldDefInput {
  name: string;
  dataType: string;
  isNullable: boolean;
  maxLength: number | null;
  range: string;
  regex: string;
}

export function getErrorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

export function isSystemField(field: IFieldInfo | null | undefined): boolean {
  if (!field) {
    return false;
  }
  return DYNAMIC_SYSTEM_FIELDS.includes(field.fieldName) || !!field.isAutoGenerated || !!field.isReadOnly;
}

export function getEditableFields(fields: IFieldInfo[] | null | undefined): IFieldInfo[] {
  return (fields ?? []).filter(field =>
    !field.isReadOnly && !field.isAutoGenerated && field.fieldType === 'None');
}

export function getSearchableFields(fields: IFieldInfo[] | null | undefined): IFieldInfo[] {
  return getEditableFields(fields).filter(field => field.dataType === 'String');
}

export function getPrimaryKeyField(fields: IFieldInfo[] | null | undefined): string {
  const pk = (fields ?? []).find(field => field.isPrimaryKey > 0);
  return pk ? pk.fieldName : 'Id';
}

export function getFieldDefaults(fields: IFieldInfo[] | null | undefined): { [fieldName: string]: any } {
  const defaults: { [fieldName: string]: any } = {};
  for (const field of getEditableFields(fields)) {
    if (field.isNullable) {
      continue;
    }
    switch (field.dataType) {
      case 'Bool':
        defaults[field.fieldName] = false;
        break;
      case 'Integer':
      case 'Decimal':
      case 'Float':
        defaults[field.fieldName] = 0;
        break;
      case 'Date':
      case 'DateTime':
        defaults[field.fieldName] = new Date();
        break;
      default:
        // Required strings stay empty so the user has to fill them in.
        break;
    }
  }
  return defaults;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

export function toDateInputValue(value: any): string {
  if (!isValidDate(value)) {
    if (typeof value === 'string' && value.length >= 10) {
      return value.slice(0, 10);
    }
    return '';
  }
  return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
}

export function fromDateInputValue(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) {
    return null;
  }
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(date.getTime()) ? date : null;
}

export function toDateTimeInputValue(value: any): string {
  if (!isValidDate(value)) {
    if (typeof value === 'string') {
      return value.slice(0, 16);
    }
    return '';
  }
  return `${toDateInputValue(value)}T${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
}

export function fromDateTimeInputValue(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!match) {
    return null;
  }
  const date = new Date(
    Number(match[1]), Number(match[2]) - 1, Number(match[3]),
    Number(match[4]), Number(match[5]), Number(match[6] ?? '0'));
  return Number.isFinite(date.getTime()) ? date : null;
}

export function toControlValue(value: any, dataType: string): any {
  switch (dataType) {
    case 'Bool':
      return !!value;
    case 'Date':
      return toDateInputValue(value);
    case 'DateTime':
      return toDateTimeInputValue(value);
    case 'Integer':
    case 'Decimal':
    case 'Float':
      return value ?? null;
    default:
      return value ?? null;
  }
}

export function parseDynamicInput(value: any, dataType: string): any {
  if (value === null || value === undefined) {
    return null;
  }
  switch (dataType) {
    case 'Bool':
      return !!value;
    case 'Integer':
    case 'Decimal':
    case 'Float': {
      if (value === '') {
        return null;
      }
      const num = Number(value);
      return Number.isFinite(num) ? num : null;
    }
    case 'Date':
      return fromDateInputValue(String(value));
    case 'DateTime':
      return fromDateTimeInputValue(String(value));
    case 'String':
      return String(value);
    default:
      return value;
  }
}

function formatDateValue(value: Date, withTime: boolean): string {
  const date = `${pad2(value.getDate())}.${pad2(value.getMonth() + 1)}.${value.getFullYear()}`;
  return withTime ? `${date} ${pad2(value.getHours())}:${pad2(value.getMinutes())}` : date;
}

export function formatDynamicValue(value: any, dataType: string): string {
  if (value === null || value === undefined || value === '') {
    return '-';
  }
  switch (dataType) {
    case 'Bool':
      return value ? 'Yes' : 'No';
    case 'Date':
      return isValidDate(value) ? formatDateValue(value, false) : String(value);
    case 'DateTime':
      return isValidDate(value) ? formatDateValue(value, true) : String(value);
    case 'Decimal':
      return Number.isFinite(Number(value)) ? Number(value).toFixed(2) : String(value);
    case 'Integer':
    case 'Float':
      return Number.isFinite(Number(value)) ? String(Number(value)) : String(value);
    default:
      return String(value);
  }
}

export function validateFieldDef(def: DynamicFieldDefInput, existingFields: IFieldInfo[] | null | undefined): string[] {
  const errors: string[] = [];
  const name = (def.name ?? '').trim();
  if (!name) {
    errors.push('Field name is required.');
  }
  else if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
    errors.push('Field name must start with a letter and contain only letters, digits and underscore.');
  }
  else if (DYNAMIC_SYSTEM_FIELDS.some(f => f.toLowerCase() === name.toLowerCase())) {
    errors.push(`'${name}' is reserved for a system field.`);
  }
  else if ((existingFields ?? []).some(f => f.fieldName.toLowerCase() === name.toLowerCase())) {
    errors.push(`A field named '${name}' already exists.`);
  }

  const dataType = (def.dataType ?? '').trim();
  if (!DYNAMIC_DATA_TYPES.includes(dataType)) {
    errors.push(`Unsupported data type '${def.dataType}'.`);
  }

  if (dataType === 'String' && def.maxLength !== null && def.maxLength !== undefined) {
    const maxLength = Number(def.maxLength);
    if (!Number.isInteger(maxLength) || (maxLength !== 0 && maxLength !== -1 && maxLength < 1)) {
      errors.push('Max length must be a positive whole number, or empty for unlimited.');
    }
  }

  const range = (def.range ?? '').trim();
  if (range) {
    if (dataType === 'String' || dataType === 'Bool') {
      errors.push('Range is only supported for numeric and date fields.');
    }
    else {
      const parts = range.split(',');
      if (parts.length !== 2) {
        errors.push("Range must have the form 'min,max' (either bound may be empty).");
      }
      else if (dataType === 'Date' || dataType === 'DateTime') {
        for (const part of parts.map(p => p.trim()).filter(p => p.length > 0)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(part)) {
            errors.push('Date range bounds must use the yyyy-MM-dd format.');
            break;
          }
        }
      }
      else {
        for (const part of parts.map(p => p.trim()).filter(p => p.length > 0)) {
          if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(part)) {
            errors.push('Numeric range bounds must be valid numbers.');
            break;
          }
        }
      }
    }
  }

  const regex = (def.regex ?? '').trim();
  if (regex) {
    if (dataType !== 'String') {
      errors.push('Regex is only supported for String fields.');
    }
    else {
      try {
        // tslint:disable-next-line:no-unused-expression
        new RegExp(regex);
      }
      catch {
        errors.push('Invalid regular expression.');
      }
    }
  }

  return errors;
}

@Injectable({
  providedIn: 'root',
})
export class DynamicService {
  private _dbContext!: DbContext;
  private _dbSet!: DbSet;
  private _detailDbSet!: DbSet;
  private _detailFields: IFieldInfo[] = [];
  private readonly _uniqueID: string;
  private _initPromise: Promise<void>;
  private _reinitializing = false;

  private _detailViews = new Map<number, ChildDataView<IEntityItem>>();
  private _detailRequests = new Map<number, Promise<IQueryResult<IEntityItem> | null>>();
  private _detailLoaded = new Set<number>();
  private _detailGeneration = 0;

  private _pageIndex = 0;
  private _pageSize = 50;
  private _sort: { field: string; order: number } | null = null;
  private _searchTerm = '';
  private _searchField = '';
  private _query: DataQuery | null = null;
  private _queryKey = '';

  private readonly _changeCountSubject = new BehaviorSubject<number>(0);
  private readonly _isSubmittingSubject = new BehaviorSubject<boolean>(false);
  private readonly _isBusySubject = new BehaviorSubject<boolean>(false);
  private readonly _totalCountSubject = new BehaviorSubject<number>(0);
  private readonly _loadedSubject = new BehaviorSubject<boolean>(false);

  readonly changeCount$: Observable<number> = this._changeCountSubject.asObservable();
  readonly isSubmitting$: Observable<boolean> = this._isSubmittingSubject.asObservable();
  readonly isBusy$: Observable<boolean> = this._isBusySubject.asObservable();
  readonly totalCount$: Observable<number> = this._totalCountSubject.asObservable();
  readonly loaded$: Observable<boolean> = this._loadedSubject.asObservable();

  constructor(
    @Optional() @SkipSelf() existingService: DynamicService,
    private readonly http: HttpClient,
    private readonly messageService: MessageService
  ) {
    if (existingService) {
      throw Error(
        'The service has already been provided in the app. Avoid providing it again in child modules'
      );
    }

    this._uniqueID = utils.core.getNewID('dynamic');
    this._initPromise = this._initialize().catch(err => {
      this.notifyError(err);
      throw err;
    });
  }

  private async _initialize(): Promise<void> {
    const ctx = new DynamicDbContext();
    this._dbContext = ctx;
    await ctx.initialize({
      serviceUrl: DYNAMIC_SERVICE_URL,
      http: this.http
    });
    this._dbSet = ctx.dbSets.getDbSet(DYNAMIC_DBSET_NAME);
    this._detailDbSet = ctx.dbSets.getDbSet(DYNAMIC_DETAIL_DBSET_NAME);
    this._detailFields = this._detailDbSet ? this._detailDbSet.getFieldInfos() : [];
    this._registerCalculatedFields();
    this._query = null;
    this._queryKey = '';
    this._sort = null;
    this._searchTerm = '';
    this._searchField = this._defaultSearchField();
    this._pageIndex = 0;
    this._bindEvents();
  }

  /** Registers client implementations for metadata Calculated fields on both dynamic sets. */
  private _registerCalculatedFields(): void {
    this._registerSetCalculatedFields(this._dbSet, DYNAMIC_DBSET_NAME);
    this._registerSetCalculatedFields(this._detailDbSet, DYNAMIC_DETAIL_DBSET_NAME);
  }

  private _registerSetCalculatedFields(dbSet: DbSet | null | undefined, setName: string): void {
    if (!dbSet) {
      return;
    }
    const getters = DYNAMIC_CALCULATED_GETTERS[setName] ?? {};
    for (const field of dbSet.getFieldInfos()) {
      if (field.fieldType === 'Calculated' && getters[field.fieldName]) {
        dbSet.defineCalculatedField(field.fieldName, getters[field.fieldName]);
      }
    }
  }

  private _bindEvents(): void {
    const ctx = this._dbContext;
    const dbSet = this._dbSet;
    const ns = this._uniqueID;

    ctx.addOnError(args => {
      this.notifyError(args.error);
    }, ns);

    ctx.addOnSubmitError(args => {
      args.isHandled = true;
      this.notifyError(args.error);
    }, ns);

    ctx.addOnSubmitted(() => {
      this.messageService.add({
        severity: 'success',
        summary: 'Saved',
        detail: 'Changes were saved.'
      });
    }, ns);

    ctx.objEvents.onProp('isHasChanges', () => this._refreshChangeCount(), ns);
    ctx.objEvents.onProp('isSubmiting', () => {
      this._isSubmittingSubject.next(ctx.isSubmiting);
      this._notifyBusy();
    }, ns);

    dbSet.objEvents.onProp('isLoading', () => this._notifyBusy(), ns);
    dbSet.addOnTotalCountChanged(() => this._totalCountSubject.next(dbSet.totalCount), ns);
    dbSet.addOnStatusChanged(() => this._refreshChangeCount(), ns);
    dbSet.addOnCollChanged(() => {
      this._refreshChangeCount();
      this._totalCountSubject.next(dbSet.totalCount);
    }, ns);
    dbSet.addOnLoaded(() => {
      this._refreshChangeCount();
      this._totalCountSubject.next(dbSet.totalCount);
      this._loadedSubject.next(true);
    }, ns);
  }

  private _refreshChangeCount(): void {
    let count = 0;
    try {
      count = this._dbSet ? this._dbSet._getInternal().getChanges().length : 0;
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

  private notifyError(error: unknown): void {
    this.messageService.add({
      severity: 'error',
      summary: 'Operation failed',
      detail: getErrorText(error),
      life: 8000
    });
  }

  /**
   * Disposes the current context and initializes a fresh one so the updated metadata schema is fetched.
   * Pending local changes are discarded; callers should reject or confirm before calling.
   */
  async reinitialize(): Promise<void> {
    if (this._reinitializing) {
      return this._initPromise;
    }
    this._reinitializing = true;
    try {
      this.clearDetails();
      const oldContext = this._dbContext;
      if (oldContext) {
        try {
          oldContext.dispose();
        }
        catch {
          // ignore cleanup failures of the discarded context
        }
      }
      this._dbSet = null as any;
      this._detailDbSet = null as any;
      this._detailFields = [];
      this._query = null;
      this._queryKey = '';
      this._changeCountSubject.next(0);
      this._totalCountSubject.next(0);
      this._loadedSubject.next(false);
      this._isBusySubject.next(false);
      this._isSubmittingSubject.next(false);
      this._initPromise = this._initialize().catch(err => {
        this.notifyError(err);
        throw err;
      });
      await this._initPromise;
    }
    finally {
      this._reinitializing = false;
    }
  }

  private _defaultSearchField(): string {
    return getSearchableFields(this.fields)[0]?.fieldName ?? '';
  }

  private _resolveSearchField(field: string | null | undefined): string {
    const searchable = getSearchableFields(this.fields);
    const found = searchable.find(f => f.fieldName === field);
    return found ? found.fieldName : (searchable[0]?.fieldName ?? '');
  }

  private _queryKeyFor(pageSize: number): string {
    return JSON.stringify({
      sort: this._sort,
      searchTerm: this._searchTerm,
      searchField: this._searchField,
      pageSize
    });
  }

  private _getOrCreateQuery(pageSize: number): DataQuery {
    const key = this._queryKeyFor(pageSize);
    if (this._query && this._queryKey === key && !this._query.getIsStateDirty()) {
      return this._query;
    }
    const query = this._dbSet.createQuery(DYNAMIC_QUERY_NAME);
    if (this._sort) {
      query.orderBy(this._sort.field, this._sort.order > 0 ? 'ASC' : 'DESC');
    }
    else {
      query.orderBy(getPrimaryKeyField(this.fields), 'ASC');
    }
    if (this._searchTerm && this._searchField) {
      query.where(this._searchField, 'Contains', this._searchTerm);
    }
    this._query = query;
    this._queryKey = key;
    return query;
  }

  load(pageIndex: number = 0, pageSize?: number): Promise<IQueryResult<IEntityItem>> {
    this.clearDetails();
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

  sortChanged(field: string, order: number): Promise<IQueryResult<IEntityItem>> {
    this._sort = field ? { field, order } : null;
    this._pageIndex = 0;
    return this.load(0, this._pageSize);
  }

  refreshCurrentPage(): Promise<IQueryResult<IEntityItem>> {
    return this.load(this._pageIndex, this._pageSize);
  }

  setSearch(term: string): void {
    this._searchTerm = (term ?? '').trim();
  }

  setSearchField(field: string | null | undefined): string {
    this._searchField = this._resolveSearchField(field);
    return this._searchField;
  }

  clearFilters(): void {
    this._searchTerm = '';
    this._searchField = this._defaultSearchField();
  }

  newRecord(): DynamicRecord {
    const item = this._dbSet.addNew() as DynamicRecord;
    const defaults = getFieldDefaults(this.fields);
    for (const fieldName of Object.keys(defaults)) {
      try {
        item[fieldName] = defaults[fieldName];
      }
      catch {
        // validation errors for defaults are not expected; keep the row editable
      }
    }
    return item;
  }

  deleteRecord(item: DynamicRecord): boolean {
    return item._aspect.deleteItem();
  }

  refreshItem(item: DynamicRecord): Promise<IEntityItem> {
    return item._aspect.refresh();
  }

  submit(): Promise<void> {
    return this._dbContext.submitChanges();
  }

  reject(): void {
    this._dbContext.rejectChanges();
    this.clearDetails();
  }

  /** Returns a cached ChildDataView over the details of a live parent DynamicItem row. */
  getDetailsView(parent: DynamicRecord | null | undefined): ChildDataView<IEntityItem> | null {
    if (!isDynamicParentEligible(parent)) {
      return null;
    }
    const id = getDynamicId(parent);
    if (id === null) {
      return null;
    }
    const existing = this._detailViews.get(id);
    if (existing) {
      try {
        if (existing.parentItem !== parent) {
          existing.parentItem = parent;
        }
      }
      catch {
        return null;
      }
      return existing;
    }
    try {
      const association = this._dbContext.getAssociation(DYNAMIC_DETAIL_ASSOCIATION_NAME);
      const view = new ChildDataView<IEntityItem>({
        association,
        fn_sort: compareDynamicDetails,
        refreshTimeout: 0,
        explicitRefresh: true
      });
      view.parentItem = parent;
      this._detailViews.set(id, view);
      return view;
    }
    catch {
      return null;
    }
  }

  /**
   * Loads the DynamicItemDetail rows for one parent item from the backend and projects them through its cached
   * ChildDataView. Details already loaded stay cached until cleared; concurrent requests share one promise.
   */
  async loadDetails(parent: DynamicRecord | null | undefined): Promise<IQueryResult<IEntityItem> | null> {
    if (!isDynamicParentEligible(parent)) {
      return null;
    }
    const id = getDynamicId(parent);
    if (id === null) {
      return null;
    }
    const existingRequest = this._detailRequests.get(id);
    if (existingRequest) {
      return existingRequest;
    }
    if (this._detailLoaded.has(id) && this._detailViews.has(id)) {
      const view = this.getDetailsView(parent);
      if (view) {
        view.refreshSync();
      }
      return null;
    }
    const generation = this._detailGeneration;
    const view = this.getDetailsView(parent);
    if (!view) {
      return null;
    }
    const request = this._loadDetailsNow(id, generation);
    this._detailRequests.set(id, request);
    try {
      return await request;
    }
    finally {
      if (this._detailRequests.get(id) === request) {
        this._detailRequests.delete(id);
      }
    }
  }

  private async _loadDetailsNow(id: number, generation: number): Promise<IQueryResult<IEntityItem> | null> {
    try {
      const detailDbSet = this._detailDbSet;
      if (!detailDbSet) {
        return null;
      }
      const query = detailDbSet.createQuery(DYNAMIC_DETAIL_QUERY_NAME);
      query.isClearPrevData = false;
      query.isPagingEnabled = false;
      query.isIncludeTotalCount = false;
      query.pageIndex = -1;
      query.where('ItemId', 'Equals', id);
      query.orderBy('Id', 'ASC');
      const result = await query.load();
      if (generation !== this._detailGeneration) {
        return null;
      }
      this._detailLoaded.add(id);
      const view = this._detailViews.get(id);
      if (view) {
        view.refreshSync();
      }
      return result;
    }
    catch (err) {
      if (generation !== this._detailGeneration || err instanceof AbortError ||
          (err as { name?: string } | null)?.name === 'AbortError') {
        return null;
      }
      throw err;
    }
  }

  /** Clears cached detail views/rows and invalidates pending detail requests. */
  clearDetails(): void {
    this._detailGeneration++;
    if (this._detailViews.size === 0 &&
        this._detailRequests.size === 0 &&
        this._detailLoaded.size === 0) {
      return;
    }
    for (const view of this._detailViews.values()) {
      try {
        view.dispose();
      }
      catch {
        // ignore disposal of an already disposed view
      }
    }
    this._detailViews.clear();
    this._detailRequests.clear();
    this._detailLoaded.clear();
    try {
      this._detailDbSet?.clear();
    }
    catch {
      // the set may not be initialized yet
    }
  }

  private _invokeMethod(methodName: string, args?: Record<string, unknown>): Promise<any> {
    const methods = this._dbContext.serviceMethods as { [name: string]: ((a?: Record<string, unknown>) => Promise<any>) | undefined };
    const method = methods[methodName];
    if (typeof method !== 'function') {
      return Promise.reject(new Error(`Service method '${methodName}' is not available.`));
    }
    return method(args);
  }

  addField(def: DynamicFieldDef): Promise<any> {
    return this._invokeMethod('AddField', { field: def });
  }

  removeField(fieldName: string): Promise<any> {
    return this._invokeMethod('RemoveField', { fieldName });
  }

  resetSchema(): Promise<any> {
    return this._invokeMethod('ResetSchema');
  }

  get initPromise(): Promise<void> {
    return this._initPromise;
  }

  get dbContext(): DbContext {
    return this._dbContext;
  }

  get dbSet(): DbSet {
    return this._dbSet;
  }

  get detailDbSet(): DbSet {
    return this._detailDbSet;
  }

  get fields(): IFieldInfo[] {
    return this._dbSet ? this._dbSet.getFieldInfos() : [];
  }

  get detailFields(): IFieldInfo[] {
    return this._detailDbSet ? this._detailDbSet.getFieldInfos() : this._detailFields;
  }

  get metadata(): any {
    return this._dbContext ? this._dbContext.metadata : null;
  }

  get currentItem(): DynamicRecord | null {
    return this._dbSet ? (this._dbSet.currentItem as DynamicRecord | null) : null;
  }

  get isHasChanges(): boolean {
    return !!this._dbContext && this._dbContext.isHasChanges;
  }

  get isSubmitting(): boolean {
    return !!this._dbContext && this._dbContext.isSubmiting;
  }

  get isBusy(): boolean {
    return !!this._dbSet && (this._dbSet.isLoading || this._dbContext.isBusy);
  }

  get totalCount(): number {
    return this._dbSet ? this._dbSet.totalCount : 0;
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
