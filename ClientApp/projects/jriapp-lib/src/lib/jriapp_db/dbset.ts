/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
    BaseObject,
    Debounce, LocaleERRS as ERRS, IBaseObject,
    IIndexer,
    IValidationInfo, TEventHandler, TPriority, Utils
} from "../jriapp_shared";
import { runAll } from "../jriapp_shared/utils/run-all";
import { BaseCollection } from "../jriapp_shared/collection/base";
import { COLL_CHANGE_OPER, COLL_CHANGE_REASON, ITEM_STATUS, SORT_ORDER } from "../jriapp_shared/collection/const";
import { IFieldInfo, IInternalCollMethods } from "../jriapp_shared/collection/int";
import { CollUtils, ValueUtils, WalkFieldCB } from "../jriapp_shared/collection/utils";
import { REFRESH_MODE } from "./const";
import { DataQuery, TDataQuery } from "./dataquery";
import { DbContext } from "./dbcontext";
import { dynamicGroupGetter, validateDynamicGroup } from "./complexprop";
import { EntityAspect } from "./entity_aspect";
import { IAssociationInfo, ICalcFieldImpl, IColumn, IDbSetConstuctorOptions, IDbSetLoadedArgs, IEntityItem, INavFieldImpl, IQueryResponse, IQueryResult, IRowData, IRowInfo, ITrackAssoc } from "./int";

const utils = Utils, { isArray, isNt } = utils.check, { format } = utils.str,
  { getValue, setValue, merge, forEach, Indexer } = utils.core, ERROR = utils.err,
  { parseValue, stringifyValue } = ValueUtils, { getPKFields, walkField, walkFields, objToVals, initVals, getObjectField } = CollUtils;

function doFieldDependences(dbSet: DbSet, info: IFieldInfo) {
  if (!info.dependentOn) {
    return;
  }
  const deps: string[] = info.dependentOn.split(",");
  for (const depOn of deps) {
    const depOnFld = dbSet.getFieldInfo(depOn);
    if (!depOnFld) {
      throw new Error(format(ERRS.ERR_CALC_FIELD_DEFINE!, depOn));
    }
    if (info === depOnFld) {
      throw new Error(format(ERRS.ERR_CALC_FIELD_SELF_DEPEND!, depOn));
    }
    if (depOnFld.dependents!.indexOf(info.fullName!) < 0) {
      depOnFld.dependents!.push(info.fullName!);
    }
  }
}

/** Service result and load settings used to populate a set. */
export interface IFillFromServiceArgs {
  /** Page count sent with the request, even if the server returned fewer pages. */
  requestedPages?: number;
  /** Response containing the returned rows. */
  res: IQueryResponse;
  /** Operation that caused the collection to change. */
  reason: COLL_CHANGE_REASON;
  /** Query associated with the load. */
  query: TDataQuery;
  /** Callback for completing related work after the rows have been applied. */
  onFillEnd: () => void;
}

/** Settings for restoring a previously loaded page. */
export interface IFillFromCacheArgs {
  /** Operation that caused the collection to change. */
  reason: COLL_CHANGE_REASON;
  /** Query associated with the load. */
  query: TDataQuery;
}

/** Framework operations for loading records and tracking pending changes. */
export interface IInternalDbSetMethods<TItem extends IEntityItem = IEntityItem> extends IInternalCollMethods<TItem> {
  /** Evaluates a calculated field for an entity. */
  getCalcFieldVal(fieldName: string, item: IEntityItem): any;
  /** Resolves the related record or records for a navigation property. */
  getNavFieldVal(fieldName: string, item: IEntityItem): any;
  /** Updates a relationship through its navigation property. */
  setNavFieldVal(fieldName: string, item: IEntityItem, value: any): void;
  /** Prepares paging and query state before reading rows. */
  beforeLoad(query: DataQuery<TItem>, oldQuery: DataQuery<TItem>): void;
  /** Lists navigation names that point to parent records. */
  getChildToParentNames(childFieldName: string): string[];
  /** Converts service rows into items and updates the collection. */
  fillFromService(info: IFillFromServiceArgs): IQueryResult<TItem>;
  /** Restores items from the selected cached page. */
  fillFromCache(info: IFillFromCacheArgs): IQueryResult<TItem>;
  /** Applies server keys and values after a successful save. */
  commitChanges(rows: IRowInfo[]): void;
  /** Attaches server validation errors to the matching item. */
  setItemInvalid(row: IRowInfo): TItem;
  /** Builds the rows to submit for pending edits. */
  getChanges(): IRowInfo[];
  /** Describes relationships needed to reconcile keys during a save. */
  getTrackAssocInfo(): ITrackAssoc[];
  /** Includes an item in the next change set. */
  addToChanged(item: TItem): void;
  /** Removes the keyed item from change tracking. */
  removeFromChanged(key: string): void;
  /** Updates tracking after a record changes status. */
  onItemStatusChanged(item: TItem, oldStatus: ITEM_STATUS): void;
  /** Sets the query used for subsequent page changes. */
  setQuery(query: DataQuery<TItem>): void;
}

export const enum DBSET_EVENTS {
  refreshed = "dbset_refreshed",
  loaded = "dbset_loaded"
}

/** Constructor contract for a typed set. */
export interface IDbSetConstructor<TItem extends IEntityItem = IEntityItem> {
  /** Creates a set from the service metadata and context. */
  new(options: IDbSetConstuctorOptions): DbSet<TItem>;
}

