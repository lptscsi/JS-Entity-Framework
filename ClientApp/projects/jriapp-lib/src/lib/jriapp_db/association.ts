/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  BaseObject,
  Debounce,
  LocaleERRS as ERRS,
  IIndexer, TPriority,
  Utils
} from "../jriapp_shared";
import {
  ITEM_STATUS
} from "../jriapp_shared/collection/const";
import {
  ICollChangedArgs, IFieldInfo
} from "../jriapp_shared/collection/int";
import { DELETE_ACTION } from "./const";
import { DbContext } from "./dbcontext";
import { DBSET_EVENTS, DbSet } from "./dbset";
import { IAssocConstructorOptions, IEntityItem } from "./int";

const utils = Utils, { format } = utils.str, { getNewID, extend, Indexer } = utils.core, arrHelper = utils.arr;

/** Association links records in two sets through matching key fields. */
export class Association extends BaseObject {
  private _uniqueID: string;
  private _name: string;
  private _dbContext: DbContext;
  private _onDeleteAction: DELETE_ACTION;
  private _parentDS: DbSet;
  private _childDS: DbSet;
  private _parentFldInfos: IFieldInfo[];
  private _childFldInfos: IFieldInfo[];
  private _parentToChildrenName: string;
  private _childToParentName: string;
  private _parentMap: IIndexer<IEntityItem>;
  private _childMap: IIndexer<IEntityItem[]>;
  // Reverse indexes isolate nested edits and also make duplicate additions constant time.
  private _parentKeys = new WeakMap<IEntityItem, string>();
  private _childKeys = new WeakMap<IEntityItem, string>();
  private _debounce: Debounce | null;
  private _notifyBound: () => void;
  private _changed: {
    [key: string]: {
      children: IIndexer<IEntityItem>;
      parent: IEntityItem | null;
    };
  };

  constructor(options: IAssocConstructorOptions) {
    super();
    this._uniqueID = getNewID("ass");
    const opts: IAssocConstructorOptions = extend({
      dbContext: null,
      parentName: "",
      childName: "",
      parentKeyFields: [],
      childKeyFields: [],
      parentToChildrenName: null,
      childToParentName: null,
      name: this._uniqueID,
      onDeleteAction: "NoAction"
    }, options);

    this._name = opts.name;
    this._dbContext = opts.dbContext;
    this._onDeleteAction = opts.onDeleteAction;
    this._parentDS = opts.dbContext.getDbSet(opts.parentName);
    this._childDS = opts.dbContext.getDbSet(opts.childName);
    this._parentFldInfos = opts.parentKeyFields.map((name) => {
      return this._parentDS.getFieldInfo(name);
    });
    this._childFldInfos = opts.childKeyFields.map((name) => {
      return this._childDS.getFieldInfo(name);
    });
    this._parentToChildrenName = opts.parentToChildrenName;
    this._childToParentName = opts.childToParentName;
    this._parentMap = Indexer();
    this._childMap = Indexer();
    this._bindParentDS();
    const parentKeys = this._mapParentItems(this._parentDS.items);
    this._bindChildDS();
    const childKeys = this._mapChildren(this._childDS.items);
    this._debounce = new Debounce();
    this._changed = Indexer();
    this._notifyBound = this._notify.bind(this);
    this._notifyParentChanged(parentKeys);
    this._notifyChildrenChanged(childKeys);
  }

  /** Releases relationship indexes and subscriptions to both sets. */
  override dispose(): void {
    if (this.getIsDisposed()) {
      return;
    }
    this.setDisposing();
    this._debounce!.dispose();
    this._debounce = null;
    this._changed = Indexer();
    this._unbindParentDS();
    this._unbindChildDS();
    this._parentMap = Indexer();
    this._parentKeys = new WeakMap();
    this._childMap = Indexer();
    this._childKeys = new WeakMap();
    this._parentFldInfos = [];
    this._childFldInfos = [];
    super.dispose();
  }

  /** Passes failures to the owning error handler and reports whether they were handled. */
  public override handleError(error: unknown, source: unknown): boolean {
    return (!this._dbContext) ? super.handleError(error, source) : this._dbContext.handleError(error, source);
  }
  protected _bindParentDS(): void {
    this._bind(this._parentDS, true);
  }

