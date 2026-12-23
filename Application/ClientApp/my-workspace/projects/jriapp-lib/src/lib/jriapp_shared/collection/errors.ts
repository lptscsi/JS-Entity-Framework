import type { IValidationInfo } from "../int";
import { CoreUtils } from "../utils/coreutils";
import { runAll } from "../utils/run-all";
import type { BaseCollection } from "./base";
import type { ICollectionItem, IErrors } from "./int";
import { Validations } from "./validation";

/** Validation follows the record even when its temporary key is replaced. */
export class Errors<TItem extends ICollectionItem> {
  private readonly messages = new Map<TItem, Map<string, string[]>>();

  constructor(private readonly owner: BaseCollection<TItem>) {}

  /** Notify live bindings when clearing errors, but skip notifications during teardown. */
  clear(silent = false): void {
    const affected = silent ? [] : Array.from(this.messages.keys());
    this.messages.clear();
    runAll(...affected.map(item => () => this.onErrorsChanged(item)));
  }

  /** Runs validation for a complete item. */
  validateItem(item: TItem): IValidationInfo[] {
    return this.owner._getInternal().validateItem({ item, result: [] });
  }

  /** Checks one field against its validation rules. */
  validateItemField(item: TItem, fieldName: string): IValidationInfo | null {
    return this.owner._getInternal().validateItemField({ item, fieldName, errors: [] });
  }

  private replace(item: TItem, name: string | null, errors: readonly string[]): boolean {
    const field = name || "*";
    let fields = this.messages.get(item);
    if (!Array.isArray(errors) || !errors.length) {
      if (!fields?.delete(field)) {
        return false;
      }
      if (!fields.size) {
        this.messages.delete(item);
      }
      return true;
    }

    // Late validation results must not attach to a replacement with the same key.
    if (item._aspect.isDetached || this.owner.getItemByKey(item._key) !== item) {
      return false;
    }
    const previous = fields?.get(field);
    if (previous && previous.length === errors.length && previous.every((message, i) => message === errors[i])) {
      return false;
    }
    if (!fields) {
      fields = new Map();
      this.messages.set(item, fields);
    }
    fields.set(field, [...errors]);
    return true;
  }

  /** Replace the supplied fields together, preserving repeated messages in input order. */
  addErrors(item: TItem, errors: IValidationInfo[]): void {
    let changed = false;
    for (const entry of Validations.distinct(errors)) {
      if (this.replace(item, entry.fieldName, entry.errors)) {
        changed = true;
      }
    }
    if (changed) {
      this.onErrorsChanged(item);
    }
  }

  /** Replace the messages for a single field, or remove them with an empty array. */
  addError(item: TItem, fieldName: string | null, errors: string[], ignoreChangeErrors = false): void {
    if (this.replace(item, fieldName, errors) && !ignoreChangeErrors) {
      this.onErrorsChanged(item);
    }
  }

  removeError(item: TItem, fieldName: string | null, ignoreChangeErrors = false): void {
    this.addError(item, fieldName, [], ignoreChangeErrors);
  }

  removeAllErrors(item: TItem): void {
    if (this.messages.delete(item)) {
      this.onErrorsChanged(item);
    }
  }

  hasErrors(item: TItem): boolean {
    return this.messages.has(item);
  }

  /** Return an independent snapshot so callers cannot bypass change notifications. */
  getErrors(item: TItem): IErrors | undefined {
    const fields = this.messages.get(item);
    if (!fields) {
      return undefined;
    }
    const snapshot = CoreUtils.Indexer<string[]>();
    for (const [field, messages] of fields) {
      snapshot[field] = [...messages];
    }
    return snapshot;
  }

  onErrorsChanged(item: TItem): void {
    runAll(
      () => this.owner._getInternal().onErrorsChanged({ item }),
      () => item._aspect.raiseErrorsChanged()
    );
  }

  getItemsWithErrors(): TItem[] {
    return Array.from(this.messages.keys());
  }
}
