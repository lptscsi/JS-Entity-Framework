/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseObject, LocaleERRS as ERRS, IIndexer, Utils } from "../jriapp_shared";
import { FILTER_TYPE, SORT_ORDER } from "../jriapp_shared/collection/const";
import { IFieldInfo } from "../jriapp_shared/collection/int";
import { ValueUtils } from "../jriapp_shared/collection/utils";
import { runAll } from "../jriapp_shared/utils/run-all";
import { DataCache } from "./datacache";
import { DbSet } from "./dbset";
import { QueryResult } from "./query-result";
import type { QueryPage } from "./int";
import { IEntityItem, IFilterInfo, IQueryInfo, IQueryResult, ISortInfo } from "./int";

const { isDate } = Utils.check;
const { format } = Utils.str;
const { Indexer } = Utils.core;

/** Cache and metadata operations used by the set while loading a query. */
export interface IInternalQueryMethods {
  /** Signals disposal to queued loads and active requests. */
  readonly disposal: AbortSignal;
  /** Discards all pages held by this query. */
  clearCache(): void;
  /** Returns the page cache associated with the query. */
  getCache(): DataCache;
  /** Checks whether the requested page can be served locally. */
  isPageCached(pageIndex: number): boolean;
  /** Updates the stored pages after a load. */
  updateCache(pageIndex: number, items: IEntityItem[]): void;
  /** Returns the service declaration used to build the request. */
  getQueryInfo(): IQueryInfo;
}

/** DataQuery describes a reusable service query. Configure filters, sorting and paging before calling load. */
export class DataQuery<TItem extends IEntityItem = IEntityItem, TInput = unknown, TOutput = unknown> extends BaseObject {
  page?: QueryPage;
  extensions?: TInput;

  /** Transfer this query's lifetime to a single isolated page. */
  openResult(): QueryResult<TItem,TOutput> {
    if (this.owned || this._lifetime.signal.aborted) throw new Error('Create a separate query for each result');
    this.owned = true;
    return new QueryResult<TItem,TOutput>(this);
  }
  private owned = false;
  private readonly _lifetime = new AbortController();
  private readonly _dbSet: DbSet<TItem>;
  private readonly _queryInfo: IQueryInfo;
  private readonly _filterInfo: IFilterInfo;
  private readonly _sortInfo: ISortInfo;
  private _isIncludeTotalCount: boolean;
  private _isClearPrevData: boolean;
  private _pageSize: number;
  private _pageIndex: number;
  private _params: IIndexer<unknown>;
  private _loadPageCount: number;
  private _isClearCacheOnEveryLoad: boolean;
  private _isForAppend: boolean;
  private _dataCache: DataCache | null;
  private _cacheInvalidated: boolean;
  private _cacheKey: string | null = null;
  private readonly _internal: IInternalQueryMethods;
  private _isPagingEnabled: boolean;

