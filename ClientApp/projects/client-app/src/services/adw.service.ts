import { HttpClient } from '@angular/common/http';
import { Injectable, Optional, SkipSelf } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { MessageService } from 'primeng/api';
import {
  BaseObject,
  DataQuery,
  DataView,
  IColumn,
  IQueryResult,
  IRowData,
  Utils
} from 'jriapp-lib';
import { DbContext, KeyValDictionary, KeyValListItem, Product, ProductCategory, ProductModel } from "../db/adwDB";

const utils = Utils;

/** Default SellStartDate for new products: inside the metadata range 2000-01-01..2025-01-01. */
export const DEFAULT_SELL_START_DATE = new Date(2000, 0, 1);

export interface IOptions {
  service_url: string;
}

type IQueryResponse = {
  columns: IColumn[];
  rows: IRowData[];
  dbSetName: string;
  totalCount: string | null;
};

type IStaticData = {
  ProductModelData: IQueryResponse;
  ProductCategoryData: IQueryResponse;
};

export class Filter extends BaseObject {
  readonly dbContext: DbContext;

  private _parentCategoryId: number | null = null;
  private _childCategoryId: number | null = null;
  private _parentCategories: DataView<ProductCategory>;
  private _childCategories: DataView<ProductCategory>;

  private _testDict: KeyValDictionary;
  private _testDictVw: DataView<KeyValListItem>;

  constructor(dbContext: DbContext) {
    super();
    this.dbContext = dbContext;
    const self = this;

    this._testDict = new KeyValDictionary();

    self._testDict.fillItems([
      { key: 0, val: 'Legal entity' },
      { key: 1, val: 'Mother' },
      { key: 2, val: 'Father' },
      { key: 3, val: 'Daugher' },
      { key: 4, val: 'Son' },
      { key: 5, val: 'Legal representative' },
      { key: 6, val: 'Other individual' }
    ], true);

    // dataview has the same structure as a dataset or a dictionary
    // but it has its own current row position, and optionally - sorting and a filter
    this._testDictVw = new DataView<KeyValListItem>(
      {
        dataSource: this._testDict,
        fn_sort: function (a, b) { return a.val.localeCompare(b.val); },

        fn_filter: function (item) {
          return item.key < 6;
        }
      });

    // need to refresh it (because the dictionary was already filled, and the data is not changed)
    this._testDictVw.refreshSync();

    //filters top level product categories
    this._parentCategories = new DataView<ProductCategory>(
      {
        dataSource: this.dbContext.dbSets.ProductCategory,
        fn_sort: function (a, b) { return a.ProductCategoryId - b.ProductCategoryId; },
        fn_filter: function (item) { return item.ParentProductCategoryId === null; }
      });

    //filters product categories which have parent category
    this._childCategories = new DataView<ProductCategory>(
      {
        dataSource: this.dbContext.dbSets.ProductCategory,
        fn_sort: function (a, b) { return a.ProductCategoryId - b.ProductCategoryId; },
        fn_filter: function (item) { return item.ParentProductCategoryId !== null && item.ParentProductCategoryId == self.parentCategoryId; }
      });
  }

  reset() {
    this.parentCategoryId = null;
    this.childCategoryId = null;
  }

  get parentCategoryId() { return this._parentCategoryId; }
  set parentCategoryId(v) {
    if (this._parentCategoryId != v) {
      this._parentCategoryId = v;
      this.objEvents.raiseProp('parentCategoryId');
      this._childCategories.refreshSync();
    }
  }
  get childCategoryId() { return this._childCategoryId; }
  set childCategoryId(v) {
    if (this._childCategoryId != v) {
      this._childCategoryId = v;
      this.objEvents.raiseProp('childCategoryId');
    }
  }

  get dbSets() { return this.dbContext.dbSets; }
  get parentCategories() { return this._parentCategories; }
  get childCategories() { return this._childCategories; }
  get productModels() { return this.dbSets.ProductModel; }
  get productCategories() { return this.dbSets.ProductCategory; }

  get testDict() { return this._testDict; }
  get testDictVw() { return this._testDictVw; }
}

@Injectable({
  providedIn: 'root',
})
export class AdwService {
  private _dbContext: DbContext;
  private _uniqueID: string;
  private _initPromise: Promise<any>;
  private _filter: Filter | null = null;

  private _pageIndex = 0;
  private _pageSize = 50;
  private _sort: { field: string; order: number } | null = null;
  private _searchTerm = '';
  private _categoryIds: number[] | null = null;
  private _query: DataQuery<Product> | null = null;
  private _queryKey = '';

  private readonly _changeCountSubject = new BehaviorSubject<number>(0);
  private readonly _isSubmittingSubject = new BehaviorSubject<boolean>(false);
  private readonly _isBusySubject = new BehaviorSubject<boolean>(false);
  private readonly _productsCountSubject = new BehaviorSubject<number>(0);
  private readonly _loadedSubject = new BehaviorSubject<boolean>(false);

  readonly changeCount$: Observable<number> = this._changeCountSubject.asObservable();
  readonly isSubmitting$: Observable<boolean> = this._isSubmittingSubject.asObservable();
  readonly isBusy$: Observable<boolean> = this._isBusySubject.asObservable();
  readonly productsCount$: Observable<number> = this._productsCountSubject.asObservable();
  readonly loaded$: Observable<boolean> = this._loadedSubject.asObservable();