  protected _bindChildDS(): void {
    this._bind(this._childDS, false);
  }

  private _bind(ds: DbSet, parent: boolean): void {
    if (!ds) {
      return;
    }
    const options: [string, undefined, TPriority] = [this._uniqueID, undefined, TPriority.High];
    const edit = (item: IEntityItem, begin: boolean, canceled: boolean) =>
      parent ? this._onParentEdit(item, begin, canceled) : this._onChildEdit(item, begin, canceled);
    ds.objEvents.on(DBSET_EVENTS.refreshed, ({ item }: { item: IEntityItem }) => {
      parent ? this._checkParentFKey(item) : this._checkChildFKey(item);
    }, ...options);
    ds.addOnCollChanged(args => parent ? this._onParentCollChanged(args) : this._onChildCollChanged(args), ...options);
    ds.addOnBeginEdit(({ item }) => edit(item, true, false), ...options);
    ds.addOnEndEdit(({ item, isCanceled }) => edit(item, false, isCanceled), ...options);
    ds.addOnStatusChanged(({ item, oldStatus }) => {
      if (parent) {
        this._onParentStatusChanged(item, oldStatus);
      } else {
        this._onChildStatusChanged(item, oldStatus);
      }
    }, ...options);
    ds.addOnCommitChanges(({ item, isBegin, isRejected, status }) => {
      if (parent) {
        this._onParentCommitChanges(item, isBegin, isRejected, status);
      } else {
        this._onChildCommitChanges(item, isBegin, isRejected, status);
      }
    }, ...options);
  }

  private _commit(item: IEntityItem, begin: boolean, rejected: boolean, status: ITEM_STATUS, parent: boolean): void {
    if (!begin) {
      return parent ? this._checkParentFKey(item) : this._checkChildFKey(item);
    }
    // Disposed items have no matching commit-end event.
    if ((rejected && status === "Added") || (!rejected && status === "Deleted")) {
      const key = parent ? this._unMapParentItem(item) : this._unMapChildItem(item);
      if (key) {
        parent ? this._notifyParentChanged([key]) : this._notifyChildrenChanged([key]);
      }
      return;
    }
    parent ? this._storeParentFKey(item) : this._storeChildFKey(item);
  }

  protected _onParentCollChanged(args: ICollChangedArgs<IEntityItem>): void {
    switch (args.changeType) {
      case "Reset":
        return this._notifyParentChanged(this.refreshParentMap());
      case "Add":
        return this._notifyParentChanged(this._mapParentItems(args.items));
      case "Remove":
        return this._notifyParentChanged(this._removeItems(args.items, item => this._unMapParentItem(item)));
      case "Remap": {
        const item = args.items[0];
        if (args.old_key && item) {
          this._checkParentFKey(item);
        }
        return;
      }
      default:
        throw new Error(format(ERRS.ERR_COLLECTION_CHANGETYPE_INVALID!, args.changeType));
    }
  }

  protected _onParentEdit(item: IEntityItem, isBegin: boolean, isCanceled: boolean): void {
    if (isBegin) {
      this._storeParentFKey(item);
    } else if (!isCanceled) {
      this._checkParentFKey(item);
    }
  }

  protected _onParentCommitChanges(item: IEntityItem, isBegin: boolean, isRejected: boolean, status: ITEM_STATUS): void {
    this._commit(item, isBegin, isRejected, status, true);
  }

  protected _storeParentFKey(item: IEntityItem): void {
    if (!this._parentKeys.has(item)) {
      const key = this._parentKey(item);
      if (key && this._parentMap[key] === item) {
        this._parentKeys.set(item, key);
      }
    }
  }

  protected _checkParentFKey(item: IEntityItem): void {
    const previous = this._parentKeys.get(item);
    const current = this._parentKey(item);
    if (previous === current || item._aspect.status === "Deleted") {
      return;
    }
    if (previous) {
      this._notifyChanged([previous], [previous]);
      this._unMapParentItem(item);
    }
    if (current) {
      this._mapParentItems([item]);
      this._notifyChanged([current], [current]);
    }
  }

