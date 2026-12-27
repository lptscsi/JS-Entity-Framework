/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
    Debounce,
    LocaleERRS as ERRS,
    IIndexer,
    TEventHandler, TPriority,
    Utils
} from "../jriapp_shared";
import { ItemAspect } from "../jriapp_shared/collection/aspect";
import { BaseCollection, Errors } from "../jriapp_shared/collection/base";
import {
    COLL_CHANGE_OPER,
    COLL_CHANGE_REASON,
    SORT_ORDER
} from "../jriapp_shared/collection/const";
import {
    ICancellableArgs, ICollChangedArgs, ICollEndEditArgs, ICollItemArgs, ICollItemStatusArgs,
    ICollection, ICollectionItem,
    IFieldInfo, IPermissions
} from "../jriapp_shared/collection/int";

const utils = Utils, { isFunc } = utils.check, { format } = utils.str,
  ERROR = utils.err, sys = utils.sys;

const enum VIEW_EVENTS {
  refreshed = "view_refreshed"
}

/** Source, projection and refresh settings for a collection view. */
export interface IDataViewOptions<TItem extends ICollectionItem = ICollectionItem> {
  /** Collection that owns the items displayed by this view. */
  dataSource: ICollection<TItem>;
  /** Predicate selecting the items to display. */
  fn_filter?: ((item: TItem) => boolean) | null;
  /** Comparator used when ordering the view locally. */
  fn_sort?: ((item1: TItem, item2: TItem) => number) | null;
  /** Supplies the items from which the view is rebuilt. */
  fn_itemsProvider?: ((ds: ICollection<TItem>) => TItem[]) | null;
  /** Delay in milliseconds for combining successive refresh requests. */
  refreshTimeout?: number;
  // can be used, if we want to delegate sorting to the underlying dataSource, instead of the default sortLocal
  /** Optional replacement for local sorting. */
  fn_sortHandler?: ((this: DataView<TItem>, fieldNames: string[], sortOrder: SORT_ORDER) => Promise<unknown>) | null;
}

interface ViewFill<TItem> {
  items: readonly TItem[];
  reason: COLL_CHANGE_REASON;
  clear: boolean;
  isAppend: boolean;
  preservePosition?: boolean;
}

/** DataView displays a filtered or sorted selection of items from a source collection. */
export class DataView<TItem extends ICollectionItem = ICollectionItem> extends BaseCollection<TItem> {
  private _dataSource: ICollection<TItem>;
  private _fn_filter: ((item: TItem) => boolean) | null;
  private _fn_sort: ((item1: TItem, item2: TItem) => number) | null;
  private _fn_itemsProvider: ((ds: ICollection<TItem>) => TItem[]) | null;
  private _fn_sortHandler: ((this: DataView<TItem>, fieldNames: string[], sortOrder: SORT_ORDER) => Promise<unknown>) | null;
  private _isAddingNew = false;
  // Automatic selection changes must not commit an edit on the source.
  private _rebuilding: "refresh" | "preserve" | null = null;
  private _newRow: TItem | null = null;
  private _refreshDebounce: Debounce;

  constructor(options: IDataViewOptions<TItem>) {
    super();
    if (!sys.isCollection(options.dataSource)) {
      throw new Error(ERRS.ERR_DATAVIEW_DATASRC_INVALID);
    }
    if (options.fn_filter && !isFunc(options.fn_filter)) {
      throw new Error(ERRS.ERR_DATAVIEW_FILTER_INVALID);
    }
    this._refreshDebounce = new Debounce(options.refreshTimeout || 0);
    this._dataSource = options.dataSource;
    this._fn_filter = options.fn_filter || null;
    this._fn_sort = options.fn_sort || null;
    this._fn_itemsProvider = options.fn_itemsProvider || null;
    this._fn_sortHandler = options.fn_sortHandler || null;
    this._bindDS();
  }

  /** Stops pending refreshes and releases source subscriptions. */
  override dispose(): void {
    if (this.getIsDisposed()) {
      return;
    }
    this.setDisposing();
    this._refreshDebounce.dispose();
    this._unbindDS();
    this._fn_filter = null;
    this._fn_sort = null;
    this._fn_sortHandler = null;
    this._fn_itemsProvider = null;
    this._newRow = null;
    super.dispose();
  }