  constructor(
    @Optional() @SkipSelf() existingService: AdwService,
    private readonly http: HttpClient,
    private readonly messageService: MessageService
  ) {
    if (existingService) {
      throw Error(
        'The service has already been provided in the app. Avoid providing it again in child modules'
      );
    }

    const self = this, options: IOptions = { service_url: "/api/demo" };
    this._uniqueID = utils.core.getNewID();
    this._dbContext = new DbContext();

    this._initPromise = self.dbContext.initialize({
      serviceUrl: options.service_url,
      http: http
    }).then(() => {
      this._bindEvents();
    });
  }

  private _bindEvents(): void {
    const ctx = this.dbContext;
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
    dbSet.addOnTotalCountChanged(() => this._productsCountSubject.next(dbSet.totalCount), this.uniqueID);
    dbSet.addOnStatusChanged(() => this._refreshChangeCount(), this.uniqueID);
    dbSet.addOnCollChanged(() => {
      this._refreshChangeCount();
      this._productsCountSubject.next(dbSet.totalCount);
    }, this.uniqueID);
    dbSet.addOnLoaded(() => {
      this._refreshChangeCount();
      this._productsCountSubject.next(dbSet.totalCount);
      this._loadedSubject.next(true);
    }, this.uniqueID);
  }

  private _refreshChangeCount(): void {
    let count = 0;
    try {
      count = this.dbSet._getInternal().getChanges().length;
    } catch {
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

  async loadStaticData(): Promise<void> {
    if (this._filter) {
      return;
    }
    this._filter = new Filter(this.dbContext);

    const url = this.dbContext.getUrl('static');
    const staticData = await new Promise<IStaticData>((resolve, reject) => {
      this.http.get(url).subscribe({
        next: res => resolve(res as unknown as IStaticData),
        error: err => reject(err)
      });
    });

    this.dbContext.dbSets.ProductModel.fillData(staticData.ProductModelData);
    // when we fill the data (when data changed), the dataview based on this dataset is automatically refreshed
    this.dbContext.dbSets.ProductCategory.fillData(staticData.ProductCategoryData);
  }

  private _queryKeyFor(pageSize: number): string {
    return JSON.stringify({
      sort: this._sort,
      searchTerm: this._searchTerm,
      categoryIds: this._categoryIds,
      pageSize
    });
  }

  private _getOrCreateQuery(pageSize: number): DataQuery<Product> {
    const key = this._queryKeyFor(pageSize);
    if (this._query && this._queryKey === key && !this._query.getIsStateDirty()) {
      return this._query;
    }
    const query = this.dbSet.createReadProductQuery({ param1: [0], param2: "test" });
    if (this._sort) {
      query.orderBy(this._sort.field, this._sort.order > 0 ? 'ASC' : 'DESC');
    }
    else {
      query
        .orderBy('Name')
        .thenBy('SellStartDate', 'DESC');
    }
    if (this._searchTerm) {
      query.where('Name', 'Contains', this._searchTerm);
    }
    if (this._categoryIds && this._categoryIds.length) {
      query.where('ProductCategoryId', 'Equals', this._categoryIds);
    }
    this._query = query;
    this._queryKey = key;
    return query;
  }

  load(pageIndex: number = 0, pageSize?: number): Promise<IQueryResult<Product>> {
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

  pageChanged(pageIndex: number = 0, pageSize?: number): void {
    const size = pageSize ?? this._pageSize;
    this.load(pageIndex, size).catch(() => undefined);
  }

  sortChanged(field: string, order: number): Promise<IQueryResult<Product>> {
    this._sort = field ? { field, order } : null;
    return this.load(0, this._pageSize);
  }

  refreshCurrentPage(): Promise<IQueryResult<Product>> {
    return this.load(this._pageIndex, this._pageSize);
  }

  setSearch(term: string): void {
    this._searchTerm = (term ?? '').trim();
  }

  setCategoryFilter(categoryIds: number[] | null): void {
    this._categoryIds = categoryIds && categoryIds.length ? categoryIds : null;
  }

  clearProductFilters(): void {
    this._searchTerm = '';
    this._categoryIds = null;
  }

  newProduct(): Product {
    const item = this.dbSet.addNew() as Product;
    item.ListPrice = 0;
    item.StandardCost = 0;
    item.SellStartDate = new Date(DEFAULT_SELL_START_DATE.getTime());
    return item;
  }

  deleteProduct(item: Product): boolean {
    return item._aspect.deleteItem();
  }

  submit(): Promise<void> {
    return this.dbContext.submitChanges();
  }

  reject(): void {
    this.dbContext.rejectChanges();
  }

  get initPromise(): Promise<any> {
    return this._initPromise;
  }
  get dbContext(): DbContext { return this._dbContext; }
  get dbSet() { return this._dbContext.dbSets.Product; }
  get currentItem(): Product | null {
    return this.dbSet.currentItem;
  }
  get isHasChanges(): boolean {
    return this.dbContext.isHasChanges;
  }
  get isSubmitting(): boolean {
    return this.dbContext.isSubmiting;
  }
  get isBusy(): boolean {
    return this.dbSet.isLoading || this.dbContext.isBusy;
  }
  get uniqueID(): string {
    return this._uniqueID;
  }
  get filter(): Filter | null {
    return this._filter;
  }
  get categories(): ProductCategory[] {
    return this.dbContext.dbSets.ProductCategory.items as ProductCategory[];
  }
  get productModels(): ProductModel[] {
    return this.dbContext.dbSets.ProductModel.items as ProductModel[];
  }
  get pageSize(): number {
    return this._pageSize;
  }
}