/** DbSet manages records of one service type and tracks their unsaved changes. */
export class DbSet<TItem extends IEntityItem = IEntityItem> extends BaseCollection<TItem> {
  private _dbContext: DbContext | null;
  private _isSubmitOnDelete: boolean;
  private _trackAssoc: { [name: string]: IAssociationInfo; };
  private _fieldMap: IIndexer<IFieldInfo>;
  private _fieldInfos: IFieldInfo[];
  private _trackAssocMap: { [childFieldName: string]: string[]; };
  private _childAssocMap: { [fieldName: string]: IAssociationInfo; };
  private _parentAssocMap: { [fieldName: string]: IAssociationInfo; };
  private readonly _pendingDeletes = new WeakMap<TItem, symbol>();
  private _changeCount: number;
  private _changeCache: { [key: string]: TItem; };
  protected _navfldMap: { [fieldName: string]: INavFieldImpl<TItem>; };
  protected _calcfldMap: { [fieldName: string]: ICalcFieldImpl<TItem>; };
  protected _ignorePageChanged: boolean;
  protected _query: DataQuery<TItem> | null;
  private _pageDebounce: Debounce | null;
  private _dbSetName: string;
  private _pkFields: IFieldInfo[];
  private _isPageFilled: boolean;
  private _newKey: number;
  protected _itemFactory: {
    (aspect: EntityAspect): TItem;
  } | null;

  constructor(private readonly opts: IDbSetConstuctorOptions) {
    super();
    const self = this, dbContext = opts.dbContext, dbSetInfo = opts.dbSetInfo;
    // Field indexing writes full names and dependency lists. Keep them out of shared descriptors.
    const path = new Set<IFieldInfo>();
    const copy = (field: IFieldInfo): IFieldInfo => {
      if (path.has(field)) throw new Error('Cyclic field definition: ' + field.fieldName);
      path.add(field);
      const state = {...field, nested: field.nested?.map(copy) ?? null};
      path.delete(field);
      return state;
    };
    const fieldInfos = dbSetInfo.fieldInfos.map(copy);
    this._dbContext = dbContext;
    this._dbSetName = dbSetInfo.dbSetName;
    this.options.enablePaging = dbSetInfo.enablePaging;
    this.options.pageSize = dbSetInfo.pageSize;
    this._query = null;
    this._isSubmitOnDelete = false;
    this._navfldMap = Indexer();
    this._calcfldMap = Indexer();
    this._fieldMap = Indexer();
    this._fieldInfos = fieldInfos;
    this._pkFields = getPKFields(fieldInfos);
    this._isPageFilled = false;
    this._newKey = 0;
    this._itemFactory = opts.itemFactory ?? null;

    // used when page index is changed
    this._pageDebounce = new Debounce(400);
    // association infos maped by name
    // we should track changes in navigation properties for this associations
    this._trackAssoc = Indexer();
    // map childToParentName by childField as a key
    this._trackAssocMap = Indexer();
    // map association infos by childToParent fieldname
    this._childAssocMap = Indexer();
    // map association infos by parentToChildren fieldname
    this._parentAssocMap = Indexer();

    this._changeCount = 0;
    this._changeCache = Indexer();
    this._ignorePageChanged = false;
    for (const f of fieldInfos) {
      if (!this._itemFactory && f.fieldType === "Object") {
        validateDynamicGroup(f);
      }
      self._fieldMap[f.fieldName] = f;
      walkField(f, (fld, fullName) => {
        fld.dependents = [];
        fld.fullName = fullName;
      });
    }

    walkFields(fieldInfos, (fld, fullName) => {
      if (fld.fieldType === 'Navigation') {
        // navigation fields can NOT be on nested fields
        setValue(self._navfldMap, fullName, self._doNavigationField(opts, fld), true);
      } else if (fld.fieldType === 'Calculated') {
        // calculated fields can be on nested fields
        setValue(self._calcfldMap, fullName, self._doCalculatedField(fld), true);
      }
    });

    self._mapAssocFields();
    self.permissions.canRefreshRow = true;
    const extraInternal = {
      getCalcFieldVal: (fieldName: string, item: TItem) => {
        return self._getCalcFieldVal(fieldName, item);
      },
      getNavFieldVal: (fieldName: string, item: TItem) => {
        return self._getNavFieldVal(fieldName, item);
      },
      setNavFieldVal: (fieldName: string, item: TItem, value: any) => {
        self._setNavFieldVal(fieldName, item, value);
      },
      beforeLoad: (query: DataQuery<TItem>, oldQuery: DataQuery<TItem>) => {
        self._beforeLoad(query, oldQuery);
      },
      getChildToParentNames: (childFieldName: string) => {
        return self._getChildToParentNames(childFieldName);
      },
      fillFromService: (info: IFillFromServiceArgs) => {
        return self._fillFromService(info);
      },
      fillFromCache: (info: IFillFromCacheArgs) => {
        return self._fillFromCache(info);
      },
      commitChanges: (rows: IRowInfo[]) => {
        self._commitChanges(rows);
      },
      setItemInvalid: (row: IRowInfo) => {
        return self._setItemInvalid(row);
      },
      getChanges: () => {
        return self._getChanges();
      },
      getTrackAssocInfo: () => {
        return self._getTrackAssocInfo();
      },
      addToChanged: (item: TItem) => {
        self._addToChanged(item);
      },
      removeFromChanged: (key: string) => {
        self._removeFromChanged(key);
      },
      onItemStatusChanged: (item: TItem, oldStatus: ITEM_STATUS) => {
        self._onItemStatusChanged(item, oldStatus);
      },
      setQuery: (query: DataQuery<TItem>) => {
        self._setQuery(query);
      }
    };
    let internal = this._getInternal();
    this._setInternal(merge(extraInternal, internal));
    this.dbContext.objEvents.onProp("isSubmiting", () => {
      self.objEvents.raiseProp("isBusy");
    }, this.uniqueID);
    this.objEvents.onProp("isLoading", () => {
      self.objEvents.raiseProp("isBusy");
    });
    if (!this._itemFactory) {
      this._itemFactory = this._buildEntityType({...opts, dbSetInfo:{...dbSetInfo,fieldInfos}});
    }
  }
  /** Releases the set's records, query and pending paging work. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    const debounce = this._pageDebounce;
    this._pageDebounce = null;
    runAll(
      () => debounce?.dispose(),
      () => this._destroyQuery(),
      () => super.dispose(),
      () => {
        this._changeCache = Indexer();
        this._changeCount = 0;
      }
    );
  }

  protected override releaseResources(): void {
    const dbContext = this.dbContext;
    this._dbContext = null;
    dbContext?.objEvents.offNS(this.uniqueID);
    this._navfldMap = Indexer();
    this._calcfldMap = Indexer();
    super.releaseResources();
  }
  /** Creates a collection item from its aspect. */
  override itemFactory(aspect: EntityAspect): TItem {
    if (!this._itemFactory) {
      throw new Error('ItemFactory is not implemented');
    }
    return this._itemFactory(aspect);
  }
  /** Offers the failure to registered error handlers. */
  public override handleError(error: any, source: any): boolean {
    return (!this._dbContext) ? super.handleError(error, source) : this._dbContext.handleError(error, source);
  }
  protected _mapAssocFields(): void {
    const trackAssoc = this._trackAssoc, tasKeys = Object.keys(trackAssoc), trackAssocMap = this._trackAssocMap;
    const len = tasKeys.length;
    for (let i = 0; i < len; i += 1) {
      const assoc: IAssociationInfo = trackAssoc[tasKeys[i]], len2 = assoc.fieldRels.length;
      for (let j = 0; j < len2; j += 1) {
        const frel: { childField: string; parentField: string; } = assoc.fieldRels[j];
        if (!isArray(trackAssocMap[frel.childField])) {
          trackAssocMap[frel.childField] = [assoc.childToParentName];
        } else {
          trackAssocMap[frel.childField].push(assoc.childToParentName);
        }
      }
    }
  }
  protected _doNavigationField(opts: IDbSetConstuctorOptions, fieldInfo: IFieldInfo): INavFieldImpl<TItem> {
    const name = fieldInfo.fieldName;
    const { association, isChild } = this._resolveNavigation(opts, name);
    const lookup = () => this.dbContext.getAssociation(association.name);
    const readOnly = () => {
      throw new Error(`Navigation set function for the field: ${name} is not implemented`);
    };
    if (!isChild) {
      this._parentAssocMap[name] = association;
      fieldInfo.isReadOnly = true;
      return { getFunc: item => lookup().getChildItems(item), setFunc: readOnly };
    }

    this._childAssocMap[name] = association;
    fieldInfo.isReadOnly = association.fieldRels.some(({ childField }) => {
      const field = this.getFieldInfo(childField);
      return field.isReadOnly && !field.allowClientDefault;
    });
    if (!fieldInfo.isReadOnly) {
      this._trackAssoc[association.name] = association;
    }
    return {
      getFunc: item => lookup().getParentItem(item),
      setFunc: fieldInfo.isReadOnly ? readOnly : (parent, item) => this._assignParent(association, item, parent)
    };
  }

