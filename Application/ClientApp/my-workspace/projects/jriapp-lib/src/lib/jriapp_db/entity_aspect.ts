/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  LocaleERRS as ERRS,
  IBaseObject, IIndexer, IValidationError,
  Utils
} from "../jriapp_shared";
import { runAll } from "../jriapp_shared/utils/run-all";
import { ItemAspect } from "../jriapp_shared/collection/aspect";
import { ITEM_STATUS, VALS_VERSION } from "../jriapp_shared/collection/const";
import { ICancellableArgs, IFieldInfo } from "../jriapp_shared/collection/int";
import {
  CollectionItem
} from "../jriapp_shared/collection/item";
import { CollUtils, ValueUtils } from "../jriapp_shared/collection/utils";
import { ValidationError } from "../jriapp_shared/errors";
import { FLAGS, REFRESH_MODE } from "./const";
import { DbSet } from "./dbset";
import { SubmitError } from "./error";
import { IEntityItem, IRowInfo, IValueChange } from "./int";

const utils = Utils, { format } = utils.str, { getValue, setValue, uuid } = utils.core,
  { compareVals, parseValue } = ValueUtils, sys = utils.sys;

// don't submit these types of fields to the server
function fn_isNotSubmittable(fieldInfo: IFieldInfo) {
  switch (fieldInfo.fieldType) {
    case 'ClientOnly':
    case 'Navigation':
    case 'Calculated':
      return true;
    default:
      return false;
  }
}

function walkChanges(name: string, value: IValueChange, visit: (path: string, change: IValueChange) => void): void {
  if (!value.nested?.length) {
    visit(name, value);
    return;
  }
  for (const child of value.nested) {
    walkChanges(name + "." + child.fieldName, child, visit);
  }
}

function emptyChange(fieldName: string, nested: IValueChange[] | null = null): IValueChange {
  return { fieldName, val: null, orig: null, flags: FLAGS.None, nested };
}

/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */

/** EntityAspect manages edits, service keys, validation and relationships for an entity. */
export class EntityAspect extends ItemAspect {
  private _srvKey: string | null;
  private _origVals: object | null;
  private _savedStatus: ITEM_STATUS | null;
  private _disposables: Array<IBaseObject> | null;