  protected override _isOwnsItems(): boolean {
    return false;
  }

  protected override _onAddNew(item: TItem): void {
    const args = {
      changeType: "Add",
      reason: "None",
      oper: "AddNew",
      items: [item],
      new_key: item._key
    } as const;
    this._onCollectionChanged(args);
  }

  protected _filterForPaging(items: ReadonlyArray<TItem>): TItem[] {
    const start = this.pageSize * this.pageIndex;
    return items.slice(start, start + this.pageSize);
  }

  protected projectionItems(ds: ICollection<TItem>): TItem[] {
    return this._fn_itemsProvider ? this._fn_itemsProvider(ds) : ds.items;
  }

  private _project(ds: ICollection<TItem>): TItem[] {
    const source = this.projectionItems(ds);
    if (this._fn_filter) {
      const filtered = source.filter(this._fn_filter);
      return this._fn_sort ? filtered.sort(this._fn_sort) : filtered;
    }
    return this._fn_sort ? source.slice().sort(this._fn_sort) : source;
  }

  protected _onViewRefreshed(args: {}): void {
    this.objEvents.raise(VIEW_EVENTS.refreshed, args);
  }

  protected _refresh(reason: COLL_CHANGE_REASON): Promise<void> {
    return this._refreshDebounce.enque(() => {
      this._refreshSync(reason);
    });
  }

  protected _refreshSync(reason: COLL_CHANGE_REASON): void {
    if (this.getIsStateDirty()) {
      return;
    }
    try {
      const ds = this._dataSource;
      if (!ds || ds.getIsStateDirty()) {
        this.clear();
      } else {
        this._fillItems({ items: this._project(ds), reason, clear: true, isAppend: false });
      }

      this._onViewRefreshed({});
    } catch (ex) {
      ERROR.reThrow(ex, this.handleError(ex, this));
    }
  }

  protected _fillItems(data: ViewFill<TItem>): TItem[] {
    const rebuilding = this._rebuilding;
    if (!data.clear) {
      return this._populate(data);
    }
    this._rebuilding = data.preservePosition ? "preserve" : "refresh";
    try {
      return this._populate(data);
    } finally {
      this._rebuilding = rebuilding;
    }
  }

  private _populate(data: ViewFill<TItem>): TItem[] {
    const current = data.preservePosition ? this.currentItem : null;
    if (data.preservePosition && this.isPagingEnabled && this.pageSize > 0) {
      const last = Math.max(0, Math.ceil(data.items.length / this.pageSize) - 1);
      if (this.pageIndex > last) {
        this.pageIndex = last;
      }
    }

    const newItems: TItem[] = [];
    const items: TItem[] = [];
    if (data.clear) {
      this._clear(data.reason, "Fill");
    }

    const page = this.isPagingEnabled && !data.isAppend ? this._filterForPaging(data.items) : data.items;
    // A new record can be outside the current page or fail the filter until edited.
    const pending = data.clear ? this._newRow : null;
    const visible = pending && !page.includes(pending) ? [...page, pending] : page;
    for (const item of visible) {
      const existing = this.getItemByKey(item._key);
      if (!existing) {
        this._appendItem(item);
        newItems.push(item);
      }
      items.push(existing ?? item);
    }

    if (newItems.length) {
      this._onCountChanged();
    }
    if (data.clear) {
      const editing = this._dataSource.isEditing ? this._source._getInternal().getEditingItem() : null;
      this._syncEditingItem(editing && this.getItemByKey(editing._key) === editing ? editing : null);
    }
    const extra = pending && !data.items.includes(pending) ? 1 : 0;
    this.totalCount = data.clear ? data.items.length + extra : this.totalCount + newItems.length;

    this._onCollectionChanged({
      changeType: "Reset",
      reason: data.reason,
      oper: "Fill",
      items: newItems
    });

    this._onFillEnd({
      items,
      newItems,
      reason: data.reason
    });

    if (data.clear) {
      if (pending) {
        this.currentItem = pending;
      } else if (current && this.getItemByKey(current._key) === current) {
        this.currentItem = current;
      } else {
        this.moveFirst();
      }
    }

    return newItems;
  }

  /** Stop pinning the draft in this view without cancelling the source edit. */
  protected releasePendingRow(): void {
    this._newRow = null;
  }

