/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  COLL_CHANGE_REASON,
  DATA_TYPE,
  DATE_CONVERSION, FILTER_TYPE,
  SORT_ORDER,
  ITEM_STATUS
} from "../jriapp_shared/collection/const";
import {
  ICollectionItem,
  IFieldInfo
} from "../jriapp_shared/collection/int";
import { DELETE_ACTION } from "./const";
import { DbContext } from "./dbcontext";
import { EntityAspect } from "./entity_aspect";

/** Describes the field at a given position in a service row. */
export interface IColumn {
  /** Field represented by this column. */
  name: string; // field's name
  /** Child columns for an object field, or null for a scalar. */
  nested: IColumn[] | null; // for object field contains its properties, for others is null
}

/** Collection record whose aspect tracks changes for the service. */
export interface IEntityItem extends ICollectionItem {
  /** Access to the entity's editing state and persistence operations. */
  readonly _aspect: EntityAspect;
}

/** Associates a lookup key with a stored value. */
export interface IKV {
  /** Identifier used to retrieve the value. */
  key: string;
  /** Value stored under the key. */
  val: any;
}

/** Ordered record identifiers for one page. */
export interface ICachedPage {
  /** Record keys in display order. */
  keys: string[];
  /** Zero-based page number. */
  pageIndex: number;
}

/** Rules for serializing one service parameter. */
export interface IQueryParamInfo {
  /** Service type used to convert the argument. */
  readonly dataType: DATA_TYPE;
  /** Time zone conversion to apply to date arguments. */
  readonly dateConversion: DATE_CONVERSION;
  /** Whether the argument accepts multiple values. */
  readonly isArray: boolean;
  /** Whether the caller may pass null. */
  readonly isNullable: boolean;
  /** Parameter name expected by the service. */
  readonly name: string;
  /** Position in the service method's parameter list. */
  readonly ordinal: number;
}

/** Describes a query or callable service method. */
export interface IQueryInfo {
  /** True for a method that loads records into a set. */
  isQuery: boolean;
  /** Name used to dispatch the service call. */
  methodName: string;
  /** Whether the method supplies a result. */
  methodResult: boolean;
  /** Arguments for the method in declaration order. */
  parameters: IQueryParamInfo[];
}

/** Describes a field submitted to or returned by the service. */
export interface IValueChange {
  /** Current serialized field value. */
  val: any;
  /** Original value supplied for change detection. */
  orig: any;
  /** Name of the affected field. */
  fieldName: string;
  /** Bit mask indicating which values were supplied or refreshed. */
  flags: number;
  /** Changes to fields inside an object value. */
  nested: IValueChange[] | null;
}

/** Service validation message associated with a field or record. */
export interface IValidationErrorInfo {
  /** Name of the affected field. */
  fieldName: string;
  /** Description of the failure. */
  message: string;
}

/** Changes and validation results for one record. */
export interface IRowInfo {
  /** Field changes for the record. */
  values: IValueChange[];
  /** Operation to perform on this record. */
  changeType: ITEM_STATUS;
  /** Persistent identifier used by the service. */
  serverKey: string | null;
  /** Local key for matching the response to the submitted item. */
  clientKey: string;
  /** Details of any failure reported by the service. */
  error: string | null;
  /** Validation failures returned for this row. */
  invalid?: IValidationErrorInfo[];
}

/** Serialized arguments for a query or method call. */
export interface IParamInfo {
  /** Arguments for the method in declaration order. */
  parameters: {
    /** Parameter name expected by the service. */
    name: string;
    /** Argument encoded for transport. */
    value: any; }[];
}

/** Failure returned by a service operation. */
export interface IErrorInfo {
  code?: string;
  set?: string;
  rowKey?: string;
  fieldPath?: string;
  revision?: number;
  /** Service exception type used to select the client error. */
  name: string;
  /** Description of the failure. */
  message: string;
}

/** Additional records returned for a related set. */
export interface ISubset {
  /** Descriptors in the same order as the row values. */
  columns: IColumn[];
  /** Records grouped by their destination set. */
  rows: IRowData[];
  /** Name of the set these records belong to. */
  dbSetName: string;
}

/** Method name and arguments for a service call. */
export interface IInvokeRequest {
  /** Name used to dispatch the service call. */
  methodName: string;
  /** Encoded input arguments. */
  paramInfo: IParamInfo;
}

