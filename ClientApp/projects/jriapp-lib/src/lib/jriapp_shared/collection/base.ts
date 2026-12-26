/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ERRS } from "../../lang";
import { AbortError, ValidationError } from "../errors";
import { IIndexer, IValidationInfo, TEventHandler, TPriority, TPropChangedHandler } from "../int";
import { BaseObject, IBaseObject } from "../object";
import { runAll } from "../utils/run-all";
import { Utils } from "../utils/utils";
import { WaitQueue } from "../utils/waitqueue";
import { ItemAspect } from "./aspect";
import { Errors } from "./errors";
import { COLL_CHANGE_OPER, COLL_CHANGE_REASON, ITEM_STATUS, SORT_ORDER } from "./const";
import {
  ICancellableArgs, ICollChangedArgs,
  ICollEndEditArgs, ICollFillArgs, ICollItemArgs, ICollItemStatusArgs,
  ICollValidateFieldArgs, ICollValidateItemArgs,
  ICollection, ICollectionItem, ICollectionOptions,
  ICommitChangesArgs, ICurrentChangingArgs, IFieldInfo, IInternalCollMethods, IItemAddedArgs, IPageChangingArgs, IPermissions
} from "./int";
import { CollUtils, ValueUtils } from "./utils";


const utils = Utils, { forEach, getNewID, Indexer } = utils.core,
  { format, startsWith } = utils.str, { isArray, isUndefined } = utils.check,
  sys = utils.sys, { stringifyValue } = ValueUtils, { getObjectField } = CollUtils;


// REPLACE DUMMY IMPLEMENTATIONS
sys.isCollection = (obj: any): obj is ICollection<any> => {
  return (!!obj && obj instanceof BaseCollection);
};

const enum COLL_EVENTS {
  begin_edit = "beg_edit",
  end_edit = "end_edit",
  before_begin_edit = "before_be",
  before_end_edit = "before_ee",
  collection_changed = "coll_changed",
  fill = "fill",
  item_deleting = "item_deleting",
  item_adding = "item_adding",
  item_added = "item_added",
  validate_field = "validate_field",
  validate_item = "validate_item",
  current_changing = "current_changing",
  page_changing = "page_changing",
  errors_changed = "errors_changed",
  status_changed = "status_changed",
  clearing = "clearing",
  cleared = "cleared",
  commit_changes = "commit_changes"
}

export { Errors } from "./errors";

