/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ERRS } from "../../lang";
import { Utils } from "../utils/utils";
import { BaseCollection } from "./base";
import { IPropInfo } from "./int";
import { BaseList, IListItem } from "./list";

const { format } = Utils.str, sys = Utils.sys;

sys.getItemByProp = (obj: any, prop: string) => {
  if (obj instanceof BaseDictionary) {
    return (<BaseDictionary>obj).getItemByKey(prop);
  } else if (obj instanceof BaseCollection) {
    return (<BaseCollection>obj).getItemByPos(parseInt(prop, 10));
  } else {
    return null;
  }
};


/** BaseDictionary looks up list items by a designated key field. */
export abstract class BaseDictionary<TItem extends IListItem = IListItem> extends BaseList<TItem> {
  private readonly _keyName: string;

  constructor(keyName: string, props: IPropInfo[]) {
    if (!keyName) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID!, "keyName", keyName));
    }
    super(props);
    this._keyName = keyName;
    const keyFld = this.getFieldInfo(keyName);
    if (!keyFld) {
      throw new Error(format(ERRS.ERR_DICTKEY_IS_NOTFOUND!, keyName));
    }
    keyFld.isPrimaryKey = 1;
  }
  protected override recordKey(values: object): string {
    const key: unknown = sys.getProp(values, this._keyName);
    if (key == null || key === "") {
      throw new Error(format(ERRS.ERR_DICTKEY_IS_EMPTY!, this._keyName));
    }
    return String(key);
  }

  protected override _onItemAdded(item: TItem): void {
    super._onItemAdded(item);
    const oldkey = item._key, newkey = this.recordKey(item._aspect.vals);
    if (oldkey !== newkey) {
      this._remapItem(oldkey, newkey, item);
      this._onCollectionChanged({
        changeType: 'Remap',
        reason: 'None',
        oper: 'Commit',
        items: [item],
        old_key: oldkey,
        new_key: newkey
      });
    }
    this.objEvents.raiseProp(`[${item._key}]` as keyof this);
  }
  protected override _onRemoved(item: TItem): void {
    super._onRemoved(item);
    this.objEvents.raiseProp(`[${item._key}]` as keyof this);
  }
  /** Field containing the lookup key. */
  get keyName(): string {
    return this._keyName;
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "BaseDictionary";
  }
}