  protected _onParentStatusChanged(item: IEntityItem, _oldStatus: ITEM_STATUS): void {
    if (item._aspect.status !== "Deleted") {
      return;
    }
    const key = this._unMapParentItem(item);
    if (key) {
      this._notifyParentChanged([key]);
    }
    if (this.onDeleteAction === "NoAction") {
      return;
    }
    // Both actions can synchronously remove the current child from its group.
    for (const child of [...this.getChildItems(item)]) {
      if (this.onDeleteAction === "Cascade") {
        child._aspect.deleteItem();
      } else if (this.onDeleteAction === "SetNulls") {
        this._clearForeignKey(child);
      }
    }
  }

  private _clearForeignKey(child: IEntityItem): void {
    const clear = () => {
      const fields = child as unknown as Record<string, unknown>;
      for (const field of this._childFldInfos) {
        fields[field.fieldName] = null;
      }
    };
    const aspect = child._aspect;
    if (aspect.isEditing) {
      return clear();
    }
    // A collection normally ends its current edit when another row starts one.
    this._childDS._getInternal().withSuspendedEdit(() => {
      if (!aspect.beginEdit()) {
        return;
      }
      try {
        clear();
        aspect.endEdit();
      } finally {
        if (aspect.isEditing) {
          aspect.cancelEdit();
        }
      }
    });
  }

  protected _onChildCollChanged(args: ICollChangedArgs<IEntityItem>): void {
    switch (args.changeType) {
      case "Reset":
        return this._notifyChildrenChanged(this.refreshChildMap());
      case "Add":
        return this._notifyChildrenChanged(this._mapChildren(args.items));
      case "Remove":
        return this._notifyChildrenChanged(this._removeItems(args.items, item => this._unMapChildItem(item)));
      case "Remap": {
        const item = args.items[0];
        if (args.old_key && item) {
          if (this._childToParentName && item._aspect._getFieldVal(this._childToParentName)) {
            item._aspect._clearFieldVal(this._childToParentName);
          }
          this._checkChildFKey(item);
        }
        return;
      }
      default:
        throw new Error(format(ERRS.ERR_COLLECTION_CHANGETYPE_INVALID!, args.changeType));
    }
  }

  protected _notifyChildrenChanged(changed: string[]): void {
    this._notifyChanged([], changed);
  }
  protected _notifyParentChanged(changed: string[]): void {
    this._notifyChanged(changed, []);
  }
  protected _notifyChanged(changedPkeys: string[], changedCkeys: string[]): void {
    if (!changedPkeys.length && !changedCkeys.length) {
      return;
    }
    // Capture recipients while the old relationship is still indexed.
    for (const key of changedPkeys) {
      const batch = this._pending(key);
      for (const child of this._childMap[key] || []) {
        batch.children[child._key] = child;
      }
    }
    for (const key of changedCkeys) {
      const batch = this._pending(key);
      const parent = this._parentMap[key];
      if (parent) {
        batch.parent = parent;
      }
    }
    void utils.async.observeReported(this._debounce?.enque(this._notifyBound));
  }

  private _pending(key: string) {
    return this._changed[key] ??= { children: Indexer(), parent: null };
  }

  private _notify(): void {
    const changed = this._changed;
    // Reentrant changes belong to the next delivery.
    this._changed = Indexer();
    try {
      for (const key of Object.keys(changed)) {
        const { children, parent } = changed[key];
        this._onParentChanged(key, children);
        if (parent) {
          this._onChildrenChanged(key, parent);
        }
      }
    } catch (err) {
      this.handleError(err, this);
    }
  }

  protected _onChildEdit(item: IEntityItem, isBegin: boolean, isCanceled: boolean): void {
    if (isBegin) {
      this._storeChildFKey(item);
    } else if (!isCanceled) {
      this._checkChildFKey(item);
    }
  }

  protected _onChildCommitChanges(item: IEntityItem, isBegin: boolean, isRejected: boolean, status: ITEM_STATUS): void {
    this._commit(item, isBegin, isRejected, status, false);
  }

  protected _storeChildFKey(item: IEntityItem): void {
    if (!this._childKeys.has(item)) {
      const key = this._childKey(item);
      if (key && this._childMap[key]?.includes(item)) {
        this._childKeys.set(item, key);
      }
    }
  }

