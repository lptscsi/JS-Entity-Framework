/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ERRS } from "../../lang";
import { ValidationError } from "../errors";
import { IIndexer } from "../int";
import { runAll } from "../utils/run-all";
import { Utils } from "../utils/utils";
import { ItemAspect } from "./aspect";
import { BaseCollection } from "./base";
import { ICollectionItem, IFieldInfo, IPropInfo } from "./int";
import { CollectionItem } from "./item";
import { CollUtils } from "./utils";

const utils = Utils, { Indexer } = utils.core, { format } = utils.str, sys = utils.sys;

/** Record managed by a list aspect. */
export interface IListItem extends ICollectionItem {
  /** Access to this record's fields and editing state. */
  readonly _aspect: ListItemAspect;
}

/** ListItemAspect reads and updates properties of a list record. */
export class ListItemAspect extends ItemAspect {
  /** Writes a list property through the aspect. */
  _setProp(name: string, value: unknown): void {
    if (this.isCancelling) {
      return;
    }
    if (this.isDetached || this.getIsStateDirty() || this.item.getIsStateDirty()) {
      throw new Error(ERRS.ERR_ITEM_IS_DETACHED!);
    }
    const field = this.getFieldInfo(name);
    const previous = this._getProp(name);
    if (previous === value) {
      return;
    }
    if (field.isPrimaryKey && (!this.isNew || previous != null)) {
      throw new Error(ERRS.ERR_FIELD_READONLY!);
    }
    const { errors } = this.coll;
    try {
      if (field.isReadOnly && !(this.isNew && field.allowClientDefault)) {
        throw new Error(ERRS.ERR_FIELD_READONLY!);
      }
      this._setValue(name, value, "Current");
      sys.raiseProp(this.item, name);
      errors.removeError(this.item, name);
      this._checkField(name);
    } catch (cause) {
      const error = sys.isValidationError(cause) ? cause : new ValidationError([
        { fieldName: name, errors: [cause instanceof Error ? cause.message : String(cause)] }
      ], this);
      errors.addErrors(this.item, error.validations);
      throw error;
    }
  }

  private _checkField(name: string): void {
    const validation = this._validateField(name);
    if (validation?.errors.length) {
      throw new ValidationError([validation], this);
    }
  }

  /** Validate against the candidate row without notifying observers before the fill succeeds. */
  _prepareRefresh(candidate: object): () => void {
    const fields = this.coll.getFieldInfos();
    const changed = fields.filter(field =>
      this._getProp(field.fieldName) !== utils.core.getValue(candidate, field.fieldName));
    const previous = this._cloneVals();
    this._setVals(candidate);
    try {
      for (const field of changed) {
        if (field.isPrimaryKey || field.isReadOnly) {
          throw new Error(ERRS.ERR_FIELD_READONLY!);
        }
        this._checkField(field.fieldName);
      }
    } finally {
      this._setVals(previous);
    }
    return () => {
      this._setVals(candidate);
      for (const { fieldName } of changed) {
        this.coll.errors.removeError(this.item, fieldName);
        sys.raiseProp(this.item, fieldName);
      }
    };
  }
  /** Reads the current value of a list property. */
  _getProp(name: string): any {
    return this._getValue(name, 'Current');
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    if (!this.item) {
      return "ListItemAspect";
    }
    return this.item.toString() + "Aspect";
  }
  /** List that owns this record. */
  get list(): BaseList {
    return <BaseList>this.coll;
  }
}

/** ListItem represents a single record in a list. */
export class ListItem extends CollectionItem<ListItemAspect> {

}

/** BaseList builds a collection of editable records from client values. */
export abstract class BaseList<TItem extends IListItem = IListItem> extends BaseCollection<TItem> {
  private readonly _fieldMap: IIndexer<IFieldInfo> = Indexer();
  private readonly _fieldInfos: IFieldInfo[] = [];
  private _newKey = 0;

  constructor(props: IPropInfo[]) {
    super();
    if (!Array.isArray(props) || !props.length) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID!, "props", props));
    }
    for (const prop of props) {
      if (!prop.name || this._fieldMap[prop.name]) {
        throw new Error(format(ERRS.ERR_PARAM_INVALID!, "fieldName", prop.name));
      }
      const field = BaseCollection.getEmptyFieldInfo(prop.name);
      field.dataType = prop.dtype;
      field.fullName = prop.name;
      field.dependents = null;
      this._fieldMap[prop.name] = field;
      this._fieldInfos.push(field);
    }
    Object.freeze(this._fieldInfos);
    Object.freeze(this._fieldMap);
  }

  /** Dictionaries can identify an existing row before creating an item. */
  protected recordKey(_values: object): string | null {
    return null;
  }

  protected createItem(obj?: object | null): TItem {
    const values = obj ?? CollUtils.initVals(this._fieldInfos, {});
    const key = (obj == null ? null : this.recordKey(obj)) ?? this._getNewKey();
    return new ListItemAspect(this, values, key, obj == null).item as TItem;
  }

  protected _getNewKey(): string {
    let key: string;
    do {
      key = "clkey_" + this._newKey++;
    } while (this.getItemByKey(key));
    return key;
  }

  protected _createNew(): TItem {
    return this.createItem(null);
  }

  /** Returns field metadata indexed by name. */
  getFieldMap(): IIndexer<IFieldInfo> {
    return this._fieldMap;
  }

  /** Lists metadata for the collection's fields. */
  getFieldInfos(): IFieldInfo[] {
    return this._fieldInfos;
  }

  /** Prepare the entire batch before clearing rows or publishing changes. */
  fillItems(objArray: object[], clearAll = false): void {
    const items: TItem[] = [];
    const newItems: TItem[] = [];
    const keyed = new Map<string, TItem>();
    const updates = new Map<TItem, object>();
    const refresh: Array<() => void> = [];
    try {
      for (const obj of objArray ?? []) {
        if (obj == null || typeof obj !== "object") {
          throw new Error(format(ERRS.ERR_PARAM_INVALID!, "record", obj));
        }
        const values: object = CollUtils.objToVals(this._fieldInfos, obj);
        const key = this.recordKey(values);
        let item = key == null ? undefined : keyed.get(key) ?? (clearAll ? undefined : this.getItemByKey(key));
        if (item) {
          updates.set(item, values);
        } else {
          item = this.createItem(values);
          newItems.push(item);
          keyed.set(item._key, item);
        }
        items.push(item);
      }
      for (const [item, values] of updates) {
        refresh.push(item._aspect._prepareRefresh(values));
      }
      if (clearAll) {
        this.clear();
      }
    } catch (error) {
      runAll(() => { throw error; }, ...newItems.map(item => () => item.dispose()));
      throw error;
    }

    for (const item of newItems) {
      this._appendItem(item);
      item._aspect._setIsAttached(true);
    }
    for (const apply of refresh) {
      apply();
    }
    if (newItems.length) {
      this._onCountChanged();
    }
    this._onCollectionChanged({ changeType: "Reset", reason: "None", oper: "Fill", items });
    this._onFillEnd({ items, newItems, reason: "None" });
    if (clearAll) {
      this.moveFirst();
    }
  }

  /** Returns items whose aspects mark them as new. */
  getNewItems(): TItem[] {
    return this.items.filter(item => item._aspect.isNew);
  }
  /** Resets change status on the list's items. */
  resetStatus(): void {
    for (const item of this.items) {
      item._aspect._resetStatus();
    }
  }
  /** Returns the list contents as an array. */
  toArray(): object[] {
    return this.items.map(item => item._aspect.vals);
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "BaseList";
  }
}