  constructor(dbSet: DbSet, vals: object, key: string, isNew: boolean) {
    super(dbSet, vals, key, isNew);
    this._srvKey = !isNew ? key : null;
    this._origVals = null;
    this._disposables = null;
    this._savedStatus = null;
  }
  /** Releases resources attached to the record. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    runAll(
      () => {
        if (!this.isDetached) {
          this.cancelEdit();
        }
      },
      () => {
        // A before-end listener can interrupt cancellation before the collection releases its editor.
        if (!this.isDetached && this.isEditing) {
          this.dbSet._getInternal().onEditing(this.item as IEntityItem, false, true);
        }
      },
      () => {
        if (!this.isDetached) {
          this.rejectChanges();
        }
      },
      () => {
        const owned = this._disposables;
        this._disposables = null;
        if (owned) {
          runAll(...owned.reverse().map(obj => () => obj.dispose()));
        }
      },
      () => super.dispose()
    );
  }
  protected override _getValue(name: string, ver: VALS_VERSION): any {
    switch (ver) {
      case 'Original':
        if (!this._origVals) {
          throw new Error("Invalid Operation, no Stored Version: " + ver);
        }
        return getValue(this._origVals, name);
      default:
        return super._getValue(name, ver);
    }
  }
  protected override _setValue(name: string, val: any, ver: VALS_VERSION): void {
    switch (ver) {
      case 'Original':
        if (!this._origVals) {
          throw new Error("Invalid Operation, no Stored Version: " + ver);
        }
        setValue(this._origVals, name, val, false);
        break;
      default:
        super._setValue(name, val, ver);
        break;
    }
  }
  protected override _storeVals(toVer: VALS_VERSION): void {
    switch (toVer) {
      case 'Original':
        this._origVals = this._cloneVals();
        break;
      default:
        super._storeVals(toVer);
        // Temporary parent keys are internal values skipped by the scalar field copier.
        for (const field of this.dbSet.getFieldInfos()) {
          if (field.fieldType === "Navigation") {
            const key = this._getFieldVal(field.fieldName);
            if (key) {
              this._setValue(field.fieldName, key, toVer);
            }
          }
        }
        break;
    }
  }
  protected override _restoreVals(fromVer: VALS_VERSION): void {
    switch (fromVer) {
      case 'Original':
        if (!this._origVals) {
          throw new Error("Invalid Operation, no Stored Version: " + fromVer);
        }
        this._setVals(this._origVals);
        this._origVals = null;
        break;
      default:
        super._restoreVals(fromVer);
        break;
    }
  }
  protected _onFieldChanged(fieldName: string, dependents: IIndexer<any>, fieldInfo?: IFieldInfo): void {
    sys.raiseProp(this.item, fieldName);
    const info = fieldInfo || this.coll.getFieldInfo(fieldName);
    if (!!info.dependents) {
      for (const d of info.dependents) {
        dependents[d] = true;
      }
    }
  }
  protected _getValueChange(fullName: string, fieldInfo: IFieldInfo, changedOnly: boolean): IValueChange | null {
    if (fn_isNotSubmittable(fieldInfo)) {
      return null;
    }
    const { fieldName, fieldType } = fieldInfo;
    if (fieldType === "Object") {
      const nested = this._collectChanges(fieldInfo.nested ?? [], fullName + ".", changedOnly);
      return changedOnly && !nested.length ? null : emptyChange(fieldName, nested);
    }
    if (fieldType === "ServerCalculated") {
      return changedOnly ? null : emptyChange(fieldName);
    }
    return this._scalarChange(fullName, fieldInfo, changedOnly);
  }

  private _scalarChange(path: string, field: IFieldInfo, changedOnly: boolean): IValueChange | null {
    const internal = this.dbSet._getInternal();
    const val = internal.getStrValue(this._getValue(path, "Current"), field);
    const orig = this.hasOrigVals ? internal.getStrValue(this._getValue(path, "Original"), field) : val;
    const { fieldName } = field;
    if (val !== orig) {
      return { fieldName, val, orig, flags: FLAGS.Changed | FLAGS.Setted, nested: null };
    }
    if (changedOnly) {
      return null;
    }
    if (field.isPrimaryKey > 0 || field.fieldType === "RowTimeStamp" || field.isNeedOriginal) {
      return { fieldName, val, orig, flags: FLAGS.Setted, nested: null };
    }
    return emptyChange(fieldName);
  }

  private _collectChanges(fields: IFieldInfo[], prefix: string, changedOnly: boolean): IValueChange[] {
    const result: IValueChange[] = [];
    for (const field of fields) {
      const change = this._getValueChange(prefix + field.fieldName, field, changedOnly);
      if (change) {
        result.push(change);
      }
    }
    return result;
  }
  protected _getValueChanges(changedOnly: boolean): IValueChange[] {
    return this._collectChanges(this.dbSet.getFieldInfos(), "", changedOnly);
  }
  protected _fldChanging(_fieldName: string, _fieldInfo: IFieldInfo, _oldV: any, _newV: any): boolean {
    if (!this._origVals) {
      this._storeVals('Original');
    }
    return true;
  }
  protected override _skipValidate(fieldInfo: IFieldInfo, val: any): boolean {
    if (val !== null) {
      return false;
    }
    const names = this.dbSet._getInternal().getChildToParentNames(fieldInfo.fieldName);
    return names?.some(name => !!this._getFieldVal(name)) ?? false;
  }
  protected override _beginEdit(): boolean {
    if (!super._beginEdit()) {
      return false;
    }
    this._savedStatus = this.status;
    return true;
  }
  protected override _endEdit(): boolean {
    if (!super._endEdit()) {
      return false;
    }
    this._savedStatus = null;
    return true;
  }
  protected override _cancelEdit(): boolean {
    if (!this.isEditing) {
      return false;
    }
    const restored = this._restoredFields("Temporary");
    this._restoreVals("Temporary");
    this.dbSet.errors.removeAllErrors(this.item as IEntityItem);
    this._setStatus(this._savedStatus!);
    this._savedStatus = null;
    this._updateDependents(this._notifyRestored(restored));
    return true;
  }

  // Local snapshots include fields that are omitted from a service request.
  private _restoredFields(version: "Original" | "Temporary"): string[] {
    const paths: string[] = [];
    CollUtils.walkFields(this.dbSet.getFieldInfos(), (field, path) => {
      if (field.fieldType === "Object" || field.fieldType === "Calculated") {
        return;
      }
      const before = this._getValue(path, "Current");
      const after = this._getValue(path, version);
      if (before !== after && !compareVals(before, after, field.dataType)) {
        paths.push(path);
      }
    });
    return paths;
  }

  private _notifyRestored(paths: string[]): IIndexer<boolean> {
    const dependents = utils.core.Indexer<boolean>();
    for (const path of paths) {
      this._onFieldChanged(path, dependents);
    }
    return dependents;
  }
  /** Restores the status before a failed delete without reverting earlier field edits. */
  _undoDelete(previous: ITEM_STATUS): void {
    if (!this.isDeleted || this.isDetached || this.getIsStateDirty()) {
      return;
    }
    const internal = this.dbSet._getInternal();
    const item = this.item as IEntityItem;
    internal.onCommitChanges(item, true, true, "Deleted");
    this._setStatus(previous);
    internal.onCommitChanges(item, false, true, "Deleted");
  }