  protected get _requiresProjection(): boolean {
    return this.isPagingEnabled || !!this._fn_sort || !!this._fn_itemsProvider;
  }

  private _reconcile(): void {
    if (this.getIsStateDirty() || this._dataSource.getIsStateDirty()) {
      return;
    }
    const items = this._project(this._dataSource);
    const page = this.isPagingEnabled ? this._filterForPaging(items) : items;
    if (page.length === this.count && items.length === this.totalCount &&
        page.every((item, index) => this.items[index] === item)) {
      return;
    }
    this._fillItems({ items, reason: "None", clear: true, isAppend: false, preservePosition: true });
    this._onViewRefreshed({});
  }

  protected _onDSCollectionChanged(args: ICollChangedArgs<TItem>): void {
    switch (args.changeType) {
      case "Reset":
        void utils.async.observeReported(this._refresh("Refresh"));
        break;
      case "Add": {
        if (this._isAddingNew) {
          return;
        }
        if (this._requiresProjection) {
          return this._reconcile();
        }
        const items = this._fn_filter ? args.items.filter(this._fn_filter) : args.items;
        if (items.length) {
          this.appendItems(items);
        }
        break;
      }
      case "Remove":
        if (this._newRow && args.items.includes(this._newRow)) {
          this._newRow = null;
        }
        if (this._requiresProjection) {
          return this._reconcile();
        }
        for (const item of args.items) {
          const existing = this.getItemByKey(item._key);
          if (existing) {
            this.removeItem(existing);
          }
        }
        break;
      case "Remap": {
        const { old_key: oldKey, new_key: newKey } = args;
        const item = oldKey && this.getItemByKey(oldKey);
        if (oldKey && item) {
          this._remapItem(oldKey, newKey ?? "", item);
          this._onCollectionChanged(args);
        }
        if (this._requiresProjection || this._fn_filter) {
          this._reconcile();
        }
        break;
      }
      default:
        throw new Error(format(ERRS.ERR_COLLECTION_CHANGETYPE_INVALID!, args.changeType));
    }
  }

  private _syncMembership(item: TItem, visible: boolean): void {
    if (item === this._newRow) {
      return;
    }
    if (this._requiresProjection) {
      return this._reconcile();
    }
    if (!this._fn_filter) {
      return;
    }
    const matches = this._fn_filter(item);
    if (matches && !visible) {
      this._reconcile();
    } else if (!matches && visible) {
      this.removeItem(item);
    }
  }

  protected _onDSStatusChanged({ item, key, oldStatus }: ICollItemStatusArgs<TItem>): void {
    const visible = !!this.getItemByKey(key);
    if (visible) {
      this._onItemStatusChanged(item, oldStatus);
    }
    // A status notification can arrive before validation or rollback completes.
    if (!item._aspect.isEditing) {
      this._syncMembership(item, visible);
    }
  }

  private _sourceBeginEdit({ item }: ICollItemArgs<TItem>): void {
    if (this.getItemByKey(item._key)) {
      this._onEditing(item, true, false);
    }
  }

  private _sourceEndEdit({ item, isCanceled }: ICollEndEditArgs<TItem>): void {
    const visible = !!this.getItemByKey(item._key);
    if (visible) {
      this._onEditing(item, false, isCanceled);
    }
    const added = item === this._newRow;
    if (added) {
      this._newRow = null;
    }
    if (added || !isCanceled) {
      this._syncMembership(item, visible);
    }
  }

  private _sourceErrorsChanged(args: ICollItemArgs<TItem>): void {
    if (this.getItemByKey(args.item._key)) {
      this._getInternal().onErrorsChanged(args);
    }
  }

  private _sourceDeleting(args: ICancellableArgs<TItem>): void {
    if (this.getItemByKey(args.item._key)) {
      this._onItemDeleting(args);
    }
  }

  private _sourceAdded({ item }: ICollItemArgs<TItem>): void {
    if (this._isAddingNew) {
      this._newRow = item;
      if (!this.getItemByKey(item._key)) {
        this._addNew(item);
        this.totalCount += 1;
      }
      this.currentItem = item;
      this._onEditing(item, true, false);
      this._onItemAdded(item);
    }
  }

  private _sourceAdding({ item }: ICollItemArgs<TItem>): void {
    if (this._isAddingNew) {
      this._onItemAdding(item);
    }
  }

