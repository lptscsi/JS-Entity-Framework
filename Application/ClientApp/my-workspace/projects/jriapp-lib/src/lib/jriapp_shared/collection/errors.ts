import type { IValidationInfo } from "../int";
import { CoreUtils } from "../utils/coreutils";
import type { BaseCollection } from "./base";
import type {
  ICollItemArgs, ICollValidateFieldArgs, ICollValidateItemArgs, ICollectionItem, IErrors, IErrorsList
} from "./int";

const { Indexer, forEach } = CoreUtils;

/** Errors groups validation messages by item key and field name. */
export class Errors<TItem extends ICollectionItem> {
  private _errors: IErrorsList;
  private _owner: BaseCollection<TItem>;

  constructor(owner: BaseCollection<TItem>) {
    this._errors = Indexer();
    this._owner = owner;
  }
  private fieldKey(name: string | null): string {
    return name || "*";
  }

  private lookup(key: string): IErrors | undefined {
    return this._errors[key];
  }

  /** Carries outstanding validation messages over to the permanent item key. */
  remap(oldKey: string, newKey: string): void {
    const errors = this.lookup(oldKey);
    if (errors && oldKey !== newKey) {
      this._errors[newKey] = errors;
      delete this._errors[oldKey];
    }
  }

  /** Discards validation messages for all items. */
  clear(): void {
    this._errors = Indexer();
  }
  /** Runs validation for a complete item. */
  validateItem(item: TItem): IValidationInfo[] {
    const args: ICollValidateItemArgs<TItem> = { item: item, result: [] };
    return this._owner._getInternal().validateItem(args);
  }
  /** Checks one field against its validation rules. */
  validateItemField(item: TItem, fieldName: string): IValidationInfo | null {
    const args: ICollValidateFieldArgs<TItem> = { item: item, fieldName: fieldName, errors: <string[]>[] };
    return this._owner._getInternal().validateItemField(args);
  }
  /** Records several validation failures against an item. */
  addErrors(item: TItem, errors: IValidationInfo[]): void {
    errors.forEach((err) => {
      this.addError(item, err.fieldName, err.errors, true);
    });
    this.onErrorsChanged(item);
  }
  /** Adds a validation failure to the item's messages. */
  addError(item: TItem, fieldName: string | null, errors: string[], ignoreChangeErrors?: boolean): void {
    fieldName = this.fieldKey(fieldName);
    if (!(Array.isArray(errors) && errors.length > 0)) {
      this.removeError(item, fieldName, ignoreChangeErrors);
      return;
    }
    if (!this._errors[item._key]) {
      this._errors[item._key] = Indexer();
    }
    const itemErrors = this._errors[item._key];
    itemErrors[fieldName] = errors;
    if (!ignoreChangeErrors) {
      this.onErrorsChanged(item);
    }
  }
  /** Removes a field's validation error from the item. */
  removeError(item: TItem, fieldName: string, ignoreChangeErrors?: boolean): void {
    const itemErrors = this.lookup(item._key);
    if (!itemErrors) {
      return;
    }
    fieldName = this.fieldKey(fieldName);
    if (!itemErrors[fieldName]) {
      return;
    }
    delete itemErrors[fieldName];
    if (Object.keys(itemErrors).length === 0) {
      delete this._errors[item._key];
    }
    if (!ignoreChangeErrors) {
      this.onErrorsChanged(item);
    }
  }
  /** Clears every message associated with this item. */
  removeAllErrors(item: TItem): void {
    const itemErrors = this.lookup(item._key);
    if (!itemErrors) {
      return;
    }
    delete this._errors[item._key];
    this.onErrorsChanged(item);
  }
  /** Looks up the item's errors by its collection key. */
  getErrors(item: TItem): IErrors {
    return this._errors[item._key];
  }
  /** Propagates changes in the validation messages for an item. */
  onErrorsChanged(item: TItem): void {
    const args: ICollItemArgs<TItem> = { item: item };
    this._owner._getInternal().onErrorsChanged(args);
    item._aspect.raiseErrorsChanged();
  }
  /** Lists records that currently have validation messages. */
  getItemsWithErrors(): TItem[] {
    const res: TItem[] = [];
    forEach(this._errors, (key) => {
      const item = this._owner.getItemByKey(key);
      if (item) {
        res.push(item);
      }
    });
    return res;
  }
}