  protected _checkChildFKey(item: IEntityItem): void {
    const previous = this._childKeys.get(item);
    const current = this._childKey(item);
    if (previous === current || item._aspect.status === "Deleted") {
      return;
    }
    if (previous) {
      this._notifyChanged([previous], [previous]);
      this._unMapChildItem(item);
    }
    if (current) {
      this._mapChildren([item]);
      this._notifyChanged([current], [current]);
    }
  }

  protected _onChildStatusChanged(item: IEntityItem, _oldStatus: ITEM_STATUS): void {
    if (item._aspect.status === "Deleted") {
      const key = this._unMapChildItem(item);
      if (key) {
        this._notifyChildrenChanged([key]);
      }
    }
  }

  private _removeItems(items: readonly IEntityItem[], remove: (item: IEntityItem) => string | null): string[] {
    const changed = Indexer();
    for (const item of items) {
      const key = remove(item);
      if (key) {
        changed[key] = true;
      }
    }
    return Object.keys(changed);
  }

  protected _getItemKey(fields: IFieldInfo[], ds: DbSet, item: IEntityItem): string | null {
    return this._keyParts(fields, ds, item)?.join(";") ?? null;
  }

  private _keyParts(fields: IFieldInfo[], ds: DbSet, item: IEntityItem): string[] | null {
    const parts: string[] = [];
    const internal = ds._getInternal();
    const values = item as unknown as Readonly<Record<string, unknown>>;
    for (const field of fields) {
      const value = internal.getStrValue(values[field.fieldName], field);
      if (value === null) {
        return null;
      }
      parts.push(value);
    }
    return parts;
  }

  // Keep the public semicolon format, but preserve field boundaries in the index.
  private _parentKey(item: IEntityItem): string | null {
    if (item._aspect.isNew || this._parentFldInfos.length <= 1) {
      return this.getParentFKey(item);
    }
    const parts = this._keyParts(this._parentFldInfos, this._parentDS, item);
    return parts && JSON.stringify(parts);
  }

  private _childKey(item: IEntityItem): string | null {
    if (this._childFldInfos.length <= 1 ||
        (this._childToParentName && item._aspect._getFieldVal(this._childToParentName))) {
      return this.getChildFKey(item);
    }
    const parts = this._keyParts(this._childFldInfos, this._childDS, item);
    return parts && JSON.stringify(parts);
  }

  protected _resetChildMap(): void {
    const keys = Object.keys(this._childMap);
    this._childMap = Indexer();
    this._childKeys = new WeakMap();
    this._notifyChildrenChanged(keys);
  }

  protected _resetParentMap(): void {
    const keys = Object.keys(this._parentMap);
    this._parentMap = Indexer();
    this._parentKeys = new WeakMap();
    this._notifyParentChanged(keys);
  }

  protected _unMapChildItem(item: IEntityItem): string | null {
    const key = this._childKeys.get(item);
    if (!key) {
      return null;
    }
    this._childKeys.delete(item);
    const group = this._childMap[key];
    if (!group || arrHelper.remove(group, item) < 0) {
      return null;
    }
    if (!group.length) {
      delete this._childMap[key];
    }
    return key;
  }

  protected _unMapParentItem(item: IEntityItem): string | null {
    const key = this._parentKeys.get(item);
    if (!key || this._parentMap[key] !== item) {
      return null;
    }
    this._parentKeys.delete(item);
    delete this._parentMap[key];
    return key;
  }

  protected _mapParentItems(items: ReadonlyArray<IEntityItem>): string[] {
    const changed = Indexer();
    for (const item of items) {
      if (item._aspect.status === "Deleted") {
        continue;
      }
      const key = this._parentKey(item);
      if (key && this._parentMap[key] !== item) {
        const previous = this._parentMap[key];
        if (previous) {
          this._parentKeys.delete(previous);
        }
        this._parentMap[key] = item;
        this._parentKeys.set(item, key);
        changed[key] = true;
      }
    }
    return Object.keys(changed);
  }

