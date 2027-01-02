/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ValidationError } from "../errors";
import { IEditable, IErrorNotification, IIndexer, IValidationInfo, TEventHandler } from "../int";
import { BaseObject } from "../object";
import { runAll } from "../utils/run-all";
import { Utils } from "../utils/utils";
import { BaseCollection } from "./base";
import { ITEM_STATUS, VALS_VERSION } from "./const";
import { ICancellableArgs, ICollectionItem, IFieldInfo, IItemAspect, ITEM_EVENTS } from "./int";
import { CollUtils } from "./utils";
import { Validations } from "./validation";

const utils = Utils, { forEach, getValue, setValue, Indexer } = utils.core, { isNt } = utils.check,
  sys = utils.sys, ERROR = utils.err, { cloneVals, walkFields } = CollUtils;

const enum AspectFlags {
  IsAttached = 0,
  IsEdited = 1,
  IsRefreshing = 2,
  IsCancelling = 3
}

interface ICustomVal {
  readonly val: unknown;
  readonly namespace: string;
  owned: boolean;
}

function disposeVal(entry: ICustomVal): void {
  if (!entry) {
    return;
  }
  const val = entry.val;

  if (sys.isEditable(val) && val.isEditing) {
    val.cancelEdit();
  }

  const errNotification = sys.getErrorNotification(val);
  if (!!errNotification) {
    errNotification.offOnErrorsChanged(entry.namespace);
  }

  if (entry.owned && sys.isBaseObj(val)) {
    val.dispose();
  }
}

function checkDetached(aspect: IItemAspect): void {
  if (aspect.isDetached) {
    throw new Error("Invalid operation. The item is detached");
  }
}

/** ItemAspect tracks a collection item's values, edit session and validation errors. */
export abstract class ItemAspect extends BaseObject implements IItemAspect {
  private _key: string;
  private _item: ICollectionItem | null;
  private _coll: BaseCollection;
  private _flags: number;
  private _valueBag: IIndexer<ICustomVal> | null;
  private _status: ITEM_STATUS;
  private _tempVals: object | null;
  private _vals: object;

