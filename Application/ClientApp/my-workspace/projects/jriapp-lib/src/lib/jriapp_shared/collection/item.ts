/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseObject } from "../object";
import { ItemAspect } from "./aspect";
import { ICollectionItem } from "./int";

/** CollectionItem exposes an aspect-backed record and its collection key. */
export class CollectionItem<TAspect extends ItemAspect> extends BaseObject implements ICollectionItem {
  private __aspect: TAspect;

  constructor(aspect: TAspect) {
    super();
    this.__aspect = aspect;
  }
  /** Releases resources held by this object and its event subscriptions. */
  override dispose(): void {
    if (this.getIsDisposed()) {
      return;
    }
    this.setDisposing();
    const aspect = this.__aspect;
    if (!aspect.getIsStateDirty()) {
      aspect.dispose();
    }
    super.dispose();
  }
  /** Access to this record's fields and editing state. */
  get _aspect(): TAspect {
    return this.__aspect;
  }
  /** Identifier used to locate this item in its collection. */
  get _key(): string {
    return this.__aspect.key;
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "CollectionItem";
  }
}