  constructor(dbSet: DbSet<TItem>, queryInfo: IQueryInfo) {
    super();
    this._dbSet = dbSet;
    this._queryInfo = queryInfo;
    this._filterInfo = { filterItems: [] };
    this._sortInfo = { sortItems: [] };
    this._isIncludeTotalCount = true;
    this._isClearPrevData = true;
    this._pageSize = dbSet.pageSize;
    this._pageIndex = dbSet.pageIndex;
    this._params = Indexer();
    this._loadPageCount = 1;
    this._isClearCacheOnEveryLoad = true;
    this._isForAppend = false;
    this._dataCache = null;
    this._cacheInvalidated = false;
    this._isPagingEnabled = dbSet.isPagingEnabled;
    this._internal = {
      disposal: this._lifetime.signal,
      clearCache: () => this._clearCache(),
      getCache: () => this._getCache(),
      isPageCached: page => this._isPageCached(page),
      updateCache: (page, items) => this._updateCache(page, items),
      getQueryInfo: () => this._queryInfo
    };
  }
  /** Releases the query and its cached pages. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    runAll(() => this._lifetime.abort(), () => this._clearCache(), () => super.dispose());
  }
  private _addSort(fieldName: string, sortOrder?: SORT_ORDER): void {
    this._sortInfo.sortItems.push({ fieldName, sortOrder: sortOrder ?? "ASC" });
    this._invalidateCache();
  }
  private _addFilterItem(fieldName: string, operand: FILTER_TYPE, value: unknown, checkFieldName: boolean): void {
    const field = checkFieldName ? this.getFieldInfo(fieldName) : null;
    const operands: unknown[] = Array.isArray(value) ? value : [value];
    this._validateOperator(operand, operands.length);
    const values = this._serializeOperands(operands, field);
    this._filterInfo.filterItems.push({ fieldName, kind: operand, values });
    this._invalidateCache();
  }
  private _validateOperator(operand: FILTER_TYPE, count: number): void {
    switch (operand) {
      case "Equals":
      case "NotEq":
      case "StartsWith":
      case "EndsWith":
      case "Contains":
      case "Gt":
      case "GtEq":
      case "Lt":
      case "LtEq":
        return;
      case "Between":
        if (count !== 2) {
          throw new Error(ERRS.ERR_QUERY_BETWEEN);
        }
        return;
      default:
        throw new Error(format(ERRS.ERR_QUERY_OPERATOR_INVALID!, operand));
    }
  }
  private _serializeOperands(values: unknown[], field: IFieldInfo | null): (string | null)[] {
    return values.map(value => ValueUtils.stringifyValue(value, field?.dataType ?? (isDate(value) ? "Date" : "None")));
  }
  private _invalidateCache(): void {
    this._cacheInvalidated = true;
  }
  // Criteria are mutable, including through references retained by callers.
  // Only declared arguments reach the service. Page navigation reuses the same key.
  private _criteriaKey(): string {
    const args = this._queryInfo.parameters.map(({ name }) => this._params?.[name]);
    return JSON.stringify([args, this._filterInfo, this._sortInfo, this.pageSize, this.isPagingEnabled]);
  }
  private _clearCache(): void {
    const cache = this._dataCache;
    this._dataCache = null;
    this._cacheInvalidated = false;
    this._cacheKey = null;
    cache?.dispose();
  }
  private _getCache(): DataCache {
    if (!this._dataCache) {
      this._cacheKey = this._criteriaKey();
      this._dataCache = new DataCache(this as unknown as TDataQuery);
    }
    return this._dataCache;
  }
  private _isPageCached(pageIndex: number): boolean {
    return this._dataCache?.hasPage(pageIndex) ?? false;
  }
  private _updateCache(pageIndex: number, items: IEntityItem[]): void {
    this._dataCache?.setPageItems(pageIndex, items);
  }
  /** Exposes coordination methods used by other parts of the framework. */
  _getInternal(): IInternalQueryMethods {
    return this._internal;
  }
  /** Adds a filter and returns this query for chaining. Clear existing filters first to start over. */
  where(fieldName: string, operand: FILTER_TYPE, value: any, checkFieldName = true): this {
    this._addFilterItem(fieldName, operand, value, checkFieldName);
    return this;
  }
  /** Adds another condition to the current filter. */
  and(fieldName: string, operand: FILTER_TYPE, value: any, checkFieldName = true): this {
    this._addFilterItem(fieldName, operand, value, checkFieldName);
    return this;
  }
  /** Adds a field to the sort order and returns this query. */
  orderBy(fieldName: string, sortOrder?: SORT_ORDER): this {
    this._addSort(fieldName, sortOrder);
    return this;
  }
  /** Adds a tie breaker after the preceding sort fields. */
  thenBy(fieldName: string, sortOrder?: SORT_ORDER): this {
    this._addSort(fieldName, sortOrder);
    return this;
  }
  /** Removes all ordering criteria from subsequent requests. */
  clearSort(): this {
    this._sortInfo.sortItems = [];
    this._invalidateCache();
    return this;
  }
  /** Removes filter conditions without loading data. */
  clearFilter(): this {
    this._filterInfo.filterItems = [];
    this._invalidateCache();
    return this;
  }
  /** Clears the arguments for the next service call. */
  clearParams(): this {
    this._params = Indexer();
    this._invalidateCache();
    return this;
  }
  /** Looks up metadata for a named field. */
  getFieldInfo(fieldName: string): IFieldInfo {
    return this._dbSet.getFieldInfo(fieldName);
  }
  /** Lists the fields available on records in this set. */
  getFieldNames(): string[] {
    return this._dbSet.getFieldNames();
  }
  /**
   * Loads the requested page into the associated set, using cached rows when available.
   * @returns The query result. Discarded queued loads reject with AbortError. The context reports service failures.
   */
  load(): Promise<IQueryResult<TItem,TOutput>> {
    return this.dbSet.dbContext.load(this as unknown as TDataQuery) as Promise<IQueryResult<TItem,TOutput>>;
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "DataQuery";
  }
  /** Set that owns the records. */
  get dbSet(): DbSet<TItem> {
    return this._dbSet;
  }
  /** Service name of the target set. */
  get dbSetName(): string {
    return this._dbSet.dbSetName;
  }
  /** Name of the query method in service metadata. */
  get queryName(): string {
    return this._queryInfo.methodName;
  }
  /** Conditions sent to the server on the next load. */
  get filterInfo(): IFilterInfo {
    return this._filterInfo;
  }
  /** Ordered list of sorting criteria for the next request. */
  get sortInfo(): ISortInfo {
    return this._sortInfo;
  }
  /** Requests a count across all pages. Enabled by default. */
  get isIncludeTotalCount(): boolean {
    return this._isIncludeTotalCount && !this.isForAppend;
  }
  set isIncludeTotalCount(v: boolean) {
    this._isIncludeTotalCount = v;
  }
  /** Replaces previous data and cancels superseded loads by default. */
  get isClearPrevData(): boolean {
    return this._isClearPrevData && !this.isForAppend;
  }
  set isClearPrevData(v: boolean) {
    this._isClearPrevData = v;
  }
  /** Maximum rows per page. Changing the size invalidates cached pages. */
  get pageSize(): number {
    return this._pageSize;
  }
  set pageSize(v: number) {
    if (this._pageSize !== v) {
      this._pageSize = v;
      this._invalidateCache();
    }
  }
  /** Zero-based page to request on the next load. */
  get pageIndex(): number {
    return this._pageIndex;
  }
  set pageIndex(v: number) {
    this._pageIndex = v;
  }
  /** Named service arguments. Replacing the argument object invalidates cached pages. */
  get params(): {
    /** Value supplied under the service parameter name. */
    [name: string]: any; } {
    return this._params;
  }
  set params(v: { [name: string]: any; }) {
    if (this._params !== v) {
      this._params = v;
      this._invalidateCache();
    }
  }
  /** Switching between a page and the full result invalidates cached pages. */
  get isPagingEnabled(): boolean {
    return this._isPagingEnabled && !this.isForAppend;
  }
  set isPagingEnabled(v: boolean) {
    if (this._isPagingEnabled !== v) {
      this._isPagingEnabled = v;
      this._invalidateCache();
    }
  }
  /** Pages to fetch together. Fractions are truncated. Non-finite values and counts below one become one. Single-page loads clear the cache. */
  get loadPageCount(): number {
    return this.isForAppend ? 1 : this._loadPageCount;
  }
  set loadPageCount(v: number) {
    v = Number.isFinite(v) ? Math.max(1, Math.trunc(v)) : 1;
    if (this._loadPageCount !== v) {
      this._loadPageCount = v;
      if (v === 1 || this.isForAppend) {
        this._clearCache();
      }
      this.objEvents.raiseProp("loadPageCount");
    }
  }
  /** Clears cached pages before each load by default. Disable to reuse prefetched pages. */
  get isClearCacheOnEveryLoad(): boolean {
    return this._isClearCacheOnEveryLoad || this.isForAppend;
  }
  set isClearCacheOnEveryLoad(v: boolean) {
    if (this._isClearCacheOnEveryLoad !== v) {
      this._isClearCacheOnEveryLoad = v;
      this.objEvents.raiseProp("isClearCacheOnEveryLoad");
    }
  }
  /** Adds results to the set and restores the previous query after the load. */
  get isForAppend(): boolean {
    return this._isForAppend;
  }
  set isForAppend(v: boolean) {
    if (this._isForAppend !== v) {
      this._isForAppend = v;
      this.objEvents.raiseProp("isForAppend");
    }
  }
  /** Whether the current query settings still allow cache reuse. */
  get isCacheValid(): boolean {
    return !!this._dataCache && !this._cacheInvalidated && !this.isForAppend && this._cacheKey === this._criteriaKey();
  }
}

/** Query over the common entity interface. */
export type TDataQuery = DataQuery;
