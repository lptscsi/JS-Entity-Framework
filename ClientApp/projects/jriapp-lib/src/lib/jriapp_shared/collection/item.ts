/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseObject } from "../object";
import { runAll } from "../utils/run-all";
import { ItemAspect } from "./aspect";
import { ICollectionItem } from "./int";

/** CollectionItem exposes an aspect-backed record and its collection key. */
export class CollectionItem<TAspect extends ItemAspect> extends BaseObject implements ICollectionItem {
  constructor(private readonly __aspect: TAspect) {
    super();
  }
  /** Either side can initiate disposal when the collection removes a record. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    runAll(
      () => {
        if (!this.__aspect.getIsStateDirty()) {
          this.__aspect.dispose();
        }
      },
      () => super.dispose()
    );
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