  protected _bindDS(): void {
    const ds = this._dataSource;
    const options: [string, this, TPriority] = [this.uniqueID, this, TPriority.AboveNormal];
    ds.addOnCollChanged(this._onDSCollectionChanged, ...options);
    ds.addOnBeginEdit(this._sourceBeginEdit, ...options);
    ds.addOnEndEdit(this._sourceEndEdit, ...options);
    ds.addOnErrorsChanged(this._sourceErrorsChanged, ...options);
    ds.addOnStatusChanged(this._onDSStatusChanged, ...options);
    ds.addOnItemDeleting(this._sourceDeleting, ...options);
    ds.addOnItemAdded(this._sourceAdded, ...options);
    ds.addOnItemAdding(this._sourceAdding, ...options);
  }

  protected _unbindDS(): void {
    this._dataSource.objEvents.offNS(this.uniqueID);
  }

  // The collection interface omits the framework's internal editing and formatting API.
  private get _source(): BaseCollection<TItem> {
    return this._dataSource as BaseCollection<TItem>;
  }

  protected override _checkCurrentChanging(newCurrent: TItem | null): void {
    if (this._rebuilding) {
      return;
    }
    const ds = this._dataSource;
    try {
      const item = this._source._getInternal().getEditingItem();
      if (item && newCurrent !== item) {
        ds.endEdit();
      }
    } catch (ex) {
      ds.cancelEdit();
      ERROR.reThrow(ex, this.handleError(ex, this));
    }
  }

  protected override _onPageSizeChanged(): void {
    if (this.isPagingEnabled) {
      void utils.async.observeReported(this._refresh("Refresh"));
    }
  }

  protected override _onPageChanged(): void {
    if (!this._rebuilding) {
      void utils.async.observeReported(this._refresh("PageChange"));
    }
  }

  protected override _clear(reason: COLL_CHANGE_REASON, oper: COLL_CHANGE_OPER = "None"): void {
    const rebuilding = this._rebuilding;
    this._rebuilding ??= "refresh";
    try {
      super._clear(reason, oper);
      if (this._rebuilding !== "preserve" && reason !== "PageChange") {
        this.pageIndex = 0;
        if (reason !== "Sorting") {
          this.totalCount = 0;
        }
      }
    } finally {
      this._rebuilding = rebuilding;
    }
  }

  /** Creates a collection item from its aspect. */
  itemFactory(_aspect: ItemAspect): TItem {
    throw new Error("Not implemented");
  }

  protected _createNew(): TItem {
    throw new Error("Not implemented");
  }

  /** Formats a field value for framework consumers. */
  override _getStrValue(val: unknown, fieldInfo: IFieldInfo): string | null {
    return this._source._getInternal().getStrValue(val, fieldInfo);
  }

  /** Lists the fields available on records in this set. */
  override getFieldNames(): string[] {
    return this._dataSource.getFieldNames();
  }

  /** Looks up metadata for a named field. */
  override getFieldInfo(fieldName: string): IFieldInfo {
    return this._dataSource.getFieldInfo(fieldName);
  }

  /** Lists metadata for the available fields. */
  override getFieldInfos(): IFieldInfo[] {
    return this._dataSource.getFieldInfos();
  }

  /** Returns field metadata indexed by name. */
  override getFieldMap(): IIndexer<IFieldInfo> {
    return this._dataSource.getFieldMap();
  }

  /** Registers a listener for completed view refreshes. */
  addOnViewRefreshed(fn: TEventHandler<any>, nmspace?: string): void {
    this.objEvents.on(VIEW_EVENTS.refreshed, fn, nmspace);
  }

  /** Removes matching listeners for completed view refreshes. */
  offOnViewRefreshed(nmspace?: string): void {
    this.objEvents.off(VIEW_EVENTS.refreshed, nmspace);
  }

  /** Adds existing items to this view without clearing its current contents. */
  appendItems(items: ReadonlyArray<TItem>): TItem[] {
    if (this.getIsStateDirty()) {
      return [];
    }
    return this._fillItems({ items, reason: "None", clear: false, isAppend: true });
  }

  /** Starts a new item through the source collection. */
  override addNew(): TItem {
    this._isAddingNew = true;
    try {
      return this._dataSource.addNew();
    } finally {
      this._isAddingNew = false;
    }
  }

