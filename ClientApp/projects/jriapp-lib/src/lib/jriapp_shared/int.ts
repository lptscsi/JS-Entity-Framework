/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { DEBUG_LEVEL } from "./consts";

declare type JRIAppConfig = {
  debugLevel?: number;
}

declare const jriapp_config: JRIAppConfig;

// config global variable can be used using this interface
/** Application settings read by JRIApp at startup. */
export interface IConfig {
  /** Selects how much diagnostic checking to enable. */
  debugLevel?: DEBUG_LEVEL;
}

// get global config variable
/** Settings from the global JRIApp configuration, or an empty object when absent. */
export const Config: IConfig = typeof jriapp_config !== "undefined" ? jriapp_config : {};
/** Current diagnostic level used by the framework. */
export let DebugLevel = (!Config.debugLevel) ? DEBUG_LEVEL.NONE : Config.debugLevel;

/** Callback that receives the event arguments supplied by the publisher. */
export type TEventHandler<TArgs = any> = (args: TArgs) => void;
/** Details of a failure and whether another handler should process it. */
export type TErrorArgs = {
  /** Failure passed to the handler. */
  error: any;
  /** Object associated with the failure. */
  source: any;
  /** Set to true after handling the failure to prevent duplicate reporting. */
  isHandled: boolean; };
/** Callback for processing an error notification. */
export type TErrorHandler = (args: TErrorArgs) => void;
/** Callback invoked when an observed property changes. */
export type TPropChangedHandler = (args: {
  /** Name of the property that changed. */
  property: string; }) => void;
/** Callable supplied to utilities that invoke work on behalf of the caller. */
export type TFunc<T = any> = {
  /** Invokes the supplied work with the caller's arguments. */
  (...args: any[]): T; };
/** Constructor accepted by the framework's generic factories. */
export type TAnyConstructor<T> = new (...args: any[]) => T;

/** Resource with an explicit end of life. */
export interface IDisposable {
  /** Releases resources held by this instance. */
  dispose(): void;
  /** Whether disposal has completed. */
  getIsDisposed(): boolean;
}

/** Values of one type accessible by string key. */
export interface IIndexer<T> {
  /** Value associated with a key. */
  [name: string]: T;
}

/** Translates values between the two ends of a binding. */
export interface IConverter {
  /** Converts a control value to the representation stored by the model. */
  convertToSource(val: any, param: any, dataContext: any): any;
  /** Converts a model value for display by the control. */
  convertToTarget(val: any, param: any, dataContext: any): any;
}

/** Accepts failures from the framework's error dispatcher. */
export interface IErrorHandler {
  /** Returns true when the failure has been handled. */
  handleError(error: any, source: any): boolean;
}

/** Object that resolves named properties dynamically. */
export interface IPropertyBag {
  /** Reads the value associated with a property name. */
  getProp(name: string): any;
  /** Writes a value through the object's property access mechanism. */
  setProp(name: string, val: any): void;
  /** Identifies objects supporting dynamic property access. */
  isPropertyBag: boolean;
}

/** Relative order in which event handlers are considered. */
export const enum TPriority {
  /** Standard handler priority. */
  Normal = 0,
    /** Priority ahead of normal handlers. */
    AboveNormal = 1,
    /** Highest available handler priority. */
    High = 2
}

/** Selects property names from a type for use in typed lookups. */
export type PropertyNames<T> = keyof T | "*" | "[*]";

/** Object that can begin, commit or cancel an edit session. */
export interface IEditable {
  /** Starts a session in which changes can be rolled back. */
  beginEdit(): boolean;
  /** Attempts to finish the current edit. */
  endEdit(): boolean;
  /** Discards changes from the current edit session. */
  cancelEdit(): boolean;
  /** Whether an edit session is open. */
  readonly isEditing: boolean;
}

/** Object that can save or discard pending changes. */
export interface ISubmittable {
  /** Requests a save and returns a promise for its outcome. */
  submitChanges(): Promise<void>;
  /** Reverts pending changes to their previous values. */
  rejectChanges(): void;
  /** Whether the object supports submitting its changes. */
  readonly isCanSubmit: boolean;
}

/** Validation messages associated with a field. */
export interface IValidationInfo {
  /** Field to which the messages apply. */
  readonly fieldName: string | null;
  /** Messages describing the failed validation rules. */
  errors: string[];
}

/** Object that exposes the results of validation. */
export interface IValidatable {
  /** Failures currently reported by the object. */
  validationErrors: IValidationInfo[];
}

/** Identifies an invalid record and its validation results. */
export interface IValidationError {
  /** Record that failed validation. */
  readonly item: any;
  /** Field-level validation results for the record. */
  readonly validations: IValidationInfo[];
}

/** Access to current validation messages and notifications when they change. */
export interface IErrorNotification {
  /** Whether validation errors are present. */
  getIsHasErrors(): boolean;
  /** Registers a listener for validation changes. */
  addOnErrorsChanged(fn: TEventHandler, nmspace?: string, context?: any): void;
  /** Removes matching validation listeners. */
  offOnErrorsChanged(nmspace?: string): void;
  /** Lists messages associated with one field. */
  getFieldErrors(fieldName: string): IValidationInfo[];
  /** Collects validation messages across fields. */
  getAllErrors(): IValidationInfo[];
  /** Returns the notification interface for this object. */
  getIErrorNotification(): IErrorNotification;
}

/** Associates values with object identities. */
export interface IWeakMap {
  /** Stores a value for the supplied object. */
  set(key: any, value: any): IWeakMap;
  /** Looks up the value associated with this object. */
  get(key: any): any;
  /** Removes the association for this object. */
  delete(key: any): boolean;
  /** Tests whether the object has an associated value. */
  has(key: any): boolean;
}

/** Factory signature for object-keyed storage. */
export interface WeakMapConstructor {
  /** Creates a map keyed by object identity. */
  new(): IWeakMap;
}