function compareValues(a: unknown, b: unknown): number {
  if (a == null || b == null) {
    return a == null ? (b == null ? 0 : -1) : 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** BaseCollection manages ordered items, selection, editing and change notifications. */
export abstract class BaseCollection<TItem extends ICollectionItem = ICollectionItem> extends BaseObject implements ICollection<TItem> {
  private _uniqueID: string;
  private _perms: IPermissions;
  private _options: ICollectionOptions;
  private _errors: Errors<TItem>;
  private _pkInfo: IFieldInfo[] | null;
  private _isLoading: boolean;
  private _EditingItem: TItem | null;
  private _totalCount: number;
  private _pageIndex: number;
  private _items: TItem[];
  private _itemsByKey: IIndexer<TItem>;
  private _currentPos: number;
  private _isUpdating: boolean;
  private _waitQueue: WaitQueue | null;
  private _internal: IInternalCollMethods<TItem>;

  constructor() {
    super();
    const self = this;
    this._uniqueID = getNewID("coll");
    this._options = { enablePaging: false, pageSize: 50 };
    this._isLoading = false;
    this._isUpdating = false;

    this._EditingItem = null;
    this._perms = { canAddRow: true, canEditRow: true, canDeleteRow: true, canRefreshRow: false };
    // includes stored on server
    this._totalCount = 0;
    this._pageIndex = 0;
    this._items = [];
    this._itemsByKey = Indexer();
    this._currentPos = -1;
    this._errors = new Errors(this);
    this._pkInfo = null;
    this._waitQueue = new WaitQueue(this);
    this._internal = {
      setIsLoading: (v: boolean) => {
        self._setIsLoading(v);
      },
      withSuspendedEdit: action => {
        const editing = this._EditingItem;
        if (!editing) {
          return action();
        }
        const current = this.currentItem;
        this._EditingItem = null;
        try {
          action();
        } finally {
          if (!this._EditingItem && !editing.getIsStateDirty() && !editing._aspect.isDetached) {
            this.currentItem = current;
            this._EditingItem = editing;
            this._onEditingChanged();
            editing.objEvents.raiseProp("isEditing");
          }
        }
      },
      getEditingItem: () => {
        return self._getEditingItem();
      },
      getStrValue: (val: any, fieldInfo: IFieldInfo) => {
        return self._getStrValue(val, fieldInfo);
      },
      onBeforeEditing: (item: TItem, isBegin: boolean, isCanceled: boolean) => {
        self._onBeforeEditing(item, isBegin, isCanceled);
      },
      onEditing: (item: TItem, isBegin: boolean, isCanceled: boolean) => {
        self._onEditing(item, isBegin, isCanceled);
      },
      onCommitChanges: (item: TItem, isBegin: boolean, isRejected: boolean, status: ITEM_STATUS) => {
        self._onCommitChanges(item, isBegin, isRejected, status);
      },
      onItemDeleting: (args: ICancellableArgs<TItem>) => {
        return self._onItemDeleting(args);
      },
      onErrorsChanged: (args: ICollItemArgs<TItem>) => {
        self.objEvents.raise(COLL_EVENTS.errors_changed, args);
      },
      validateItemField: (args: ICollValidateFieldArgs<TItem>) => {
        self.objEvents.raise(COLL_EVENTS.validate_field, args);
        return (!!args.errors && args.errors.length > 0) ? <IValidationInfo>{ fieldName: args.fieldName, errors: args.errors } : null;
      },
      validateItem: (args: ICollValidateItemArgs<TItem>) => {
        self.objEvents.raise(COLL_EVENTS.validate_item, args);
        return (!!args.result && args.result.length > 0) ? args.result : <IValidationInfo[]>[];
      }
    };
  }
  /** Releases resources held by this object and its event subscriptions. */
  override dispose(): void {
    // Derived collections may already have called setDisposing().
    const queue = this._waitQueue;
    if (!queue) {
      return;
    }
    this.setDisposing();
    this._waitQueue = null;
    runAll(
      () => queue.dispose(),
      () => this.clear(),
      () => {
        // A clearing listener can fail before the normal detach step.
        if (this._items.length) {
          this._EditingItem = null;
          this._currentPos = -1;
          this.releaseItems();
        }
      },
      () => this.releaseResources(),
      () => super.dispose()
    );
  }

  protected releaseResources(): void {
    // Subclasses can release dependencies needed by clear().
  }
  /** Creates a field descriptor with default settings. */
  static getEmptyFieldInfo(fieldName: string): IFieldInfo {
    const fieldInfo: IFieldInfo = {
      fieldName: fieldName,
      isPrimaryKey: 0,
      dataType: 'None',
      isNullable: true,
      maxLength: -1,
      isReadOnly: false,
      isAutoGenerated: false,
      allowClientDefault: false,
      dateConversion: 'None',
      fieldType: 'ClientOnly',
      isNeedOriginal: false,
      range: null,
      regex: null,
      nested: null,
      dependentOn: null,
      fullName: null
    };
    return fieldInfo;
  }
  // overriden in DataView class!!!
  protected _isOwnsItems(): boolean {
    return true;
  }
  protected _setInternal<T extends IInternalCollMethods<TItem>>(internal: T) {
    this._internal = internal;
  }
  protected _getPKFieldInfos(): IFieldInfo[] {
    if (!!this._pkInfo) {
      return this._pkInfo;
    }
    const fldMap = this.getFieldMap(), pk: IFieldInfo[] = [];
    forEach(fldMap, (fldName) => {
      if (fldMap[fldName].isPrimaryKey > 0) {
        pk.push(fldMap[fldName]);
      }
    });
    pk.sort((a, b) => {
      return a.isPrimaryKey - b.isPrimaryKey;
    });
    this._pkInfo = pk;
    return this._pkInfo;
  }
  protected _checkCurrentChanging(_newCurrent: TItem | null): void {
    try {
      this.endEdit();
    } catch (ex) {
      utils.err.reThrow(ex, this.handleError(ex, this));
    }
  }
  protected _onCurrentChanging(newCurrent: TItem | null): void {
    this._checkCurrentChanging(newCurrent);
    this.objEvents.raise(COLL_EVENTS.current_changing, <ICurrentChangingArgs<TItem>>{ newCurrent: newCurrent });
  }
  protected _onCurrentChanged(): void {
    this.objEvents.raiseProp("currentItem");
  }
  protected _onCountChanged(): void {
    this.objEvents.raiseProp("count");
  }
  protected _onEditingChanged(): void {
    this.objEvents.raiseProp("isEditing");
  }
  // occurs when item status Changed (not used in simple collections)
  protected _onItemStatusChanged(item: TItem, oldStatus: ITEM_STATUS): void {
    this.objEvents.raise(COLL_EVENTS.status_changed, <ICollItemStatusArgs<TItem>>{ item: item, oldStatus: oldStatus, key: item._key });
  }
  protected _onCollectionChanged(args: ICollChangedArgs<TItem>): void {
    this.objEvents.raise(COLL_EVENTS.collection_changed, args);
  }
  protected _onFillEnd(args: ICollFillArgs<TItem>): void {
    this.objEvents.raise(COLL_EVENTS.fill, args);
  }
  // new item is being added, but is not in the collection now
  protected _onItemAdding(item: TItem): void {
    const args: ICancellableArgs<TItem> = { item: item, isCancel: false };
    this.objEvents.raise(COLL_EVENTS.item_adding, args);
    if (args.isCancel) {
      utils.err.throwDummy(new Error("operation canceled"));
    }
  }
  // new item has been added and now is in editing state and is currentItem
  protected _onItemAdded(item: TItem): void {
    const args: IItemAddedArgs<TItem> = { item: item, isAddNewHandled: false };
    this.objEvents.raise(COLL_EVENTS.item_added, args);
  }
  protected _addNew(item: TItem): number {
    try {
      this.endEdit();
    } catch (ex) {
      utils.err.reThrow(ex, this.handleError(ex, this));
    }
    if (!!this.getItemByKey(item._key)) {
      throw new Error(ERRS.ERR_ITEM_IS_ATTACHED);
    }
    const pos = this._appendItem(item);
    this._onAddNew(item);
    this._onCountChanged();
    this.changePosition(pos, item);
    return pos;
  }
  protected _onAddNew(item: TItem): void {
    item._aspect._setIsAttached(true);
    const args = {
      changeType: 'Add',
      reason: 'None',
      oper: 'AddNew',
      items: [item],
      new_key: item._key
    } as const;
    this._onCollectionChanged(args);
  }
  protected _onRemoved(item: TItem): void {
    try {
      this._onCollectionChanged({
        changeType: 'Remove',
        reason: 'None',
        oper: 'Remove',
        items: [item],
        old_key: item._key
      } as const);
    } finally {
      this._onCountChanged();
    }
  }
  protected _onPageSizeChanged(): void {
    // noop
  }
  protected _onPageChanging(): boolean {
    const args: IPageChangingArgs = { page: this.pageIndex, isCancel: false };
    this.objEvents.raise(COLL_EVENTS.page_changing, args);
    if (!args.isCancel && this._isOwnsItems()) {
      try {
        this.endEdit();
      } catch (ex) {
        utils.err.reThrow(ex, this.handleError(ex, this));
      }
    }
    return !args.isCancel;
  }
  protected _onPageChanged(): void {
    // noop
  }
  protected _setCurrentItem(item: TItem | null): void {
    if (!item) {
      if (this._currentPos !== -1) {
        this.changePosition(-1, null);
      }
      return;
    }
    if (item._aspect.isDetached) {
      throw new Error(ERRS.ERR_ITEM_IS_DETACHED);
    }
    const pos = this._items.indexOf(item);
    if (pos < 0 || this.getItemByKey(item._key) !== item) {
      throw new Error(ERRS.ERR_ITEM_IS_NOTFOUND);
    }
    if (pos !== this._currentPos) {
      this.changePosition(pos, item);
    }
  }
  protected _getEditingItem(): TItem | null {
    return this._EditingItem;
  }

  /** Mirrors an existing edit after rebuilding a view without starting another edit. */
  protected _syncEditingItem(item: TItem | null): void {
    if (this._EditingItem !== item) {
      this._EditingItem = item;
      this._onEditingChanged();
    }
  }
  protected _getStrValue(val: any, fieldInfo: IFieldInfo): string | null {
    return stringifyValue(val, fieldInfo.dataType);
  }
  protected _onBeforeEditing(item: TItem, isBegin: boolean, isCanceled: boolean): void {
    if (this._isUpdating) {
      return;
    }
    if (isBegin) {
      this.objEvents.raise(COLL_EVENTS.before_begin_edit, <ICollItemArgs<TItem>>{ item: item });
    } else {
      this.objEvents.raise(COLL_EVENTS.before_end_edit, { item: item, isCanceled: isCanceled });
    }
  }
  protected _onEditing(item: TItem, isBegin: boolean, isCanceled: boolean): void {
    if (this._isUpdating) {
      // Suppress notifications without retaining a completed edit.
      if (!isBegin && this._EditingItem === item) {
        this._EditingItem = null;
      }
      return;
    }
    if (isBegin) {
      this._EditingItem = item;
      this.objEvents.raise(COLL_EVENTS.begin_edit, <ICollItemArgs<TItem>>{ item: item });
      this._onEditingChanged();
      if (!!item) {
        item._aspect.objEvents.raiseProp("isEditing");
      }
    } else {
      const oldItem = this._EditingItem;
      this._EditingItem = null;
      this.objEvents.raise(COLL_EVENTS.end_edit, { item: item, isCanceled: isCanceled });
      this._onEditingChanged();
      if (!!oldItem) {
        oldItem._aspect.objEvents.raiseProp("isEditing");
      }
    }
  }
  // used by descendants when commiting submits for items
  protected _onCommitChanges(item: TItem, isBegin: boolean, isRejected: boolean, status: ITEM_STATUS): void {
    this.objEvents.raise(COLL_EVENTS.commit_changes, <ICommitChangesArgs<TItem>>{ item: item, isBegin: isBegin, isRejected: isRejected, status: status });
  }
  protected _validateItem(item: TItem): IValidationInfo[] {
    const args: ICollValidateItemArgs<TItem> = { item: item, result: [] };
    this.objEvents.raise(COLL_EVENTS.validate_item, args);
    return (!!args.result && args.result.length > 0) ? args.result : [];
  }
  protected _validateItemField(item: TItem, fieldName: string): IValidationInfo | null {
    const args: ICollValidateFieldArgs<TItem> = { item: item, fieldName: fieldName, errors: <string[]>[] };
    this.objEvents.raise(COLL_EVENTS.validate_field, args);
    return (!!args.errors && args.errors.length > 0) ? { fieldName: fieldName, errors: args.errors } : null;
  }
  protected _onItemDeleting(args: ICancellableArgs<TItem>): boolean {
    this.objEvents.raise(COLL_EVENTS.item_deleting, args);
    return !args.isCancel;
  }
  protected _clear(reason: COLL_CHANGE_REASON, oper: COLL_CHANGE_OPER): void {
    this.objEvents.raise(COLL_EVENTS.clearing, { reason: reason });
    if (this._isOwnsItems()) {
      this.cancelEdit();
      this.rejectChanges();
    }
    this._EditingItem = null;
    this.currentItem = null;
    this.releaseItems();
    if (oper !== 'Fill') {
      this._onCollectionChanged({
        changeType: 'Reset',
        reason: reason,
        oper: oper,
        items: []
      });
    }
    this.objEvents.raise(COLL_EVENTS.cleared, { reason: reason });
    this._onCountChanged();
  }
  private releaseItems(): void {
    const oldItems = this._items;
    this._errors.clear(true);
    this._items = [];
    this._itemsByKey = Indexer();
    if (!oldItems.length || !this._isOwnsItems()) {
      return;
    }
    for (const item of oldItems) {
      item._aspect._setIsAttached(false);
    }
    utils.queue.enque(() => {
      for (const item of oldItems) {
        item.dispose();
      }
    });
  }

  protected _replaceItems(reason: COLL_CHANGE_REASON, oper: COLL_CHANGE_OPER, items: TItem[]): void {
    this._clear(reason, oper);
    this._items = items;
    for (const item of items) {
      this.indexItem(item);
      item._aspect._setIsAttached(true);
    }
  }
  protected _appendItem(item: TItem): number {
    this._items.push(item);
    this.indexItem(item);
    return (this._items.length - 1);
  }
  private indexItem(item: TItem): void {
    this._itemsByKey[item._key] = item;
  }

  protected checkRemap(oldKey: string, newKey: string | null, item: TItem): void {
    if (!newKey) {
      throw new Error(ERRS.ERR_KEY_IS_EMPTY);
    }
    if (this.getItemByKey(oldKey) !== item) {
      throw new Error(ERRS.ERR_ITEM_IS_NOTFOUND);
    }
    const existing = this.lookupItem(newKey);
    if (existing && existing !== item) {
      throw new Error(ERRS.ERR_ITEM_IS_ATTACHED);
    }
  }

  protected _remapItem(oldKey: string, newKey: string, item: TItem): void {
    this.checkRemap(oldKey, newKey, item);
    item._aspect._setKey(newKey);
    delete this._itemsByKey[oldKey];
    this.indexItem(item);
  }
  protected _removeItem(item: TItem): number {
    const key = item._key;
    if (!this.getItemByKey(key)) {
      return -1;
    }
    const oldPos = utils.arr.remove(this._items, item);
    if (oldPos < 0) {
      throw new Error(ERRS.ERR_ITEM_IS_NOTFOUND);
    }
    this._onRemoved(item);
    delete this._itemsByKey[key];
    return oldPos;
  }
  protected _resetCurrent(oldPos: number): void {
    const test = this.getItemByPos(oldPos), curPos = this._currentPos;

    // if detached item was current item
    if (curPos === oldPos) {
      if (!test) { // it was the last item
        this._currentPos = curPos - 1;
      }
      this._onCurrentChanged();
    }

    if (curPos > oldPos) {
      this._currentPos = curPos - 1;
      this._onCurrentChanged();
    }
  }
  protected _waitForProp(prop: string, callback: () => void, groupName?: string, onCancel?: () => void): void {
    if (!this._waitQueue) {
      onCancel?.();
      return;
    }
    this._waitQueue.enQueue({
      onCancel,
      prop: prop,
      groupName: groupName,
      predicate: (val: any) => {
        return !val;
      },
      action: callback,
      actionArgs: [],
      lastWins: !!groupName
    });
  }
  protected _setIsLoading(v: boolean): void {
    if (this._isLoading !== v) {
      this._isLoading = v;
      this.objEvents.raiseProp("isLoading");
    }
  }
  protected abstract _createNew(): TItem;
  /** Creates an item around a collection aspect. */
  abstract itemFactory(aspect: ItemAspect): TItem;
  /** Returns field metadata indexed by name. */
  abstract getFieldMap(): IIndexer<IFieldInfo>;
  /** Lists metadata for the collection's fields. */
  abstract getFieldInfos(): IFieldInfo[];
  /** Exposes coordination methods for aspects and derived collections. */
  _getInternal(): IInternalCollMethods<TItem> {
    return this._internal;
  }
  /** Builds a comparator that tests the requested fields in order. */
  _getSortFn(fieldNames: string[], sortOrder: SORT_ORDER): (a: unknown, b: unknown) => number {
    const direction = sortOrder === "DESC" ? -1 : 1;
    return (a, b) => {
      for (const field of fieldNames) {
        const result = compareValues(sys.resolvePath(a, field), sys.resolvePath(b, field));
        if (result !== 0) {
          return direction * result;
        }
      }
      return 0;
    };
  }
  // override
  /** Checks whether the named property is available. */
  override isHasProp(prop: string): boolean {
    // first check for indexed property name
    if (startsWith(prop, "[")) {
      const res = sys.getProp(this, prop);
      return !isUndefined(res);
    }
    return super.isHasProp(prop);
  }
  /** Finds the metadata for a named field. */
  getFieldInfo(fieldName: string): IFieldInfo {
    const parts = fieldName.split("."), fieldMap = this.getFieldMap();
    let fld = fieldMap[parts[0]];
    if (!fld) {
      throw new Error(`getFieldInfo - the Collection: ${this.toString()} does not have field: ${fieldName}`);
    }
    if (parts.length === 1) {
      return fld;
    }

    if (fld.fieldType === 'Object') {
      for (let i = 1; i < parts.length; i += 1) {
        fld = getObjectField(parts[i], fld.nested!);
      }
      return fld;
    }

    throw new Error(format(ERRS.ERR_PARAM_INVALID!, "fieldName", fieldName));
  }
  /** Lists the fields exposed on each item. */
  getFieldNames(): string[] {
    return this.getFieldInfos().map((f) => {
      return f.fieldName;
    });
  }
  /** Restores the values held when editing began. */
  cancelEdit(): void {
    this._EditingItem?._aspect.cancelEdit();
  }
  /** Attempts to finish editing and reports whether the edit succeeded. */
  endEdit(): void {
    let editingItem: TItem;
    if (!!this.isEditing) {
      editingItem = this._EditingItem!;
      if (!editingItem._aspect.endEdit() && editingItem._aspect.getIsHasErrors()) {
        this.handleError(new ValidationError(editingItem._aspect.getAllErrors(), editingItem), editingItem);
        this.cancelEdit();
      }
    }
  }
  /** Lists records that currently have validation messages. */
  getItemsWithErrors(): TItem[] {
    return this._errors.getItemsWithErrors();
  }
  /** Creates an item and starts editing it when adding is permitted. */
  addNew(): TItem {
    let item: TItem, isHandled: boolean;
    item = this._createNew();
    this._onItemAdding(item);
    this._addNew(item);
    try {
      this.currentItem = item;
      item._aspect.beginEdit();
      this._onItemAdded(item);
    } catch (ex) {
      isHandled = this.handleError(ex, this);
      item._aspect.cancelEdit();
      utils.err.reThrow(ex, isHandled);
    }
    return item;
  }
  /** Returns the item at a zero-based position or null outside the collection. */
  getItemByPos(pos: number): TItem | null {
    if (pos < 0 || pos >= this._items.length) {
      return null;
    }
    return this._items[pos];
  }
  /** Looks up a key. Missing keys return undefined at runtime for legacy callers. */
  getItemByKey(key: string): TItem {
    return this.lookupItem(key)!;
  }

  private lookupItem(key: string): TItem | undefined {
    if (!key) {
      throw new Error(ERRS.ERR_KEY_IS_EMPTY);
    }
    return this._itemsByKey[key];
  }
  /** Finds a loaded item by primary key. Supply components in key order as arguments or one array. */
  findByPK(...vals: any[]): TItem | null {
    if (arguments.length === 0) {
      return null;
    }
    const self = this, pkInfo = self._getPKFieldInfos(), arr: string[] = [];
    let key: string, values: any[] = [];
    if (vals.length === 1 && isArray(vals[0])) {
      values = vals[0];
    } else {
      values = vals;
    }
    if (values.length !== pkInfo.length) {
      return null;
    }
    const len = pkInfo.length;
    for (let i = 0; i < len; i += 1) {
      arr.push(self._getStrValue(values[i], pkInfo[i])!);
    }

    key = arr.join(";");
    return self.getItemByKey(key);
  }
  /** Makes the first item current if possible. */
  moveFirst(skipDeleted?: boolean): boolean {
    return this.moveFrom(0, 1, skipDeleted);
  }

  private moveFrom(start: number, step: 1 | -1, skipDeleted = false): boolean {
    for (let pos = start; pos >= 0 && pos < this._items.length; pos += step) {
      const item = this.getItemByPos(pos);
      if (item && !(skipDeleted && item._aspect.isDeleted)) {
        this.changePosition(pos, item);
        return true;
      }
    }
    return false;
  }

  private changePosition(pos: number, item: TItem | null): void {
    this._onCurrentChanging(item);
    this._currentPos = pos;
    this._onCurrentChanged();
  }
  /** Moves the selection back one item. */
  movePrev(skipDeleted?: boolean): boolean {
    return this.moveFrom(this._currentPos - 1, -1, skipDeleted);
  }
  /** Advances the selection by one item. */
  moveNext(skipDeleted?: boolean): boolean {
    return this._currentPos >= 0 && this.moveFrom(this._currentPos + 1, 1, skipDeleted);
  }
  /** Makes the final loaded item current if possible. */
  moveLast(skipDeleted?: boolean): boolean {
    const last = this._items.length - 1;
    return last !== this._currentPos && this.moveFrom(last, -1, skipDeleted);
  }
  /** Selects a zero-based position. Returns false if the position is unchanged or invalid. */
  goTo(pos: number): boolean {
    const item = this.getItemByPos(pos);
    if (!item || pos === this._currentPos) {
      return false;
    }
    this.changePosition(pos, item);
    return true;
  }
  /** Visits the loaded items in collection order. */
  forEach(callback: (item: TItem) => void, thisObj?: any) {
    this._items.forEach(callback, thisObj);
  }
  /** Removes the supplied item from the collection. */
  removeItem(item: TItem): void {
    if (item._aspect.isDetached) {
      return;
    }
    const existing = this.getItemByKey(item._key);
    if (!existing) {
      return;
    }
    if (existing !== item) {
      throw new Error(ERRS.ERR_ITEM_IS_NOTFOUND);
    }
    if (item === this._EditingItem) {
      item._aspect.cancelEdit();
      // Cancelling the first edit of a new row can already remove it.
      if (item._aspect.isDetached || item === this._EditingItem) {
        return;
      }
    }
    try {
      const oldPos = this._removeItem(item);
      this._errors.removeAllErrors(item);
      item._aspect._setIsAttached(false);
      this._resetCurrent(oldPos);
    } finally {
      if (!item.getIsStateDirty()) {
        item.dispose();
      }
    }
  }
  /** Orders by the supplied fields. Service-backed collections may reload data. */
  sort(fieldNames: string[], sortOrder: SORT_ORDER): Promise<unknown> {
    return this.sortLocal(fieldNames, sortOrder);
  }
  /** Restores selection after sorting. Rejects on failure or with AbortError if cancelled. */
  sortLocal(fieldNames: string[], sortOrder: SORT_ORDER): Promise<void> {
    const compare = this._getSortFn(fieldNames, sortOrder);
    return new Promise<void>((resolve, reject) => {
      this.waitForNotLoading(() => {
        try {
          const selected = this.currentItem;
          runAll(
            () => {
              this._setIsLoading(true);
              this._items.sort(compare);
              this._onCollectionChanged({
                changeType: "Reset", reason: "Sorting", oper: "Sort", items: []
              });
            },
            () => this._setIsLoading(false),
            () => {
              this.currentItem = null;
              if (selected && !selected.getIsStateDirty() && this.lookupItem(selected._key) === selected) {
                this.currentItem = selected;
              }
            }
          );
          resolve();
        } catch (error) {
          reject(error);
          // WaitQueue forwards action failures to the owner.
          throw error;
        }
      }, "sorting", () => reject(new AbortError("Sort cancelled")));
    });
  }
  /** Hook for reverting pending changes. The base implementation does nothing. */
  rejectChanges(): void {
    // noop
  }
  /** Removes loaded items from the collection. */
  clear(): void {
    this._clear('None', 'None');
    this.totalCount = 0;
  }
  /** Runs after loading. Calls onCancel instead if the waiting task is replaced or discarded. */
  waitForNotLoading(callback: () => void, groupName: string, onCancel?: () => void): void {
    this._waitForProp("isLoading", callback, groupName, onCancel);
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "BaseCollection";
  }
  /** Registers a listener before the collection is cleared. */
  addOnClearing(fn: TEventHandler<{
    /** Operation that triggered the collection change. */
    reason: COLL_CHANGE_REASON; }>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.clearing, fn, nmspace, context, priority);
  }
  /** Removes matching listeners before the collection is cleared. */
  offOnClearing(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.clearing, nmspace);
  }
  /** Registers a listener after the collection is cleared. */
  addOnCleared(fn: TEventHandler<{
    /** Operation that triggered the collection change. */
    reason: COLL_CHANGE_REASON; }>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.cleared, fn, nmspace, context, priority);
  }
  /** Removes matching listeners after the collection is cleared. */
  offOnCleared(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.cleared, nmspace);
  }
  /** Registers a listener for changes to collection contents or ordering. */
  addOnCollChanged(fn: TEventHandler<ICollChangedArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.collection_changed, fn, nmspace, context, priority);
  }
  /** Removes matching listeners for changes to collection contents or ordering. */
  offOnCollChanged(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.collection_changed, nmspace);
  }
  /** Registers a listener for completed fills. */
  addOnFill(fn: TEventHandler<ICollFillArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.fill, fn, nmspace, context, priority);
  }
  /** Removes matching listeners for completed fills. */
  offOnFill(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.fill, nmspace);
  }
  /** Registers a listener to check an individual field. */
  addOnValidateField(fn: TEventHandler<ICollValidateFieldArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.validate_field, fn, nmspace, context, priority);
  }
  /** Removes matching listeners to check an individual field. */
  offOnValidateField(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.validate_field, nmspace);
  }
  /** Registers a listener to validate a complete item. */
  addOnValidateItem(fn: TEventHandler<ICollValidateItemArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.validate_item, fn, nmspace, context, priority);
  }
  /** Removes matching listeners to validate a complete item. */
  offOnValidateItem(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.validate_item, nmspace);
  }
  /** Registers a listener before an item is deleted. */
  addOnItemDeleting(fn: TEventHandler<ICancellableArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.item_deleting, fn, nmspace, context, priority);
  }
  /** Removes matching listeners before an item is deleted. */
  offOnItemDeleting(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.item_deleting, nmspace);
  }
  /** Registers a listener before an item is added. */
  addOnItemAdding(fn: TEventHandler<ICancellableArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.item_adding, fn, nmspace, context, priority);
  }
  /** Removes matching listeners before an item is added. */
  offOnItemAdding(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.item_adding, nmspace);
  }
  /** Registers a listener after insertion. */
  addOnItemAdded(fn: TEventHandler<IItemAddedArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.item_added, fn, nmspace, context, priority);
  }
  /** Removes matching listeners after insertion. */
  offOnItemAdded(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.item_added, nmspace);
  }
  /** Registers a listener before the current selection changes. */
  addOnCurrentChanging(fn: TEventHandler<ICurrentChangingArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.current_changing, fn, nmspace, context, priority);
  }
  /** Removes matching listeners before the current selection changes. */
  offOnCurrentChanging(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.current_changing, nmspace);
  }
  /** Registers a listener before navigating to another page. */
  addOnPageChanging(fn: TEventHandler<IPageChangingArgs>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.page_changing, fn, nmspace, context, priority);
  }
  /** Removes matching listeners before navigating to another page. */
  offOnPageChanging(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.page_changing, nmspace);
  }
  /** Registers a listener for validation message changes. */
  addOnErrorsChanged(fn: TEventHandler<ICollItemArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.errors_changed, fn, nmspace, context, priority);
  }
  /** Removes matching listeners for validation message changes. */
  offOnErrorsChanged(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.errors_changed, nmspace);
  }
  /** Registers a listener when editing begins. */
  addOnBeginEdit(fn: TEventHandler<ICollItemArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.begin_edit, fn, nmspace, context, priority);
  }
  /** Removes matching listeners when editing begins. */
  offOnBeginEdit(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.begin_edit, nmspace);
  }
  /** Registers a listener when editing finishes. */
  addOnEndEdit(fn: TEventHandler<ICollEndEditArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.end_edit, fn, nmspace, context, priority);
  }
  /** Removes matching listeners when editing finishes. */
  offOnEndEdit(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.end_edit, nmspace);
  }
  /** Registers a listener before editing begins. */
  addOnBeforeBeginEdit(fn: TEventHandler<ICollItemArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.before_begin_edit, fn, nmspace, context, priority);
  }
  /** Removes matching listeners before editing begins. */
  offOnBeforeBeginEdit(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.before_begin_edit, nmspace);
  }
  /** Registers a listener before editing ends. */
  addOnBeforeEndEdit(fn: TEventHandler<ICollEndEditArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.before_end_edit, fn, nmspace, context, priority);
  }
  /** Removes listeners registered before an edit ends. */
  removeBeforeOnEndEdit(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.before_end_edit, nmspace);
  }
  /** Registers a listener for acceptance and rollback of edits. */
  addOnCommitChanges(fn: TEventHandler<ICommitChangesArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.commit_changes, fn, nmspace, context, priority);
  }
  /** Removes matching listeners for acceptance and rollback of edits. */
  offOnCommitChanges(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.commit_changes, nmspace);
  }
  /** Registers a listener for item status transitions. */
  addOnStatusChanged(fn: TEventHandler<ICollItemStatusArgs<TItem>>, nmspace?: string, context?: IBaseObject, priority?: TPriority) {
    this.objEvents.on(COLL_EVENTS.status_changed, fn, nmspace, context, priority);
  }
  /** Removes matching listeners for item status transitions. */
  offOnStatusChanged(nmspace?: string) {
    this.objEvents.off(COLL_EVENTS.status_changed, nmspace);
  }
  /** Registers a listener for page navigation. */
  addOnPageIndexChanged(handler: TPropChangedHandler, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.onProp("pageIndex", handler, nmspace, context);
  }
  /** Registers a listener for changes to the rows per page. */
  addOnPageSizeChanged(handler: TPropChangedHandler, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.onProp("pageSize", handler, nmspace, context);
  }
  /** Registers a listener for changes in the total matching count. */
  addOnTotalCountChanged(handler: TPropChangedHandler, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.onProp("totalCount", handler, nmspace, context);
  }
  /** Registers a listener after the selection changes. */
  addOnCurrentChanged(handler: TPropChangedHandler, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.onProp("currentItem", handler, nmspace, context);
  }
  /** Validation messages for items in this collection. */
  get errors(): Errors<TItem> {
    return this._errors;
  }
  /** Configuration used by this collection. */
  get options(): ICollectionOptions {
    return this._options;
  }
  /** Records currently held in collection order. */
  get items(): TItem[] {
    return this._items;
  }
  /** Zero-based position of the current item. */
  get currentPos(): number {
    return this._currentPos;
  }
  /** Selected record or null. Assign a loaded item to move the selection. */
  get currentItem(): TItem | null {
    return this.getItemByPos(this._currentPos);
  }
  set currentItem(v: TItem | null) {
    this._setCurrentItem(v);
  }
  /** Number of items currently loaded. */
  get count(): number {
    return this._items.length;
  }
  /** Total matching records. Changing it notifies observers of both total and page counts. */
  get totalCount(): number {
    return this._totalCount;
  }
  set totalCount(v: number) {
    if (v !== this._totalCount) {
      this._totalCount = v;
      this.objEvents.raiseProp("totalCount");
      this.objEvents.raiseProp("pageCount");
    }
  }
  /** Maximum rows per page. Changing it triggers page-size notifications. */
  get pageSize(): number {
    return this._options.pageSize;
  }
  set pageSize(v: number) {
    if (this._options.pageSize !== v) {
      this._options.pageSize = v;
      this.objEvents.raiseProp("pageSize");
      this._onPageSizeChanged();
    }
  }
  /** Zero-based page to display. Disabled paging, a negative index or a cancelled page change leaves it unchanged. */
  get pageIndex(): number {
    return this._pageIndex;
  }
  set pageIndex(v: number) {
    if (v !== this._pageIndex && this.isPagingEnabled) {
      if (v < 0) {
        return;
      }
      if (!this._onPageChanging()) {
        return;
      }
      this._pageIndex = v;
      this._onPageChanged();
      this.objEvents.raiseProp("pageIndex");
    }
  }
  /** Number of pages for the current total and page size. */
  get pageCount(): number {
    const rowCount = this.totalCount, rowPerPage = this.pageSize;
    let result: number;

    if ((rowCount === 0) || (rowPerPage === 0)) {
      return 0;
    }

    if ((rowCount % rowPerPage) === 0) {
      result = (rowCount / rowPerPage);
    } else {
      result = (rowCount / rowPerPage);
      result = Math.floor(result) + 1;
    }
    return result;
  }
  /** Whether the collection uses pages. */
  get isPagingEnabled(): boolean {
    return this._options.enablePaging;
  }
  /** Whether an edit session is open. */
  get isEditing(): boolean {
    return !!this._EditingItem;
  }
  /** Whether a load is in progress. */
  get isLoading(): boolean {
    return this._isLoading;
  }
  /** Signals a batch update. Changes notify property listeners. */
  get isUpdating(): boolean {
    return this._isUpdating;
  }
  set isUpdating(v: boolean) {
    if (this._isUpdating !== v) {
      this._isUpdating = v;
      this.objEvents.raiseProp("isUpdating");
    }
  }
  /** Operations the caller may perform on the collection. */
  get permissions(): IPermissions {
    return this._perms;
  }
  /** Identifier that distinguishes this instance from other collections. */
  get uniqueID(): string {
    return this._uniqueID;
  }
}
