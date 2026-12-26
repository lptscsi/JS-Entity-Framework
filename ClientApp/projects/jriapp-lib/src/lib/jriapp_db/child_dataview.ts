/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { Utils } from "../jriapp_shared";
import { ICollection } from "../jriapp_shared/collection/int";
import { Association } from "./association";
import { DataView } from "./dataview";
import { IEntityItem } from "./int";

function validParent(association: Association, parent: IEntityItem): boolean {
  return !parent.getIsStateDirty() && !parent._aspect.isDetached && !parent._aspect.isDeleted &&
    association.parentDS.getItemByKey(parent._key) === parent;
}

/** Selects a relationship and the parent whose children should appear in the view. */
export interface IChildDataViewOptions<TItem extends IEntityItem> {
  /** Relationship used to find the visible children. */
  association: Association;
  /** Predicate that selects which source items appear in the view. */
  fn_filter?: (item: TItem) => boolean;
  /** Comparator that orders items within the view. */
  fn_sort?: (item1: TItem, item2: TItem) => number;
  /** Parent whose matching children the view displays. */
  parentItem?: IEntityItem | null;
  /** Delay for automatic refreshes in milliseconds. Defaults to 350. */
  refreshTimeout?: number;
  /** Skip the initial refresh. Subsequent parent changes still refresh the view. */
  explicitRefresh?: boolean;
}

/** ChildDataView shows the children of one parent through an association. */
export class ChildDataView<TItem extends IEntityItem = IEntityItem> extends DataView<TItem> {
  private _parent: IEntityItem | null;
  private _association: Association | null;

  constructor(options: IChildDataViewOptions<TItem>) {
    const association = options?.association;
    if (!association || association.getIsStateDirty()) {
      throw new Error("A live association is required.");
    }
    const parent = options.parentItem ?? null;
    if (parent && !validParent(association, parent)) {
      throw new Error("The parent must belong to the association's parent set.");
    }
    super({
      dataSource: association.childDS as unknown as ICollection<TItem>,
      fn_filter: options.fn_filter,
      fn_sort: options.fn_sort,
      refreshTimeout: options.refreshTimeout ?? 350
    });
    this._association = association;
    this._parent = parent;

    association.objEvents.addOnDisposed(() => this.dispose(), this.uniqueID);
    const parents = association.parentDS;
    parents.addOnCollChanged(args => {
      if (this._parent && args.changeType === "Remove" && args.items.includes(this._parent)) {
        this.parentItem = null;
      }
    }, this.uniqueID);
    parents.addOnCleared(() => { this.parentItem = null; }, this.uniqueID);
    parents.addOnStatusChanged(({ item }) => {
      if (this._parent === item && item._aspect.isDeleted) {
        this.parentItem = null;
      }
    }, this.uniqueID);

    if (parent && !options.explicitRefresh) {
      void Utils.async.observeReported(this.refresh());
    }
  }

  protected override get _requiresProjection(): boolean {
    return true;
  }

  protected override projectionItems(ds: ICollection<TItem>): TItem[] {
    const parent = this._parent;
    const association = this._association;
    if (!parent || !association || !validParent(association, parent)) {
      return [];
    }
    const candidates = this.fn_itemsProvider?.(ds) ?? association.getChildItems(parent) as TItem[];
    return candidates.filter(item => ds.getItemByKey(item._key) === item && association.isParentChild(parent, item));
  }

  override addNew(): TItem {
    const association = this._association;
    if (!association || !this._parent || !validParent(association, this._parent)) {
      throw new Error("Select an active parent before adding a child.");
    }
    return super.addNew();
  }

  protected override _onItemAdded(item: TItem): void {
    const association = this._association;
    const parent = this._parent;
    if (!association || !parent) {
      throw new Error("The parent is no longer available.");
    }
    if (association.childToParentName) {
      item._aspect._setNavFieldVal(association.childToParentName, parent);
    } else {
      association.childFldInfos.forEach((field, index) => {
        item._aspect._setFieldVal(field.fieldName, parent._aspect._getFieldVal(association.parentFldInfos[index].fieldName));
      });
    }
    if (!association.isParentChild(parent, item)) {
      throw new Error("Could not associate the child with the selected parent.");
    }
    super._onItemAdded(item);
  }

  /** Stops tracking changes to the parent and child collections. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this._association?.objEvents.offNS(this.uniqueID);
    this._association?.parentDS.objEvents.offNS(this.uniqueID);
    this._parent = null;
    this._association = null;
    super.dispose();
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return !this._association ? "ChildDataView" : ("ChildDataView for " + this._association.toString());
  }
  /** Assign the parent whose children should appear in this view. */
  get parentItem(): IEntityItem | null {
    return this._parent;
  }
  set parentItem(v: IEntityItem | null) {
    if (!this._association || this.getIsStateDirty() || v === this._parent) {
      return;
    }
    if (v && !validParent(this._association, v)) {
      throw new Error("The parent must belong to the association's parent set.");
    }
    this._parent = v;
    this.releasePendingRow();
    if (this.count || this.totalCount || this.pageIndex) {
      this.clear();
      this._onViewRefreshed({});
    }
    void Utils.async.observeReported(this.refresh());
    this.objEvents.raiseProp("parentItem");
  }
  /** Relationship used to find the visible children. */
  get association(): Association | null {
    return this._association;
  }
}

/** Child view with the framework's common entity type. */
export type TChildDataView = ChildDataView;