  constructor(collection: BaseCollection, vals: any, key: string, isNew: boolean) {
    super();
    this._coll = collection;
    this._vals = vals;
    this._key = key;
    this._status = isNew ? 'Added' : 'None';
    this._tempVals = null;
    this._flags = 0;
    this._valueBag = null;
    this._item = null;
  }
  /** Releases resources held by this object and its event subscriptions. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    const item = this._item;
    runAll(
      () => {
        if (item && !this.isDetached) {
          this.cancelEdit();
        }
      },
      () => {
        // A listener can interrupt cancellation before the editor is released.
        if (item && this.isEditing) {
          this.coll._getInternal().onEditing(item, false, true);
        }
      },
      () => this.releaseOwnedResources(),
      () => {
        if (item && !this.isDetached) {
          this.coll.removeItem(item);
        }
      },
      () => {
        const bag = this._valueBag;
        this._valueBag = null;
        if (bag) {
          runAll(...Object.values(bag).map(entry => () => disposeVal(entry)));
        }
      },
      () => {
        this._flags = 0;
        this._status = "None";
        this._tempVals = null;
        super.dispose();
      }
    );
  }
  /** Subclasses can release resources that require an attached record. */
  protected releaseOwnedResources(): void {
  }
  protected _onErrorsChanged(): void {
    this.objEvents.raise(ITEM_EVENTS.errors_changed, {});
  }
  private _getFlag(flag: AspectFlags): boolean {
    return !!(this._flags & (1 << flag));
  }
  private _setFlag(v: boolean, flag: AspectFlags) {
    if (v) {
      this._flags |= (1 << flag);
    } else {
      this._flags &= ~(1 << flag);
    }
  }
  protected _setIsEdited(v: boolean) {
    this._setFlag(v, AspectFlags.IsEdited);
  }
  protected _setIsCancelling(v: boolean) {
    this._setFlag(v, AspectFlags.IsCancelling);
  }
  protected _cloneVals(): object {
    return cloneVals(this.coll.getFieldInfos(), this._vals);
  }
  protected _beginEdit(): boolean {
    checkDetached(this);
    const coll = this.coll;
    const item = coll._getInternal().getEditingItem();
    if (item) {
      const previous = item._aspect;
      if (previous === this) {
        return false;
      }
      try {
        if (!previous.endEdit()) {
          if (!previous.getIsHasErrors()) {
            return false;
          }
          this.handleError(new ValidationError(previous.getAllErrors(), item), item);
          previous.cancelEdit();
        }
      } catch (ex) {
        const handled = this.handleError(ex, item);
        previous.cancelEdit();
        ERROR.reThrow(ex, handled);
      }
      if (coll.isEditing) {
        return false;
      }
    }
    this._storeVals('Temporary');
    this.coll.currentItem = this.item;
    return true;
  }
  protected _endEdit(): boolean {
    if (!this.isEditing) {
      return false;
    }
    checkDetached(this);
    if (!this.validateFields()) {
      return false;
    }
    for (const child of this._editableValues()) {
      if (child.isEditing && !child.endEdit()) {
        return false;
      }
    }
    if (this.getIsHasErrors()) {
      return false;
    }
    this._tempVals = null;
    return true;
  }
  protected _cancelEdit(): boolean {
    if (!this.isEditing) {
      return false;
    }
    checkDetached(this);
    const coll = this.coll, item = this.item, changed: string[] = [];
    coll.errors.removeAllErrors(item);
    const names = coll.getFieldNames();
    for (const name of names) {
      if (this._getValue(name, 'Temporary') !== this._getValue(name, 'Current')) {
        changed.push(name);
      }
    }
    this._restoreVals('Temporary');
    // refresh User interface when values restored
    for (const name of changed) {
      sys.raiseProp(this.item, name);
    }

    return true;
  }
  /** Refresh validation messages without accepting or discarding the edit snapshot. */
  validateFields(): boolean {
    const { errors } = this.coll;
    errors.removeAllErrors(this.item);
    const validations = this._validateFields();
    if (validations.length) errors.addErrors(this.item, validations);
    return !errors.hasErrors(this.item);
  }
  protected _skipValidate(_fieldInfo: IFieldInfo, _val: any) {
    return false;
  }
  protected _validateItem(): IValidationInfo[] {
    return this.coll.errors.validateItem(this.item);
  }
  protected _validateField(fieldName: string): IValidationInfo | null {
    const fieldInfo = this.getFieldInfo(fieldName), errors = this.coll.errors;
    const value = getValue(this._vals, fieldName);
    if (this._skipValidate(fieldInfo, value)) {
      return null;
    }
    const standardErrors: string[] = Validations.checkField(fieldInfo, value, this.isNew);
    const customValidation: IValidationInfo | null = errors.validateItemField(this.item, fieldName);

    const result: IValidationInfo = { fieldName, errors: [] };
    if (standardErrors.length > 0) {
      result.errors = standardErrors;
    }
    if (customValidation?.errors.length) {
      result.errors = result.errors.concat(customValidation.errors);
    }

    return (result.errors.length > 0) ? result : null;
  }
  protected _validateFields(): IValidationInfo[] {
    const fieldInfos = this.coll.getFieldInfos(),
      res: IValidationInfo[] = [];
    // revalidate all fields one by one
    walkFields(fieldInfos, (fld, fullName) => {
      if (fld.fieldType !== 'Object') {
        const fieldValidation: IValidationInfo | null = this._validateField(fullName);
        if (fieldValidation?.errors.length) {
          res.push(fieldValidation);
        }
      }
    });

    // raise validation event for the whole item validation
    const itemVals: IValidationInfo[] = this._validateItem();
    return Validations.distinct(res.concat(itemVals));
  }
  protected _setStatus(v: ITEM_STATUS): void {
    this._status = v;
  }
  protected _getValue(name: string, ver: VALS_VERSION): any {
    switch (ver) {
      case 'Current':
        return getValue(this._vals, name);
      case 'Temporary':
        if (!this._tempVals) {
          throw new Error("Invalid Operation, no Stored Version: " + ver);
        }
        return getValue(this._tempVals, name);
      default:
        throw new Error("Invalid Operation, Unknown Version: " + ver);
    }
  }
  protected _setValue(name: string, val: any, ver: VALS_VERSION): void {
    switch (ver) {
      case 'Current':
        setValue(this._vals, name, val, false);
        break;
      case 'Temporary':
        if (!this._tempVals) {
          throw new Error("Invalid Operation, no Stored Version: " + ver);
        }
        setValue(this._tempVals, name, val, false);
        break;
      default:
        throw new Error("Invalid Operation, Unknown Version: " + ver);
    }
  }
  protected _setVals(vals: object): void {
    this._vals = vals;
  }
  protected _storeVals(toVer: VALS_VERSION): void {
    switch (toVer) {
      case 'Temporary':
        this._tempVals = this._cloneVals();
        break;
      default:
        throw new Error("Invalid Operation, Unknown Version: " + toVer);
    }
  }
  protected _restoreVals(fromVer: VALS_VERSION): void {
    switch (fromVer) {
      case 'Temporary':
        if (!this._tempVals) {
          throw new Error("Invalid Operation, no Stored Version: " + fromVer);
        }
        this._setVals(this._tempVals);
        this._tempVals = null;
        break;
      default:
        throw new Error("Invalid Operation, Unknown Version: " + fromVer);
    }
  }
  /** Resets change tracking for this item. */
  _resetStatus(): void {
    this._status = 'None';
  }
  /** Replaces the key used to locate this item in the collection. */
  _setKey(v: string): void {
    this._key = v;
  }
  /** Updates whether this item belongs to the collection. */
  _setIsAttached(v: boolean): void {
    this._setFlag(v, AspectFlags.IsAttached);
  }
  /** Marks the interval during which server values are being applied. */
  _setIsRefreshing(v: boolean): void {
    if (this.isRefreshing !== v) {
      this._setFlag(v, AspectFlags.IsRefreshing);
      this.objEvents.raiseProp("isRefreshing");
    }
  }
  /** Passes the error to the framework and returns whether it was handled. */
  override handleError(error: any, source: any): boolean {
    return this.coll.handleError(error, source);
  }
  /** Notifies listeners that validation messages changed. */
  raiseErrorsChanged(): void {
    this._onErrorsChanged();
  }
  /** Finds the metadata for a named field. */
  getFieldInfo(fieldName: string): IFieldInfo {
    return this.coll.getFieldInfo(fieldName);
  }
  /** Lists the fields exposed on each item. */
  getFieldNames(): string[] {
    return this.coll.getFieldNames();
  }
  /** Formats the item's validation messages for display. */
  getErrorString(): string {
    const messages: string[] = [];
    for (const { fieldName, errors } of this.getAllErrors()) {
      for (const error of errors) {
        messages.push(`${fieldName ?? "*"}: ${error}`);
      }
    }
    return messages.join("|");
  }
  /** Rejects by default. Service-backed aspects override this to save changes. */
  submitChanges(): Promise<void> {
    return utils.async.reject<void>("not implemented");
  }
  /** Hook for reverting pending changes. The base implementation does nothing. */
  rejectChanges(): void {
    // noop
  }
  private *_editableValues(): IterableIterator<IEditable> {
    if (this._valueBag) {
      for (const { val } of Object.values(this._valueBag)) {
        if (sys.isEditable(val)) {
          yield val;
        }
      }
    }
  }
  /** Starts an edit session so the current values can be restored. */
  beginEdit(): boolean {
    checkDetached(this);
    if (this.isEditing) {
      return false;
    }
    const coll = this.coll, internal = coll._getInternal(), item = this.item;
    internal.onBeforeEditing(item, true, false);
    if (!this._beginEdit()) {
      return false;
    }
    internal.onEditing(item, true, false);
    if (this.isEditing) {
      for (const child of this._editableValues()) {
        child.beginEdit();
      }
    }
    return true;
  }
  /** Attempts to finish editing and reports whether the edit succeeded. */
  endEdit(): boolean {
    if (!this.isEditing) {
      return false;
    }
    checkDetached(this);
    const coll = this.coll, internal = coll._getInternal(), item = this.item;
    internal.onBeforeEditing(item, false, false);
    if (!this._endEdit()) {
      return false;
    }
    internal.onEditing(item, false, false);
    this._setIsEdited(true);
    return true;
  }
  /** Restores the values held when editing began. */
  cancelEdit(): boolean {
    if (!this.isEditing || this.isCancelling) {
      return false;
    }
    checkDetached(this);
    this._setIsCancelling(true);
    try {
      const coll = this.coll, internal = coll._getInternal(), item = this.item, isNew = this.isNew;
      internal.onBeforeEditing(item, false, true);
      for (const child of this._editableValues()) {
        if (child.isEditing) {
          child.cancelEdit();
        }
      }
      if (!this._cancelEdit()) {
        return false;
      }
      internal.onEditing(item, false, true);
      if (isNew && !this.isEdited && !this.getIsStateDirty()) {
        this.dispose();
      }
    } finally {
      this._setIsCancelling(false);
    }
    return true;
  }
  /** Requests removal and returns false if deletion cannot proceed. */
  deleteItem(): boolean {
    const coll = this.coll;
    if (this.isDetached) {
      return false;
    }
    const args: ICancellableArgs<ICollectionItem> = { item: this.item, isCancel: false };
    coll._getInternal().onItemDeleting(args);
    if (args.isCancel) {
      return false;
    }
    this.dispose();
    return true;
  }
  /** Whether this item currently has validation errors. */
  getIsHasErrors(): boolean {
    let res = this.coll.errors.hasErrors(this.item);
    if (!res && !!this._valueBag) {
      forEach(this._valueBag, (_name, obj) => {
        if (!!obj) {
          const errNotification = sys.getErrorNotification(obj.val);
          if (!!errNotification && errNotification.getIsHasErrors()) {
            res = true;
          }
        }
      });
    }
    return res;
  }
  /** Registers a listener for validation message changes. */
  addOnErrorsChanged(fn: TEventHandler, nmspace?: string, context?: any): void {
    this.objEvents.on(ITEM_EVENTS.errors_changed, fn, nmspace, context);
  }
  /** Removes matching listeners for validation message changes. */
  offOnErrorsChanged(nmspace?: string): void {
    this.objEvents.off(ITEM_EVENTS.errors_changed, nmspace);
  }
  /** Lists validation messages for the requested field. */
  getFieldErrors(fieldName: string): IValidationInfo[] {
    const res: IValidationInfo[] = [], itemErrors = this.coll.errors.getErrors(this.item);
    if (!itemErrors) {
      return res;
    }
    let name: string | null = fieldName;
    if (!fieldName) {
      fieldName = "*";
    }
    if (!itemErrors[fieldName]) {
      return res;
    }
    if (fieldName === "*") {
      name = null;
    }
    res.push({ fieldName: name, errors: itemErrors[fieldName] });
    return res;
  }
  /** Collects validation messages across the item's fields. */
  getAllErrors(): IValidationInfo[] {
    let res: IValidationInfo[] = [];
    if (this._valueBag) {
      forEach(this._valueBag, (_name, obj) => {
        const errNotification = sys.getErrorNotification(obj.val);
        if (errNotification) {
          res = res.concat(errNotification.getAllErrors());
        }
      });
    }

    const itemErrors = this.coll.errors.getErrors(this.item);
    if (!itemErrors) {
      return res;
    }
    forEach(itemErrors, (name) => {
      let fieldName: string | null = null;
      if (name !== "*") {
        fieldName = name;
      }
      res.push({ fieldName: fieldName, errors: itemErrors[name] });
    });
    return res;
  }
  /** Returns the notification interface used by validation bindings. */
  getIErrorNotification(): IErrorNotification {
    return this;
  }
  /** Associates application data with this aspect under a name. */
  setCustomVal(name: string, val: unknown, isOwnVal: boolean = true): void {
    checkDetached(this);
    if (!this._valueBag) {
      if (isNt(val)) {
        return;
      }
      this._valueBag = Indexer();
    }

    const oldEntry = this._valueBag[name];
    if (oldEntry) {
      if (oldEntry.val === val) {
        oldEntry.owned = isOwnVal;
        return;
      }
      disposeVal(oldEntry);
    }
    if (isNt(val)) {
      delete this._valueBag[name];
    } else {
      const newEntry: ICustomVal = { val, owned: isOwnVal, namespace: utils.core.getNewID("custom") };
      this._valueBag[name] = newEntry;
      const errNotification = sys.getErrorNotification(val);
      if (!!errNotification) {
        errNotification.addOnErrorsChanged(() => {
          this.raiseErrorsChanged();
        }, newEntry.namespace);
      }

      if (this.isEditing && sys.isEditable(val)) {
        val.beginEdit();
      }
    }
  }
  /** Reads application data previously stored on the aspect. */
  getCustomVal(name: string): any {
    if (!this._valueBag) {
      return null;
    }
    const obj = this._valueBag[name];
    return (!obj) ? null : obj.val;
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "ItemAspect";
  }
  protected get hasTempVals(): boolean {
    return !!this._tempVals;
  }
  /** Values held by this item for its declared fields. */
  get vals(): object {
    return this._cloneVals();
  }
  /** Record to which this operation applies. */
  get item(): ICollectionItem {
    if (!this._item) {
      this._item = this.coll.itemFactory(this);
    }
    return this._item;
  }
  /** Collection key used to identify the item. */
  get key(): string {
    return this._key;
  }
  /** Collection that manages the item. */
  get coll(): BaseCollection {
    return this._coll;
  }
  /** Change state used to distinguish inserts, updates and deletions. */
  get status(): ITEM_STATUS {
    return this._status;
  }
  /** Whether a batch of updates is in progress. */
  get isUpdating(): boolean {
    return this.coll.isUpdating;
  }
  /** Whether an edit session is open. */
  get isEditing(): boolean {
    const editingItem = this.coll._getInternal().getEditingItem();
    return !!editingItem && editingItem._aspect === this;
  }
  /** Whether this aspect supports submitting changes. */
  get isCanSubmit(): boolean {
    return false;
  }
  /** Whether the record has pending changes. */
  get isHasChanges(): boolean {
    return this._status !== 'None';
  }
  /** Whether the item was added locally. */
  get isNew(): boolean {
    return this._status === 'Added';
  }
  /** Whether the item is marked for deletion. */
  get isDeleted(): boolean {
    return this._status === 'Deleted';
  }
  /** Whether the item carries the edited flag. */
  get isEdited(): boolean {
    return this._getFlag(AspectFlags.IsEdited);
  }
  /** Whether the item is outside its owning collection. */
  get isDetached(): boolean {
    // opposite of attached!
    return !this._getFlag(AspectFlags.IsAttached);
  }
  /** Whether the item is being refreshed. */
  get isRefreshing(): boolean {
    return this._getFlag(AspectFlags.IsRefreshing);
  }
  /** Whether the current edit is being rolled back. */
  get isCancelling(): boolean {
    return this._getFlag(AspectFlags.IsCancelling);
  }
}