  /** Removes the record from this view while preserving source validation errors. */
  override removeItem(item: TItem): void {
    const oldPos = this._removeItem(item);
    if (oldPos < 0) {
      return;
    }
    if (item === this._getEditingItem()) {
      this._syncEditingItem(null);
    }
    this.totalCount -= 1;
    this._resetCurrent(oldPos);
  }

  /** Delegates to the configured sort handler or sorts the view locally. */
  override sort(fieldNames: string[], sortOrder: SORT_ORDER): Promise<unknown> {
    if (this._fn_sortHandler) {
      return this._fn_sortHandler(fieldNames, sortOrder);
    } else {
      return this.sortLocal(fieldNames, sortOrder);
    }
  }

  /** Reorders the view on a later turn using the supplied fields. */
  override sortLocal(fieldNames: string[], sortOrder: SORT_ORDER): Promise<void> {
    this._fn_sort = this._getSortFn(fieldNames, sortOrder);
    return utils.async.delay(() => this._refreshSync("Sorting"));
  }

  /** Clears the visible items from this view. */
  override clear(): void {
    this._clear("Refresh", "None");
  }

  /** Schedules a rebuild and shares the pending promise with other refresh requests. */
  refresh(): Promise<void> {
    return this._refresh("Refresh");
  }

  /** Rebuilds the view immediately using its current filter and order. */
  refreshSync(): void {
    this._refreshSync("Refresh");
  }

  /** Validation errors available to the view. */
  override get errors(): Errors<TItem> {
    return this._source.errors;
  }

  /** Report source errors only for records visible in this view. */
  override getItemsWithErrors(): TItem[] {
    const errors = this.errors;
    return this.items.filter(item => errors.hasErrors(item));
  }

  /** Collection that owns the items displayed by this view. */
  get dataSource(): ICollection<TItem> {
    return this._dataSource;
  }

  /** Limits results to the selected page. Changing this flag schedules a refresh. */
  override get isPagingEnabled(): boolean {
    return this.options.enablePaging;
  }
  override set isPagingEnabled(v: boolean) {
    if (this.options.enablePaging !== v) {
      this.options.enablePaging = v;
      this.objEvents.raiseProp("isPagingEnabled");
      void utils.async.observeReported(this._refresh("None"));
    }
  }

  /** Operations allowed on the source items. */
  override get permissions(): IPermissions {
    return this._dataSource.permissions;
  }

  /** Selects items for display. Replacing the predicate schedules a refresh. */
  get fn_filter(): ((item: TItem) => boolean) | null {
    return this._fn_filter;
  }
  set fn_filter(v) {
    if (this._fn_filter !== v) {
      this._fn_filter = v;
      void utils.async.observeReported(this._refresh("None"));
    }
  }

  /** Orders visible items. Replacing the comparator schedules a sort. */
  get fn_sort(): ((item1: TItem, item2: TItem) => number) | null {
    return this._fn_sort;
  }
  set fn_sort(v) {
    if (this._fn_sort !== v) {
      this._fn_sort = v;
      void utils.async.observeReported(this._refresh("Sorting"));
    }
  }

  /** Supplies items for the view. Changing the provider schedules a refresh. */
  get fn_itemsProvider(): ((ds: ICollection<TItem>) => TItem[]) | null {
    return this._fn_itemsProvider;
  }
  set fn_itemsProvider(v) {
    if (this._fn_itemsProvider !== v) {
      this._fn_itemsProvider = v;
      void utils.async.observeReported(this._refresh("Refresh"));
    }
  }

  /** Overrides local sorting. Changing the handler schedules a refresh. */
  get fn_sortHandler(): ((this: DataView<TItem>, fieldNames: string[], sortOrder: SORT_ORDER) => Promise<unknown>) | null {
    return this._fn_sortHandler;
  }
  set fn_sortHandler(v) {
    if (this._fn_sortHandler !== v) {
      this._fn_sortHandler = v;
      void utils.async.observeReported(this._refresh("Refresh"));
    }
  }

  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return !this.dataSource ? "DataView" : ("DataView For " + this.dataSource.toString());
  }
}

/** View over the common collection item interface. */
export type TDataView = DataView;