  protected override _setStatus(v: ITEM_STATUS): void {
    const old = this.status;
    if (old !== v) {
      const internal = this.dbSet._getInternal();
      super._setStatus(v);
      if (v !== 'None') {
        internal.addToChanged(this.item as IEntityItem);
      } else {
        internal.removeFromChanged(this.key);
      }
      internal.onItemStatusChanged(this.item as IEntityItem, old);
    }
  }
  /** Registers a resource to release with this aspect. */
  _addDisposable(obj: IBaseObject): void {
    if (!this._disposables) {
      this._disposables = [];
    }
    this._disposables.push(obj);
  }
  /** Notifies fields that depend on the changed value. */
  _updateDependents(dependents: IIndexer<any>) {
    const names = Object.keys(dependents);
    if (!names.length) {
      return;
    }
    const item = this.item;
    // Calculate dependent properties only after all fields have been refreshed.
    utils.async.getTaskQueue().enque(() => {
      if (!item.getIsStateDirty()) {
        for (const name of names) {
          sys.raiseProp(item, name);
        }
      }
    });
  }
  /** Reconciles the entity key with the key assigned by the service. */
  _updateKeys(key: string): void {
    this._setSrvKey(key);
    this._setKey(key);
  }
  /** Throws when the item has no persistent key or is newly added. */
  _checkCanRefresh(): void {
    if (this.key === null || this.status === 'Added') {
      throw new Error(ERRS.ERR_OPER_REFRESH_INVALID!);
    }
  }
  /** Applies a returned value to one field. */
  _refreshValue(val: any, fullName: string, refreshMode: REFRESH_MODE, dependents: IIndexer<any>): void {
    const field = this.dbSet.getFieldInfo(fullName);
    if (!field) {
      throw new Error(format(ERRS.ERR_DBSET_INVALID_FIELDNAME!, this.dbSetName, fullName));
    }
    const incoming = parseValue(val, field.dataType);
    const current = this._getValue(fullName, "Current");
    const overwrite = this._refreshSnapshots(fullName, field, refreshMode, incoming, current);
    if (overwrite && !compareVals(incoming, current, field.dataType)) {
      this._setValue(fullName, incoming, "Current");
      this._onFieldChanged(fullName, dependents, field);
    }
  }