  protected _onChildrenChanged(fkey: string, parent: IEntityItem): void {
    if (!!fkey && !!this._parentToChildrenName && !parent.getIsStateDirty()) {
      parent.objEvents.raiseProp(this._parentToChildrenName);
    }
  }
  protected _onParentChanged(fkey: string, map: IIndexer<IEntityItem>): void {
    if (!fkey || !this._childToParentName) {
      return;
    }
    for (const key of Object.keys(map)) {
      const item = map[key];
      if (!item.getIsStateDirty()) {
        item.objEvents.raiseProp(this._childToParentName);
      }
    }
  }

  protected _mapChildren(items: ReadonlyArray<IEntityItem>): string[] {
    const changed = Indexer();
    for (const item of items) {
      if (item._aspect.status === "Deleted") {
        continue;
      }
      const key = this._childKey(item);
      if (key && this._childKeys.get(item) !== key) {
        (this._childMap[key] ??= []).push(item);
        this._childKeys.set(item, key);
        changed[key] = true;
      }
    }
    return Object.keys(changed);
  }

  protected _unbindParentDS(): void {
    this.parentDS?.objEvents.offNS(this._uniqueID);
  }

  protected _unbindChildDS(): void {
    this.childDS?.objEvents.offNS(this._uniqueID);
  }

  protected refreshParentMap(): string[] {
    this._resetParentMap();
    return this._mapParentItems(this._parentDS.items);
  }
  protected refreshChildMap(): string[] {
    this._resetChildMap();
    return this._mapChildren(this._childDS.items);
  }

  /** Builds a lookup key from the parent side of the relationship. */
  getParentFKey(item: IEntityItem): string | null {
    if (!!item && item._aspect.isNew) {
      return item._key;
    }
    return this._getItemKey(this._parentFldInfos, this._parentDS, item);
  }

  /** Builds the corresponding lookup key from the child's foreign key fields. */
  getChildFKey(item: IEntityItem): string | null {
    if (!!item && !!this._childToParentName) {
      // _getFieldVal for childToParentName can store temporary parent's key (which is generated on the client)
      // we first check if it returns it
      const parentKey = item._aspect._getFieldVal(this._childToParentName);
      if (!!parentKey) {
        return parentKey;
      }
    }
    // if keys are permanent (stored to the server), then return normal foreign keys
    return this._getItemKey(this._childFldInfos, this._childDS, item);
  }

  /** Tests whether the two records are related through their current keys. */
  isParentChild(parent: IEntityItem, child: IEntityItem): boolean {
    if (!parent || !child) {
      return false;
    }
    const key = this._parentKey(parent);
    return !!key && key === this._childKey(child);
  }

  /** Returns the live group of loaded children in insertion order. */
  getChildItems(parent: IEntityItem): IEntityItem[] {
    try {
      const key = parent && this._parentKey(parent);
      return key ? this._childMap[key] ?? [] : [];
    } catch (err) {
      utils.err.reThrow(err, this.handleError(err, this));
      return [];
    }
  }

  /** Finds the loaded parent referenced by this child. */
  getParentItem(item: IEntityItem | null): IEntityItem | null {
    try {
      const key = item && this._childKey(item);
      return key ? this._parentMap[key] ?? null : null;
    } catch (err) {
      utils.err.reThrow(err, this.handleError(err, this));
      return null;
    }
  }

  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return this._name;
  }

  /** Relationship name declared in service metadata. */
  get name(): string {
    return this._name;
  }

  /** Navigation property exposing children on a parent. */
  get parentToChildrenName(): string {
    return this._parentToChildrenName;
  }

  /** Navigation property exposing the parent on a child. */
  get childToParentName(): string {
    return this._childToParentName;
  }

  /** Set containing the referenced records. */
  get parentDS(): DbSet {
    return this._parentDS;
  }

  /** Set containing the foreign keys. */
  get childDS(): DbSet {
    return this._childDS;
  }

  /** Parent fields in relationship key order. */
  get parentFldInfos(): IFieldInfo[] {
    return this._parentFldInfos;
  }

  /** Corresponding child fields in relationship key order. */
  get childFldInfos(): IFieldInfo[] {
    return this._childFldInfos;
  }

  /** Policy for related children when a parent is deleted. */
  get onDeleteAction(): DELETE_ACTION {
    return this._onDeleteAction;
  }
}