  private _resolveNavigation(opts: IDbSetConstuctorOptions, name: string) {
    const children = opts.childAssoc.filter(a => a.childToParentName === name);
    const isChild = children.length > 0;
    const matches = isChild ? children : opts.parentAssoc.filter(a => a.parentToChildrenName === name);
    if (matches.length !== 1) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID_TYPE!, "assocs", "Array"));
    }
    return { association: matches[0], isChild };
  }

  private _assignParent(info: IAssociationInfo, item: TItem, parent: IEntityItem | null): void {
    const assoc = this.dbContext.getAssociation(info.name);
    if (parent && parent._aspect?.dbSetName !== assoc.parentDS.dbSetName) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID_TYPE!, "value", assoc.parentDS.dbSetName));
    }
    const name = info.childToParentName;
    if (parent?._aspect.isNew) {
      item._aspect._setFieldVal(name, parent._key);
      return;
    }

    // Generated setters can reject a change silently or throw during validation.
    for (const [index, field] of assoc.childFldInfos.entries()) {
      const value: unknown = parent ? Reflect.get(parent, assoc.parentFldInfos[index].fieldName) : null;
      if (!Reflect.set(item, field.fieldName, value) || Reflect.get(item, field.fieldName) !== value) {
        return;
      }
    }
    if (item._aspect._getFieldVal(name)) {
      item._aspect._setFieldVal(name, null);
    }
  }
  protected _doCalculatedField(fieldInfo: IFieldInfo): ICalcFieldImpl<TItem> {
    const self = this, result: ICalcFieldImpl<TItem> = {
      getFunc: (_item) => { throw new Error(format("Calculated field:'{0}' is not initialized", fieldInfo.fieldName)); }
    };
    fieldInfo.isReadOnly = true;
    if (!!fieldInfo.dependentOn) {
      doFieldDependences(self as unknown as DbSet<IEntityItem>, fieldInfo);
    }
    return result;
  }
  protected _refreshValues(path: string, item: IEntityItem, values: any[], columns: IColumn[], rm: REFRESH_MODE): void {
    const self = this, dependents = utils.core.Indexer();

    values.forEach((value, index) => {
      const name: IColumn = columns[index], fieldName = path + name.name, fld = self.getFieldInfo(fieldName);
      if (!fld) {
        throw new Error(format(ERRS.ERR_DBSET_INVALID_FIELDNAME!, self.dbSetName, fieldName));
      }

      if (fld.fieldType === 'Object') {
        // for object fields the value should be an array of values - recursive processing
        self._refreshValues(fieldName + ".", item, <any[]>value, name.nested!, rm);
      } else {
        // for other fields the value is a string
        item._aspect._refreshValue(value, fieldName, rm, dependents);
      }
    });

    if (!path) {
      this.objEvents.raise(DBSET_EVENTS.refreshed, { item });
    }
    item._aspect._updateDependents(dependents);
  }
  protected _applyFieldVals(vals: any, path: string, values: any[], columns: IColumn[]) {
    const self = this;
    values.forEach((value, index) => {
      const name: IColumn = columns[index], fieldName = path + name.name,
        fld = self.getFieldInfo(fieldName);
      if (!fld) {
        throw new Error(format(ERRS.ERR_DBSET_INVALID_FIELDNAME!, self.dbSetName, fieldName));
      }

      if (fld.fieldType === 'Object') {
        // for object fields the value should be an array of values - recursive processing
        self._applyFieldVals(vals, fieldName + ".", <any[]>value, name.nested!);
      } else {
        // for other fields the value is a string, which is parsed to a typed value
        const val = parseValue(value, fld.dataType);
        setValue(vals, fieldName, val, false);
      }
    });
  }
  protected _getNewKey(): string {
    // client's item ID
    const key = "clkey_" + this._newKey;
    this._newKey += 1;
    return key;
  }
  // override
  protected override _onItemAdded(item: TItem): void {
    super._onItemAdded(item);
    this._addToChanged(item);
  }
  // override
  protected _createNew(): TItem {
    return this.createEntityFromData(null, null);
  }
  // override
  protected override _clear(reason: COLL_CHANGE_REASON, oper: COLL_CHANGE_OPER): void {
    try {
      super._clear(reason, oper);
    } finally {
      this._newKey = 0;
      this._isPageFilled = false;
    }
  }
  protected override _onPageChanging(): boolean {
    const res = super._onPageChanging();
    if (!res) {
      return res;
    }
    this.rejectChanges();

    const query = this.query;
    if (query && !query.getIsStateDirty() && query.loadPageCount > 1 && this._isPageFilled) {
      query._getInternal().updateCache(this.pageIndex, this.items);
    }
    return res;
  }
  protected override _onPageChanged(): void {
    this._isPageFilled = false;
    this.cancelEdit();
    super._onPageChanged();
    const query = this._query;
    if (this._ignorePageChanged || !query || query.getIsStateDirty()) {
      return;
    }
    const page = this.pageIndex;
    query.pageIndex = page;
    void utils.async.observeReported(this._pageDebounce?.enque(() => {
      if (this.getIsStateDirty() || query !== this._query || query.getIsStateDirty() || page !== query.pageIndex) {
        return Promise.resolve();
      }
      const load = this.dbContext._getInternal().load(query as unknown as DataQuery<IEntityItem>, "PageChange");
      return utils.async.observeReported(load);
    }));
  }
  protected override _onPageSizeChanged(): void {
    super._onPageSizeChanged();
    if (!!this._query) {
      this._query.pageSize = this.pageSize;
    }
  }
  protected override _getStrValue(val: any, fieldInfo: IFieldInfo): string {
    return stringifyValue(val, fieldInfo.dataType)!;
  }
  protected _getKeyValue(vals: any): string {
    const pkFlds = this._pkFields, len = pkFlds.length;
    if (len === 1) {
      const val = getValue(vals, pkFlds[0].fieldName);
      if (isNt(val)) {
        throw new Error(`Empty key field value for: ${pkFlds[0].fieldName}`);
      }
      return this._getStrValue(val, pkFlds[0])!;
    } else {
      const pkVals: string[] = [];
      for (let i = 0; i < len; i += 1) {
        const val = getValue(vals, pkFlds[i].fieldName);
        if (isNt(val)) {
          throw new Error(`Empty key field value for: ${pkFlds[i].fieldName}`);
        }
        const strval = this._getStrValue(val, pkFlds[i]);
        pkVals.push(strval);
      }
      return pkVals.join(";");
    }
  }
  protected _getCalcFieldVal(fieldName: string, item: TItem): any {
    try {
      const val: ICalcFieldImpl<TItem> = getValue(this._calcfldMap, fieldName);
      return val.getFunc.call(item, item);
    } catch (err) {
      ERROR.reThrow(err, this.handleError(err, this));
    }
  }
  protected _getNavFieldVal(fieldName: string, item: TItem): any {
    const val: INavFieldImpl<TItem> = getValue(this._navfldMap, fieldName);
    return val.getFunc.call(item, item);
  }
  protected _setNavFieldVal(fieldName: string, item: TItem, value: any): void {
    const val: INavFieldImpl<TItem> = getValue(this._navfldMap, fieldName);
    val.setFunc.call(item, value, item);
  }
  protected _buildEntityType(options: IDbSetConstuctorOptions): (aspect: EntityAspect) => TItem {
    const { dbSetName, fieldInfos } = options.dbSetInfo;
    const descriptors: PropertyDescriptorMap = Object.create(null);

    class DynamicEntity extends BaseObject implements IEntityItem {
      /** Shared diagnostic name for all records of this set. */
      declare readonly _typename: string;

      constructor(private readonly __aspect: EntityAspect) {
        super();
        Object.seal(this);
      }

      /** Provides access to this record's data and editing state. */
      get _aspect(): EntityAspect {
        return this.__aspect;
      }

      /** Follows key changes when the server assigns a permanent identifier. */
      get _key(): string {
        return this.__aspect.key;
      }

      /** Returns the entity type name derived from the DbSet metadata. */
      override toString(): string {
        return this._typename;
      }

      /** Releases the aspect and listeners even if aspect cleanup fails. */
      override dispose(): void {
        if (this.getIsStateDirty()) {
          return;
        }
        this.setDisposing();
        try {
          if (!this.__aspect.getIsStateDirty()) {
            this.__aspect.dispose();
          }
        } finally {
          super.dispose();
        }
      }
    }

    for (const field of fieldInfos) {
      descriptors[field.fieldName] = this._fieldDescriptor(field);
    }

    // Lock the class accessors without changing their getters or enumerability.
    descriptors["_aspect"] = { configurable: false };
    descriptors["_key"] = { configurable: false };
    descriptors["_typename"] = {
      value: `${dbSetName}Entity`, enumerable: true, writable: true, configurable: true
    };
    Object.defineProperties(DynamicEntity.prototype, descriptors);

    // Metadata supplies the additional fields required by the concrete item type.
    return aspect => {
      const item: IEntityItem = new DynamicEntity(aspect);
      return item as TItem;
    };
  }

  private _fieldDescriptor(field: IFieldInfo): PropertyDescriptor {
    const { fieldName, fieldType } = field;
    if (fieldType === "Object") {
      const getGroup = dynamicGroupGetter(field);
      return {
        enumerable: true,
        configurable: false,
        get(this: IEntityItem) { return getGroup(this._aspect); }
      };
    }

    const read = fieldType === "Calculated" ? "_getCalcFieldVal"
      : fieldType === "Navigation" ? "_getNavFieldVal" : "_getFieldVal";
    const descriptor: PropertyDescriptor = {
      enumerable: true,
      configurable: false,
      get(this: IEntityItem) { return this._aspect[read](fieldName); }
    };
    if (fieldType !== "Calculated" && !this.getFieldInfo(fieldName).isReadOnly) {
      const write = fieldType === "Navigation" ? "_setNavFieldVal" : "_setFieldVal";
      descriptor.set = function (this: IEntityItem, value: unknown) {
        this._aspect[write](fieldName, value);
      };
    }
    return descriptor;
  }
  protected _beforeLoad(query: DataQuery<TItem>, oldQuery: DataQuery<TItem>): void {
    if (!!query.isForAppend) {
      query.pageSize = this.pageSize;
      query.pageIndex = this.pageIndex;
      this._query = query;
    } else {
      if (oldQuery !== query) {
        query.pageIndex = 0;
        this._query = query;

        if (!!oldQuery) {
          oldQuery.dispose();
        }
      }

      if (query.pageSize !== this.pageSize) {
        this._ignorePageChanged = true;
        try {
          this.pageIndex = 0;
          this.pageSize = query.pageSize;
        } finally {
          this._ignorePageChanged = false;
        }
      }

      if (query.pageIndex !== this.pageIndex) {
        this._ignorePageChanged = true;
        try {
          this.pageIndex = query.pageIndex;
        } finally {
          this._ignorePageChanged = false;
        }
      }

      if (!query.isCacheValid) {
        query._getInternal().clearCache();
      }
    }
  }
  protected _getChildToParentNames(childFieldName: string): string[] { return this._trackAssocMap[childFieldName]; }
  protected _afterFill(result: IQueryResult<TItem>, isClearAll?: boolean) {
    const self = this;
    // fetchedItems is null when loaded from the data cache
    if (!isNt(result.fetchedItems)) {
      this._onLoaded(result.fetchedItems!);
    }

    this._onCollectionChanged({
      changeType: !isClearAll ? 'Add' : 'Reset',
      reason: result.reason,
      oper: 'Fill',
      items: result.newItems
    });

    this._onFillEnd({
      items: result.items,
      newItems: result.newItems,
      reason: result.reason
    });

    this._isPageFilled = true;

    if (!!isClearAll) {
      self.moveFirst();
    }
  }
  private _readRows(rows: IRowData[], columns: IColumn[]): TItem[] {
    return rows.map(row => {
      if (!row.k) {
        throw new Error(ERRS.ERR_KEY_IS_EMPTY);
      }
      const item = this.getItemByKey(row.k);
      if (!item) {
        return this.createEntityFromData(row, columns);
      }
      this._refreshValues("", item, row.v, columns, "RefreshCurrent");
      return item;
    });
  }

  private _attachItems(records: TItem[]): Pick<IQueryResult<TItem>, "items" | "newItems"> {
    const newItems: TItem[] = [];
    const items = records.map(item => {
      const existing = this.getItemByKey(item._key);
      if (existing) {
        return existing;
      }
      this._appendItem(item);
      newItems.push(item);
      item._aspect._setIsAttached(true);
      return item;
    });
    if (newItems.length) {
      this._onCountChanged();
    }
    return { items, newItems };
  }

  private _fillLocal(append: boolean, read: () => TItem[]): IQueryResult<TItem> {
    this._destroyQuery();
    if (!append) {
      this._clear("None", "Fill");
    }
    const fetchedItems = read();
    const result: IQueryResult<TItem> = {
      ...this._attachItems(fetchedItems),
      fetchedItems,
      reason: "None",
      outOfBandData: null
    };
    this.totalCount = this.count;
    this._afterFill(result, !append);
    return result;
  }

  protected _fillFromService(info: IFillFromServiceArgs): IQueryResult<TItem> {
    const res = info.res, columns = res.columns, rows = res.rows || [],
      query = info.query;
    let isClearAll = true;

    if (!!query && !query.getIsStateDirty()) {
      isClearAll = query.isClearPrevData;
      if (query.isClearCacheOnEveryLoad) {
        query._getInternal().clearCache();
      }
      if (isClearAll) {
        this._clear(info.reason, 'Fill');
      }
    }

    const fetchedItems = this._readRows(rows, columns);
    let pageItems = fetchedItems;

    if (!!query && !query.getIsStateDirty()) {
      if (query.isIncludeTotalCount && !isNt(res.totalCount)) {
        this.totalCount = res.totalCount;
      }

      if (query.loadPageCount > 1 && query.isPagingEnabled) {
        const dataCache = query._getInternal().getCache();
        if (query.isIncludeTotalCount && !isNt(res.totalCount)) {
          dataCache.totalCount = res.totalCount;
        }
        dataCache.fill(res.pageIndex, fetchedItems, info.requestedPages ?? res.pageCount);
        pageItems = <TItem[]>dataCache.getPageItems(query.pageIndex);
      }
    }

    const result: IQueryResult<TItem> = {
      ...this._attachItems(pageItems),
      fetchedItems,
      reason: info.reason,
      outOfBandData: res.extraInfo,
      ...(res.page && {page: res.page}),
      ...(res.extensions != null && {extensions: res.extensions})
    };

    info.onFillEnd();
    this._afterFill(result, isClearAll);
    return result;
  }
  protected _fillFromCache(args: IFillFromCacheArgs): IQueryResult<TItem> {
    const query = args.query;
    if (!query) {
      throw new Error(format(ERRS.ERR_ASSERTION_FAILED!, "query is not null"));
    }
    if (query.getIsStateDirty()) {
      throw new Error(format(ERRS.ERR_ASSERTION_FAILED!, "query not destroyed"));
    }
    const dataCache = query._getInternal().getCache(), arr = <TItem[]>dataCache.getPageItems(query.pageIndex);

    this._replaceItems(args.reason, 'Fill', arr);

    const items = arr.slice();

    if (items.length > 0) {
      this._onCountChanged();
    }

    const result: IQueryResult<TItem> = {
      newItems: items,
      fetchedItems: null,
      items: items,
      reason: args.reason,
      outOfBandData: null
    };

    this._afterFill(result, true);
    return result;
  }
  protected _commitChanges(rows: IRowInfo[]): void {
    // Check the entire response before accepting any insert in this set.
    const assigned = new Set<string>();
    const pending = rows.map(row => {
      const item = this.getItemByKey(row.clientKey);
      if (!item) {
        throw new Error(format(ERRS.ERR_KEY_IS_NOTFOUND!, row.clientKey));
      }
      if (item._aspect.isNew) {
        this.checkRemap(row.clientKey, row.serverKey, item);
        if (assigned.has(row.serverKey!)) {
          throw new Error(ERRS.ERR_ITEM_IS_ATTACHED);
        }
        assigned.add(row.serverKey!);
      }
      return { item, row };
    });

    for (const { item, row } of pending) {
      const added = item._aspect.isNew;
      item._aspect._acceptChanges(row);
      if (added) {
        const key = row.serverKey!;
        item._aspect._updateKeys(key);
        this._remapItem(row.clientKey, key, item);
        this._onCollectionChanged({
          changeType: "Remap",
          reason: "None",
          oper: "Commit",
          items: [item],
          old_key: row.clientKey,
          new_key: key
        });
      }
    }
  }
  protected _setItemInvalid(row: IRowInfo): TItem {
    const item = this.getItemByKey(row.clientKey), errors = Indexer<string[]>();
    
    row.invalid!.forEach((err) => {
      if (!err.fieldName) {
        err.fieldName = "*";
      }
      if (isArray(errors[err.fieldName])) {
        errors[err.fieldName].push(err.message);
      } else {
        errors[err.fieldName] = [err.message];
      }
    });
    const res: IValidationInfo[] = [];
    forEach(errors, (fieldName, err) => {
      res.push({ fieldName: fieldName, errors: err });
    });
    this.errors.addErrors(item, res);
    return item;
  }
  protected _getChanges(): IRowInfo[] {
    // Object enumeration keeps numeric keys in the existing submission order.
    return Object.values(this._changeCache).map(item => item._aspect._getRowInfo());
  }
  protected _getTrackAssocInfo(): ITrackAssoc[] {
    const result: ITrackAssoc[] = [];
    const associations = Object.values(this._trackAssoc);
    for (const item of Object.values(this._changeCache)) {
      for (const association of associations) {
        const parentKey = item._aspect._getFieldVal(association.childToParentName);
        if (parentKey && item._key) {
          result.push({ assocName: association.name, parentKey, childKey: item._key });
        }
      }
    }
    return result;
  }
  protected _addToChanged(item: TItem): void {
    if (item._aspect.isDetached || this._changeCache[item._key]) {
      return;
    }
    this._changeCache[item._key] = item;
    this._changeCount += 1;
    if (this._changeCount === 1) {
      this.objEvents.raiseProp("isHasChanges");
    }
  }
  protected _removeFromChanged(key: string): void {
    if (!key || !this._changeCache[key]) {
      return;
    }
    delete this._changeCache[key];
    this._changeCount -= 1;
    if (!this._changeCount) {
      this.objEvents.raiseProp("isHasChanges");
    }
  }
  protected _setQuery(query: DataQuery<TItem>): void {
    this._query = query;
  }
  // occurs when item Status Changed (not used in simple collections)
  protected override _onItemStatusChanged(item: TItem, oldStatus: ITEM_STATUS): void {
    this._pendingDeletes.delete(item);
    super._onItemStatusChanged(item, oldStatus);
    if (item._aspect.isDeleted && this.isSubmitOnDelete) {
      const token = Symbol();
      this._pendingDeletes.set(item, token);
      void this._rollbackFailedDelete(item, oldStatus, token);
    }
  }

  private async _rollbackFailedDelete(item: TItem, previous: ITEM_STATUS, token: symbol): Promise<void> {
    try {
      await this.dbContext.submitChanges();
    } catch (error) {
      if (!utils.err.checkIsAbort(error)) {
        utils.queue.enque(() => {
          if (!this.getIsStateDirty() && this._pendingDeletes.get(item) === token) {
            item._aspect._undoDelete(previous);
          }
        });
      }
    }
  }
  protected override _onRemoved(item: TItem): void {
    this._removeFromChanged(item._key);
    super._onRemoved(item);
  }
  // reports ALL the values returned from the server 
  // it is not not triggered when loaded from the Data Cache
  protected _onLoaded(items: TItem[]) {
    // canRaise is checked because creating vals is an expensive operation
    if (this.objEvents.canRaise(DBSET_EVENTS.loaded)) {
      const vals = items.map((item) => item._aspect.vals);
      this.objEvents.raise(DBSET_EVENTS.loaded, { vals: vals });
    }
  }
  protected _destroyQuery(): void {
    const query = this._query;
    this._query = null;
    if (!!query) {
      query.dispose();
    }
  }
  protected _getNames(): IColumn[] {
    const fieldInfos = this.getFieldInfos(), names: IColumn[] = [];
    const callback = (fld: IFieldInfo, _fullName: string, arr: IColumn[]) => {
      if (fld.fieldType === 'Object') {
        const res: IColumn[] = [];
        arr?.push({
          name: fld.fieldName, nested: res
        });
        return res;
      } else {
        const isOK = fld.fieldType === 'None' || fld.fieldType === 'RowTimeStamp' || fld.fieldType === 'ServerCalculated';
        if (isOK) {
          arr?.push({
            name: fld.fieldName, nested: null
          });
        }
        return arr;
      }
    };
    walkFields(fieldInfos, callback as WalkFieldCB<IColumn[]>, names);
    return names;
  }
  /** Returns field metadata indexed by name. */
  override getFieldMap(): IIndexer<IFieldInfo> {
    return this._fieldMap;
  }
  /** Lists metadata for the available fields. */
  override getFieldInfos(): IFieldInfo[] {
    return this._fieldInfos;
  }
  /** Builds an entity from named property values. */
  createEntityFromObj(obj: object, key?: string): TItem {
    const isNew = !obj, vals: any = objToVals(this.getFieldInfos(), obj),
      _key = isNew ? this._getNewKey() : (!key ? this._getKeyValue(vals) : key);
    const aspect = new EntityAspect(this as unknown as DbSet<IEntityItem>, vals, _key, isNew);
    return aspect.item as TItem;
  }
  /** Builds an entity by matching row values to column metadata. */
  createEntityFromData(row: IRowData | null, columns: IColumn[] | null): TItem {
    const vals: any = initVals(this.getFieldInfos(), {}), isNew = !row;
    if (!!row) {
      this._applyFieldVals(vals, "", row.v, columns!);
    }
    const aspect = new EntityAspect(this as unknown as DbSet<IEntityItem>, vals, isNew ? this._getNewKey() : row.k, isNew);
    return aspect.item as TItem;
  }
  /** Exposes coordination methods used by other parts of the framework. */
  override _getInternal(): IInternalDbSetMethods<TItem> {
    return <IInternalDbSetMethods<TItem>>super._getInternal();
  }
  /** Applies returned values to matching loaded records by key. */
  refreshData(data: {
    /** Column descriptors in the same order as each row's values. */
    columns: IColumn[];
    /** Record keys and values to apply to the set. */
    rows: IRowData[];
  }): void {
    for (const row of data.rows) {
      // row.key already a string value generated on server (no need to convert to string)
      const key = row.k;
      if (!key) {
        throw new Error(ERRS.ERR_KEY_IS_EMPTY);
      }

      let item = this.getItemByKey(key);
      if (!!item) {
        this._refreshValues("", item, row.v, data.columns, 'RefreshCurrent');
      }
    }
  }
  // fill items from row data (in wire format)
  /** Populates the set from service columns and rows. */
  fillData(data: {
    /** Column descriptors in the same order as each row's values. */
    columns: IColumn[];
    /** Record keys and values to apply to the set. */
    rows: IRowData[];
  }, isAppend?: boolean): IQueryResult<TItem> {
    return this._fillLocal(!!isAppend, () => this._readRows(data.rows, data.columns));
  }
  // manually fill items for an array of objects
  /** Populates the set with existing entity instances. */
  fillItems(data: object[], isAppend?: boolean): IQueryResult<TItem> {
    return this._fillLocal(!!isAppend, () => data.map(obj => this.createEntityFromObj(obj)));
  }
  /** Registers a listener for completed loads. */
  addOnLoaded(fn: TEventHandler<IDbSetLoadedArgs>, nmspace?: string, context?: IBaseObject, priority?: TPriority): void {
    this.objEvents.on(DBSET_EVENTS.loaded, fn, nmspace, context, priority);
  }
  /** Removes matching listeners for completed loads. */
  offOnLoaded(nmspace?: string): void {
    this.objEvents.off(DBSET_EVENTS.loaded, nmspace);
  }
  /** Defers work until idle. Calls onCancel instead if the waiting task is replaced or discarded. */
  waitForNotBusy(callback: () => void, groupName?: string, onCancel?: () => void): void {
    this._waitForProp("isBusy", callback, groupName, onCancel);
  }
  /** Looks up metadata for a named field. */
  override getFieldInfo(fieldName: string): IFieldInfo {
    const parts = fieldName.split(".");
    let fld = this._fieldMap[parts[0]];
    if (!fld) {
      throw new Error(format(ERRS.ERR_DBSET_INVALID_FIELDNAME!, this.dbSetName, fieldName));
    }
    if (parts.length === 1) {
      return fld;
    }
    if (fld.fieldType === 'Object') {
      for (let i = 1; i < parts.length; i += 1) {
        fld = getObjectField(parts[i], fld.nested!);
      }
      return fld;
    } else if (fld.fieldType === 'Navigation') {
      // for example Customer.Name
      const assoc = this._childAssocMap[fld.fieldName];
      if (!!assoc) {
        const parentDB = this.dbContext.getDbSet(assoc.parentDbSetName);
        return parentDB.getFieldInfo(parts.slice(1).join("."));
      }
    }

    throw new Error(format(ERRS.ERR_DBSET_INVALID_FIELDNAME!, this.dbSetName, fieldName));
  }
  /** Updates the active query and reloads its first page, or sorts locally if there is no query. */
  override sort(fieldNames: string[], sortOrder: SORT_ORDER): Promise<unknown> {
    const self = this, query = self.query;
    if (!isNt(query)) {
      query.clearSort();
      for (let i = 0; i < fieldNames.length; i += 1) {
        switch (i) {
          case 0:
            query.orderBy(fieldNames[i], sortOrder);
            break;
          default:
            query.thenBy(fieldNames[i], sortOrder);
            break;
        }
      }

      query.isClearPrevData = true;
      query.pageIndex = 0;
      return self.dbContext._getInternal().load(query as unknown as DataQuery<IEntityItem>, 'Sorting');
    } else {
      return super.sort(fieldNames, sortOrder);
    }
  }
  /** Accepts all edits in this set locally without contacting the server. */
  acceptChanges(): void {
    this._finishChanges("acceptChanges");
  }

  private _finishChanges(operation: "acceptChanges" | "rejectChanges"): void {
    // A listener can remove a later record while processing the current one.
    for (const key of Object.keys(this._changeCache)) {
      this._changeCache[key]?._aspect[operation]();
    }
    if (this.isHasChanges) {
      throw new Error(`Invalid Operation: the changes are left after the ${operation} operation`);
    }
  }
  // override
  /** Reverts unsaved changes in this set. */
  override rejectChanges(): void {
    this._finishChanges("rejectChanges");
  }
  /** Marks an item for deletion on the next save. */
  deleteOnSubmit(item: TItem): void {
    item._aspect.deleteOnSubmit();
  }
  /** Clears the loaded collection. */
  override clear(): void {
    this._destroyQuery();
    super.clear();
  }
  /**
   * Creates a query for a registered service method.
   * @throws If the method name is unknown.
   */
  createQuery<TInput = unknown,TOutput = unknown>(name: string): DataQuery<TItem,TInput,TOutput> {
    const queryInfo = this.dbContext._getInternal().getQueryInfo(name);
    if (!queryInfo) {
      throw new Error(format(ERRS.ERR_QUERY_NAME_NOTFOUND!, name));
    }
    return new DataQuery<TItem,TInput,TOutput>(this, queryInfo);
  }

  /** Copy only mutable field state. Association descriptors and transport belong to the context. */
  _resultSet(): DbSet<TItem> {
    const set = new DbSet<TItem>(this.opts);
    for (const [name, definition] of Object.entries(this._calcfldMap)) {
      if (definition.getFunc) set.defineCalculatedField(name, definition.getFunc);
    }
    return set;
  }

  createWithDefaults(defaults: Record<string, unknown> = {}): TItem {
    for (const name of Object.keys(defaults)) {
      if (!this.getFieldInfos().some(f => f.fieldName === name && f.allowClientDefault))
        throw new Error('Unsupported client default: ' + name);
    }
    const item = this.addNew();
    item._aspect.beginEdit();
    for (const [name, value] of Object.entries(defaults)) item._aspect._setFieldVal(name, value);
    return item;
  }
  beginRow(item: TItem) { return item._aspect.beginEdit(); }
  validateRow(item: TItem) { return item._aspect.validateFields(); }
  fieldErrors(item: TItem, name: string) { return this.errors.getErrors(item)?.[name] ?? []; }
  commitRow(item: TItem) { return item._aspect.endEdit(); }
  cancelRow(item: TItem) { return item._aspect.cancelEdit(); }
  deleteRow(item: TItem) { return item._aspect.deleteItem(); }
  /** Registers the function used to compute a field value. */
  defineCalculatedField(fullName: string, getFunc: (item: TItem) => any): void {
    const calcDef: ICalcFieldImpl<TItem> = getValue(this._calcfldMap, fullName);
    if (!calcDef) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID!, "calculated fieldName", fullName));
    }
    calcDef.getFunc = getFunc;
  }
  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return this.dbSetName;
  }
  /** Context coordinating this set with the other sets. */
  get dbContext(): DbContext {
    return this._dbContext!;
  }
  /** Service name of the target set. */
  get dbSetName(): string {
    return this._dbSetName;
  }
  /** Active query used when the page changes. */
  get query(): DataQuery<TItem> {
    return this._query!;
  }
  /** Whether any local edits await acceptance or rollback. */
  get isHasChanges(): boolean {
    return this._changeCount > 0;
  }
  /** Number of cached pages, or zero when the active query has no valid cache. */
  get cacheSize(): number {
    const query = this._query;
    if (!!query && query.isCacheValid) {
      const dataCache = query._getInternal().getCache();
      return dataCache.cacheSize;
    }
    return 0;
  }
  /** Automatically saves deletions. A failed save queues rollback across the context unless cancelled. */
  get isSubmitOnDelete(): boolean {
    return this._isSubmitOnDelete;
  }
  set isSubmitOnDelete(v: boolean) {
    if (this._isSubmitOnDelete !== v) {
      this._isSubmitOnDelete = !!v;
      this.objEvents.raiseProp("isSubmitOnDelete");
    }
  }
  /** Whether this set is loading or its context is saving. */
  get isBusy(): boolean {
    return this.isLoading || this.dbContext.isSubmiting;
  }
}