/** Outcome of a service method call. */
export interface IInvokeResponse {
  /** Value returned by the method on success. */
  result: any;
  /** Details of any failure reported by the service. */
  error: IErrorInfo;
}

/** Identifies the record whose current values are requested. */
export interface IRefreshRequest {
  /** Name of the set these records belong to. */
  dbSetName: string;
  /** Keys and field values identifying the local record. */
  rowInfo: IRowInfo;
}

/** Latest server state for the requested record. */
export interface IRefreshResponse {
  /** Name of the set these records belong to. */
  dbSetName: string;
  /** Returned record, absent if it no longer exists on the server. */
  rowInfo: IRowInfo;
  /** Details of any failure reported by the service. */
  error: {
    /** Service exception type for the failed refresh. */
    name: string;
    /** Description of the failure. */
    message: string; };
}

/** Metadata and factories used to construct a set. */
export interface IDbSetConstuctorOptions {
  /** Context that owns the participating sets. */
  dbContext: DbContext;
  /** Field and paging definitions for the set. */
  dbSetInfo: IDbSetInfo;
  /** Relationships with child records. */
  childAssoc: IAssociationInfo[];
  /** Relationships with parent records. */
  parentAssoc: IAssociationInfo[];
  /** Creates a typed record around a supplied entity aspect. */
  itemFactory?: {
    /** Wraps the aspect in the application's entity type. */
    (aspect: EntityAspect): any;
  } | null;
}

/** Values supplied to listeners after the set loads. */
export interface IDbSetLoadedArgs<TObj = object> {
  /** Loaded values in record order. */
  vals: TObj[];
}

/** Key mappings and navigation names for a relationship. */
export interface IAssocConstructorOptions {
  /** Context that owns the participating sets. */
  dbContext: DbContext;
  /** Name of the referenced set. */
  parentName: string;
  /** Name of the set containing the foreign key. */
  childName: string;
  /** Policy applied to children when a parent is deleted. */
  onDeleteAction: DELETE_ACTION;
  /** Parent fields in relationship key order. */
  parentKeyFields: string[];
  /** Foreign key fields in the same order as the parent fields. */
  childKeyFields: string[];
  /** Navigation property exposing related children. */
  parentToChildrenName: string;
  /** Navigation property referring to the parent. */
  childToParentName: string;
  /** Relationship name within the context. */
  name: string;
}

/** Service metadata linking two record types. */
export interface IAssociationInfo {
  childQuery?: string;
  targetSet?: string;
  direction?: 'incoming' | 'outgoing';
  /** Set holding the foreign key. */
  childDbSetName: string;
  /** Navigation property referring to the parent. */
  childToParentName: string;
  /** Identifier used to look up this relationship. */
  name: string;
  /** Policy applied to children when a parent is deleted. */
  onDeleteAction: DELETE_ACTION;
  /** Set holding the referenced key. */
  parentDbSetName: string;
  /** Navigation property exposing related children. */
  parentToChildrenName: string;
  /** Ordered pairs of matching fields. */
  fieldRels: {
    /** Foreign key field on the child. */
    childField: string;
    /** Corresponding key field on the parent. */
    parentField: string; }[];
}

/** Service definition of a record set. */
export interface IDbSetInfo {
  /** Name of the set these records belong to. */
  dbSetName: string;
  /** Whether records are loaded in pages by default. */
  enablePaging: boolean;
  /** Maximum number of records in a page. */
  pageSize: number;
  /** Metadata describing each field in the record. */
  fieldInfos: IFieldInfo[];
}

/** Service schema used to initialize a database context. */
export interface IMetadata {
  metadataVersion?: string;
  capabilities?: string[];
  /** Relationships between the available sets. */
  associations: IAssociationInfo[];
  /** Definitions of the available sets. */
  dbSets: IDbSetInfo[];
  /** Query and invocation signatures exposed by the service. */
  methods: IQueryInfo[];
  /** Server time zone value supplied with the schema. */
  serverTimezone: number;
}

/** Links related rows during a save so generated keys can be reconciled. */
export interface ITrackAssoc {
  /** Name of the relationship between the rows. */
  assocName: string;
  /** Key identifying the submitted parent. */
  parentKey: string;
  /** Key identifying the submitted child. */
  childKey: string;
}

