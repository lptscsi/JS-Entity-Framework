/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { DEBUG_LEVEL } from "./consts";
import { IVoidPromise } from "./utils/ipromise";

declare type JRIAppConfig = {
  debugLevel?: number;
}

declare const jriapp_config: JRIAppConfig;

// config global variable can be used using this interface
export interface IConfig {
  debugLevel?: DEBUG_LEVEL;
}

// get global config variable
export const Config: IConfig = jriapp_config || {};
export let DebugLevel = (!Config.debugLevel) ? DEBUG_LEVEL.NONE : Config.debugLevel;

export type TEventHandler<TArgs = any> = (args: TArgs) => void;
export type TErrorArgs = { error: any; source: any; isHandled: boolean; };
export type TErrorHandler = (args: TErrorArgs) => void;
export type TPropChangedHandler = (args: { property: string; }) => void;
export type TFunc<T = any> = { (...args: any[]): T; };
export type TAnyConstructor<T> = new (...args: any[]) => T;

export interface IDisposable {
  dispose(): void;
  getIsDisposed(): boolean;
}

export interface IIndexer<T> {
  [name: string]: T;
}

export interface IConverter {
  convertToSource(val: any, param: any, dataContext: any): any;
  convertToTarget(val: any, param: any, dataContext: any): any;
}

export interface IErrorHandler {
  handleError(error: any, source: any): boolean;
}

export interface IPropertyBag {
  getProp(name: string): any;
  setProp(name: string, val: any): void;
  isPropertyBag: boolean;
}

export const enum TPriority {
  Normal = 0, AboveNormal = 1, High = 2
}

export type PropertyNames<T> = keyof T | "*" | "[*]";

export interface IEditable {
  beginEdit(): boolean;
  endEdit(): boolean;
  cancelEdit(): boolean;
  readonly isEditing: boolean;
}

export interface ISubmittable {
  submitChanges(): IVoidPromise;
  rejectChanges(): void;
  readonly isCanSubmit: boolean;
}

export interface IValidationInfo {
  readonly fieldName: string | null;
  errors: string[];
}

export interface IValidatable {
  validationErrors: IValidationInfo[];
}

export interface IValidationError {
  readonly item: any;
  readonly validations: IValidationInfo[];
}

export interface IErrorNotification {
  getIsHasErrors(): boolean;
  addOnErrorsChanged(fn: TEventHandler, nmspace?: string, context?: any): void;
  offOnErrorsChanged(nmspace?: string): void;
  getFieldErrors(fieldName: string): IValidationInfo[];
  getAllErrors(): IValidationInfo[];
  getIErrorNotification(): IErrorNotification;
}

export interface IWeakMap {
  set(key: any, value: any): IWeakMap;
  get(key: any): any;
  delete(key: any): boolean;
  has(key: any): boolean;
}

export interface WeakMapConstructor {
  new(): IWeakMap;
}