  private _refreshSnapshots(path: string, field: IFieldInfo, mode: REFRESH_MODE,
    incoming: unknown, current: unknown): boolean {
    switch (mode) {
      case "CommitChanges":
        return true;
      case "RefreshCurrent":
        if (this.hasOrigVals) {
          this._setValue(path, incoming, "Original");
        }
        if (this.hasTempVals) {
          this._setValue(path, incoming, "Temporary");
        }
        return true;
      case "MergeIntoCurrent": {
        if (!this.hasOrigVals) {
          return true;
        }
        // Compare with the previous baseline before replacing it with the server value.
        const original = this._getValue(path, "Original");
        this._setValue(path, incoming, "Original");
        return original === undefined || compareVals(original, current, field.dataType);
      }
      default:
        throw new Error(format(ERRS.ERR_PARAM_INVALID!, "refreshMode", mode));
    }
  }
  /** Applies returned fields according to the requested merge policy. */
  _refreshValues(rowInfo: IRowInfo, refreshMode: REFRESH_MODE): void {
    if (this.getIsDisposed()) {
      return;
    }
    const mode = refreshMode === "None" ? "RefreshCurrent" : refreshMode;
    const updated = this.status === "Updated";
    const dependents = utils.core.Indexer<boolean>();
    for (const value of rowInfo.values) {
      walkChanges(value.fieldName, value, (path, change) => {
        if (change.flags & FLAGS.Refreshed) {
          this._refreshValue(change.val, path, mode, dependents);
        }
      });
    }
    if (updated && !this._getValueChanges(true).length) {
      this._origVals = null;
      this._setStatus("None");
    }
    this._updateDependents(dependents);
  }
  /** Builds the row description sent to the service. */
  _getRowInfo(): IRowInfo {
    return {
      values: this._getValueChanges(false),
      changeType: this.status,
      serverKey: this.srvKey,
      clientKey: this.key,
      error: null
    };
  }
  /** Computes a calculated field for this entity. */
  _getCalcFieldVal(fieldName: string): any {
    return this.dbSet._getInternal().getCalcFieldVal(fieldName, this.item as IEntityItem);
  }
  /** Reads related records through a navigation field. */
  _getNavFieldVal(fieldName: string): any {
    return this.dbSet._getInternal().getNavFieldVal(fieldName, this.item as IEntityItem);
  }
  /** Updates the entity's navigation field. */
  _setNavFieldVal(fieldName: string, value: any): void {
    this.dbSet._getInternal().setNavFieldVal(fieldName, this.item as IEntityItem, value);
  }
  /** Clears a stored field value. */
  _clearFieldVal(fieldName: string): void {
    this._setValue(fieldName, null, 'Current');
  }
  /** Reads the value behind a generated entity property. */
  _getFieldVal(fieldName: string): any {
    return this._getValue(fieldName, 'Current');
  }
  /** Writes through a generated entity property and tracks the change. */
  _setFieldVal(fieldName: string, val: any): boolean {
    if (this.isCancelling) {
      return false;
    }
    const oldValue = this._getFieldVal(fieldName);
    const field = this.getFieldInfo(fieldName);
    if (!field) {
      throw new Error(format(ERRS.ERR_DBSET_INVALID_FIELDNAME!, this.dbSetName, fieldName));
    }
    if (!this.isEditing && !this.isUpdating) {
      this.beginEdit();
    }

    try {
      const value = this._normalizeValue(field, val);
      if (value === oldValue) {
        return false;
      }
      this._checkWritable(field);
      const changed = this._fldChanging(fieldName, field, oldValue, value);
      if (changed) {
        this._applyFieldChange(fieldName, field, value);
      }
      // A veto still revalidates the retained value.
      this.dbSet.errors.removeError(this.item as IEntityItem, fieldName);
      const validation = this._validateField(fieldName);
      if (validation) {
        throw new ValidationError([validation], this);
      }
      return changed;
    } catch (error: unknown) {
      throw this._recordFieldError(fieldName, error);
    }
  }

  private _normalizeValue(field: IFieldInfo, value: unknown): unknown {
    return field.dataType === "String" && field.isNullable && !value ? null : value;
  }

  private _checkWritable(field: IFieldInfo): void {
    if (field.isReadOnly && !(this.isNew && field.allowClientDefault)) {
      throw new Error(ERRS.ERR_FIELD_READONLY);
    }
  }

  private _applyFieldChange(path: string, field: IFieldInfo, value: unknown): void {
    this._setValue(path, value, "Current");
    if (this.status === "None" && field.fieldType !== "ClientOnly" && field.fieldType !== "ServerCalculated") {
      this._setStatus("Updated");
    }
    const dependents = utils.core.Indexer<boolean>();
    this._onFieldChanged(path, dependents, field);
    this._updateDependents(dependents);
  }

