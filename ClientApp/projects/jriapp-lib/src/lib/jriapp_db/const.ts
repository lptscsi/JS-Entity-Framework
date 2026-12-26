/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
/** Bit flags describing how a field value participates in a change. */
export const enum FLAGS {
  /** No change flags are set. */
  None = 0,
  /** The field value changed during editing. */
  Changed = 1,
  /** The field was explicitly assigned. */
  Setted = 2,
  /** The response supplies an updated field value. */
  Refreshed = 4 }

/** Policies for applying server values to local edits. */
export const enum REFRESH_MODE_ENUM {
  /** Leaves the choice of refresh policy to the caller's operation. */
  None = 0,
  /** Replaces current values with the refreshed data. */
  RefreshCurrent = 1,
  /** Incorporates server values while preserving local changes. */
  MergeIntoCurrent = 2,
  /** Applies values returned by a successful save. */
  CommitChanges = 3 }

/** Names of supported refresh policies. */
export type REFRESH_MODE = keyof typeof REFRESH_MODE_ENUM;

/** Available responses to deletion of a referenced parent. */
export const enum DELETE_ACTION_ENUM {
  /** Leaves child records unchanged. */
  NoAction = 0,
  /** Marks related children for deletion. */
  Cascade = 1,
  /** Clears foreign keys on related children. */
  SetNulls = 2 }

/** Name of the relationship's deletion policy. */
export type DELETE_ACTION = keyof typeof DELETE_ACTION_ENUM;

/** Categories used to track requests and report failures. */
export const enum DATA_OPER_ENUM {
  /** Matches every operation when cancelling requests. */
  None,
  /** Sends pending changes to the service. */
  Submit,
  /** Fetches rows for a data set. */
  Query,
  /** Calls a service method. */
  Invoke,
  /** Fetches current values for a record. */
  Refresh,
  /** Loads service metadata during initialization. */
  Init }

/** Request category used for cancellation and error reporting. */
export type DATA_OPER = keyof typeof DATA_OPER_ENUM;
