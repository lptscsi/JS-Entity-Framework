/** Time zone policies for transferring date fields. */
export const enum DATE_CONVERSION_ENUM {
  /** Preserves the supplied time without a zone conversion. */
  None = 0,
  /** Converts between the server's and client's local times. */
  ServerLocalToClientLocal = 1,
  /** Interprets service times as UTC for local display. */
  UtcToClientLocal = 2 }

/** Name of the time zone policy for a field. */
export type DATE_CONVERSION = keyof typeof DATE_CONVERSION_ENUM;

/** Field types understood by service serialization. */
export const enum DATA_TYPE_ENUM {
    /** No specific data conversion requested. */
    None = 0,
    /** Text value. */
    String = 1,
    /** True or false value. */
    Bool = 2,
    /** Whole number. */
    Integer = 3,
    /** Decimal numeric field. */
    Decimal = 4,
    /** Floating-point numeric field. */
    Float = 5,
    /** Calendar date with a time component. */
    DateTime = 6,
    /** Calendar date without a time component. */
    Date = 7,
    /** Time of day. */
    Time = 8,
    /** Globally unique identifier. */
    Guid = 9,
    /** Binary payload encoded for transfer. */
    Binary = 10
}

/** Name of the field's serialized type. */
export type DATA_TYPE = keyof typeof DATA_TYPE_ENUM;

/** Roles that determine how a field is read or updated. */
export const enum FIELD_TYPE_ENUM {
  /** Ordinary stored field. */
  None = 0,
  /** Value maintained locally. */
  ClientOnly = 1,
  /** Value computed from other fields on the client. */
  Calculated = 2,
  /** Reference to related records. */
  Navigation = 3,
  /** Version marker used to detect conflicting edits. */
  RowTimeStamp = 4,
  /** Group of nested properties. */
  Object = 5,
  /** Value computed by the service. */
  ServerCalculated = 6 }

/** Name of the field's role in the record. */
export type FIELD_TYPE = keyof typeof FIELD_TYPE_ENUM;

/** Directions for comparing successive values. */
export const enum SORT_ORDER_ENUM {
  /** Places smaller values first. */
  ASC = 0,
  /** Places larger values first. */
  DESC = 1 }

/** Direction applied to a sort field. */
export type SORT_ORDER = keyof typeof SORT_ORDER_ENUM;

/** Comparisons available when building query conditions. */
export const enum FILTER_TYPE_ENUM {
  /** Matches an equal value. */
  Equals = 0,
  /** Tests against two range boundaries. */
  Between = 1,
  /** Matches a text prefix. */
  StartsWith = 2,
  /** Matches a text suffix. */
  EndsWith = 3,
  /** Matches text occurring inside the field. */
  Contains = 4,
  /** Matches values greater than the operand. */
  Gt = 5,
  /** Matches values less than the operand. */
  Lt = 6,
  /** Includes the operand and larger values. */
  GtEq = 7,
  /** Includes the operand and smaller values. */
  LtEq = 8,
  /** Excludes the specified value. */
  NotEq = 9 }

/** Operator used by a query condition. */
export type FILTER_TYPE = keyof typeof FILTER_TYPE_ENUM;

/** Structural changes reported to collection listeners. */
export const enum COLL_CHANGE_TYPE_ENUM {
  /** Records left the collection. */
  Remove = 0,
  /** Records entered the collection. */
  Add = 1,
  /** Rebuild the displayed contents from the collection. */
  Reset = 2,
  /** A record's lookup key changed. */
  Remap = 3 }

/** Kind of update a collection listener should apply. */
export type COLL_CHANGE_TYPE = keyof typeof COLL_CHANGE_TYPE_ENUM;

/** Reasons for rebuilding or updating a collection. */
export const enum COLL_CHANGE_REASON_ENUM {
  /** No specific cause was supplied. */
  None = 0,
  /** The selected page changed. */
  PageChange = 1,
  /** The requested record order changed. */
  Sorting = 2,
  /** Data was reloaded. */
  Refresh = 3 }

/** Cause reported with a collection change. */
export type COLL_CHANGE_REASON = keyof typeof COLL_CHANGE_REASON_ENUM;

/** Operations that produce collection notifications. */
export const enum COLL_CHANGE_OPER_ENUM {
  /** No operation was specified. */
  None = 0,
  /** The collection received a batch of records. */
  Fill = 1,
  /** A new item was created locally. */
  AddNew = 2,
  /** An item was removed. */
  Remove = 3,
  /** Pending edits were accepted. */
  Commit = 4,
  /** Records were reordered. */
  Sort = 5 }

/** Operation behind a collection notification. */
export type COLL_CHANGE_OPER = keyof typeof COLL_CHANGE_OPER_ENUM;

/** Pending change states for a record. */
export const enum ITEM_STATUS_ENUM {
  /** The record has no pending change. */
  None = 0,
  /** The record awaits insertion. */
  Added = 1,
  /** The record has unsaved edits. */
  Updated = 2,
  /** The record awaits deletion. */
  Deleted = 3 }

/** Current change state of a record. */
export type ITEM_STATUS = keyof typeof ITEM_STATUS_ENUM;

/** Snapshots used when editing or reverting a record. */
export const enum VALS_VERSION_ENUM {
  /** Values visible on the item now. */
  Current = 0,
  /** Snapshot held for the current edit session. */
  Temporary = 1,
  /** Values before pending changes were made. */
  Original= 2 }

/** Selects which snapshot of the item's fields to read. */
export type VALS_VERSION = keyof typeof VALS_VERSION_ENUM;