/** Pending edits grouped by set for a single save. */
export interface IChangeRequest {
  metadataVersion?: string;
  /** Groups of changed rows indexed by set name. */
  dbSets: {
    /** Name of the set these records belong to. */
    dbSetName: string;
    /** Records grouped by their destination set. */
    rows: IRowInfo[]; }[];
  /** Relationships between records included in the submission. */
  trackAssocs: ITrackAssoc[];
}

/** Result of saving one or more sets. */
export interface IChangeResponse {
  /** Groups of changed rows indexed by set name. */
  dbSets: {
    /** Name of the set these records belong to. */
    dbSetName: string;
    /** Records grouped by their destination set. */
    rows: IRowInfo[]; }[];
  /** Details of any failure reported by the service. */
  error: IErrorInfo;
  /** Related sets returned alongside the primary results. */
  subsets: ISubset[] | null | undefined;
}

/** Conditions applied when selecting records. */
export interface IFilterInfo {
  /** Comparisons to apply to the requested fields. */
  filterItems: {
    /** Name of the affected field. */
    fieldName: string;
    /** Comparison operator for this condition. */
    kind: FILTER_TYPE;
    /** Operands encoded for the field type. */
    values: any[]; }[];
}

/** Ordering requested for query results. */
export interface ISortInfo {
  /** Fields in order of precedence. */
  sortItems: {
    /** Name of the affected field. */
    fieldName: string;
    /** Direction for this field. */
    sortOrder: SORT_ORDER; }[];
}

/** Selection, ordering and paging settings sent to the service. */
export type QueryPage = {cursor: string; direction: 'forward'|'backward'; offset?: never} |
  {offset?: number; cursor?: never; direction?: never};
export interface PageBoundaries { next?: string; previous?: string }
export interface IQueryRequest<TInput = unknown> {
  metadataVersion?: string;
  page?: QueryPage;
  extensions?: TInput;
  /** Name of the set these records belong to. */
  dbSetName: string;
  /** First page to fetch, or -1 when paging is disabled. */
  pageIndex: number;
  /** Maximum number of records in a page. */
  pageSize: number;
  /** Number of pages in this batch. */
  pageCount: number;
  /** Requests a count of all matching rows. */
  isIncludeTotalCount: boolean;
  /** Conditions restricting the returned rows. */
  filterInfo: IFilterInfo;
  /** Ordered list of sorting criteria. */
  sortInfo: ISortInfo;
  /** Encoded input arguments. */
  paramInfo: IParamInfo;
  /** Registered method that produces the result. */
  queryName: string;
}

/** Compact representation of a row in a query response. */
export interface IRowData {
  /** Record key used for lookup and reconciliation. */
  k: string;
    /** Values in the order specified by the response columns. */
    v: any[]; // key and values
}

/** Records and change information available after a query completes. */
export interface IQueryResult<TItem extends IEntityItem, TOutput = unknown> {
  page?: PageBoundaries;
  extensions?: TOutput;
  /** Records fetched for this load, or null when no fetch was needed. */
  fetchedItems: TItem[] | null;
  /** Items made available by the load. */
  items: TItem[];
  /** Records newly introduced into the collection. */
  newItems: TItem[];
  /** Operation that triggered the load. */
  reason: COLL_CHANGE_REASON;
  /** Additional service data outside the record set. */
  outOfBandData: any;
}

/** Service response for a batch of query results. */
export interface IQueryResponse {
  page?: PageBoundaries;
  extensions?: unknown;
  /** Descriptors in the same order as the row values. */
  columns: IColumn[];
  /** Records grouped by their destination set. */
  rows: IRowData[];
  /** Name of the set these records belong to. */
  dbSetName: string;
  /** Zero-based page number. */
  pageIndex: number;
  /** Number of pages in this batch. */
  pageCount: number;
  /** Number of matching rows across all pages. */
  totalCount: number;
  /** Additional payload passed through to the query result. */
  extraInfo: any;
  /** Details of any failure reported by the service. */
  error: IErrorInfo;
  /** Related sets returned alongside the primary results. */
  subsets: ISubset[] | null | undefined;
}


/** Evaluator for a derived entity property. */
export interface ICalcFieldImpl<TItem extends IEntityItem> {
  /** Reads the field value for an entity. */
  getFunc: (item: TItem) => any;
}

/** Accessors that resolve a relationship on an entity. */
export interface INavFieldImpl<TItem extends IEntityItem> {
  /** Reads the field value for an entity. */
  getFunc: (item: TItem) => any;
  /** Updates the related entity through the navigation property. */
  setFunc: (v: any, item: TItem) => void;
}