  private _recordFieldError(fieldName: string, cause: unknown): IValidationError {
    const error = sys.isValidationError(cause) ? cause : new ValidationError([
      { fieldName, errors: [cause instanceof Error ? cause.message : String(cause)] }
    ], this);
    this.dbSet.errors.addError(this.item as IEntityItem, fieldName, error.validations[0].errors);
    return error;
  }
  /** Records the identifier used to address this entity on the server. */
  _setSrvKey(v: string): void {
    this._srvKey = v;
  }
  /** Applies a successful save to the entity and its change tracking. */
  _acceptChanges(rowInfo?: IRowInfo | null): void {
    this._finishChanges(false, rowInfo);
  }

  private _finishChanges(rejected: boolean, row?: IRowInfo | null): void {
    if (this.getIsDisposed() || this.status === "None") {
      return;
    }
    const status = this.status;
    const item = this.item as IEntityItem;
    const { errors } = this.dbSet;
    const internal = this.dbSet._getInternal();
    internal.onCommitChanges(item, true, rejected, status);

    if (status === (rejected ? "Added" : "Deleted")) {
      internal.removeFromChanged(this.key);
      errors.removeAllErrors(item);
      if (!this.getIsStateDirty()) {
        this.dispose();
      }
      return;
    }

    let restored: string[] = [];
    if (rejected && this.hasOrigVals) {
      restored = this._restoredFields("Original");
      this._restoreVals("Original");
    }
    this._origVals = null;
    this._setStatus("None");
    errors.removeAllErrors(item);
    if (row) {
      this._refreshValues(row, "CommitChanges");
    }
    // A later cancel must keep accepted server corrections and the new status.
    if (this.hasTempVals) {
      this._storeVals("Temporary");
      this._savedStatus = this.status;
    }
    const dependents = rejected ? this._notifyRestored(restored) : null;
    internal.onCommitChanges(item, false, rejected, status);
    if (dependents) {
      this._updateDependents(dependents);
    }
  }
  /** Requests deletion using the same rules as deleteOnSubmit. */
  override deleteItem(): boolean {
    return this.deleteOnSubmit();
  }
  /** Removes a new item immediately or marks a persisted item for deletion. Returns false if cancelled. */
  deleteOnSubmit(): boolean {
    if (this.getIsStateDirty()) {
      return false;
    }
    const oldStatus = this.status, dbSet = this.dbSet;
    const args: ICancellableArgs<IEntityItem> = { item: this.item as IEntityItem, isCancel: false };
    dbSet._getInternal().onItemDeleting(args);
    if (args.isCancel) {
      return false;
    }
    if (oldStatus === 'Added') {
      dbSet.removeItem(this.item as IEntityItem);
    } else {
      this._setStatus('Deleted');
    }
    return true;
  }
  /** Accepts this entity's edits locally. */
  acceptChanges(): void {
    this._acceptChanges(null);
  }
  /** Restores this entity's previous values and status. */
  override rejectChanges(): void {
    this._finishChanges(true);
  }
  /** Saves the context's changes and keeps validation errors available to the editor. */
  override submitChanges(): Promise<void> {
    const context = this.dbSet.dbContext;
    const id = uuid();
    context.addOnSubmitError(args => {
      if (args.error instanceof SubmitError && args.error.notValidated.length) {
        args.isHandled = true;
      }
    }, id);

    const submission = context.submitChanges();
    void utils.async.onSettled(submission, () => context.offOnSubmitError(id));
    return submission;
  }
  /** Reloads and merges server values. Rejects if the refresh is discarded or the response cannot be applied. */
  refresh(): Promise<IEntityItem> {
    const dbxt = this.dbSet.dbContext;
    return dbxt._getInternal().refreshItem(this.item as IEntityItem);
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return this.dbSetName + "EntityAspect";
  }
  protected get hasOrigVals(): boolean {
    return !!this._origVals;
  }
  /** Key identifying the record on the server. */
  get srvKey(): string | null {
    return this._srvKey;
  }
  /** Always true for service-backed entities. Saving can still fail validation. */
  override get isCanSubmit(): boolean {
    return true;
  }
  /** Service name of the target set. */
  get dbSetName(): string {
    return this.dbSet.dbSetName;
  }
  /** Set that owns the records. */
  get dbSet(): DbSet {
    return this.coll as DbSet;
  }
}

/** Entity provides the base record type for service-backed items. */
export class Entity extends CollectionItem<EntityAspect> {
}

