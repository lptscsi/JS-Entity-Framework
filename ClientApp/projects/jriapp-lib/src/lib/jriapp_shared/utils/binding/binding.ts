/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { ERRS } from "../../../lang";
import {
  IErrorNotification, IIndexer, IConverter
} from "../../int";
import { BaseObject, IBaseObject } from "../../object";
import { Utils } from "../utils";
import { BINDING_MODE, IBinding, TBindingInfo, TBindingOptions } from "./int";

const utils = Utils, { isString, _undefined, isHasProp } = utils.check,
  { format } = utils.str, { getNewID } = utils.core,
  sys = utils.sys, debug = utils.debug, log = utils.log;
const { resolvePath, getPathParts, getErrorNotification, getProp, setProp } = sys;

sys.isBinding = (obj: unknown): boolean => obj instanceof Binding;

/** Identifies the endpoint that receives a binding update. */
export const enum BindTo {
  /** Write the target value back to the model. */
  Source = 0,
  /** Display the source value on the target. */
  Target = 1
}

interface IBindingState {
  source: unknown;
  target: IBaseObject | null;
}

const bindModeMap: IIndexer<BINDING_MODE> = {
  OneTime: BINDING_MODE.OneTime,
  OneWay: BINDING_MODE.OneWay,
  TwoWay: BINDING_MODE.TwoWay,
  BackWay: BINDING_MODE.BackWay
};

/**
 * Unresolved binding - property path is invalid or source is empty
 */
function fn_reportUnResolved(bindTo: BindTo, root: unknown, path: string, propName: string): void {
  if (!debug.isDebugging()) {
    return;
  }
  debug.checkStartDebugger();
  let msg = "Unresolved data binding for ";
  if (bindTo === BindTo.Source) {
    msg += " Source: ";
  } else {
    msg += " Target: ";
  }
  msg += "'" + root + "'";
  msg += ", property: '" + propName + "'";
  msg += ", binding path: '" + path + "'";

  log.error(msg);
}

/** Builds the settings needed to connect two properties. */
export function getBindingOptions(bindInfo: TBindingInfo, defTarget: IBaseObject, dataContext: unknown): TBindingOptions {
  const { source, target, converter } = bindInfo;
  const fixed = source != null;
  const resolve = (value: unknown) => {
    if (!isString(value) || !value.length) {
      return value;
    }
    return value === "this" ? defTarget : resolvePath(sys.getApp(), value);
  };
  return {
    targetPath: bindInfo.targetPath,
    sourcePath: bindInfo.sourcePath || bindInfo.to || null,
    target: target ? resolve(target) : defTarget,
    source: fixed ? resolve(source) : dataContext,
    isSourceFixed: fixed,
    mode: bindInfo.mode ? bindModeMap[bindInfo.mode] : BINDING_MODE.OneWay,
    converter: isString(converter) ? sys.getConverter(converter) : converter ?? null,
    converterParam: bindInfo.converterParam ?? null
  };
}

/** Binding synchronizes source and target properties according to the selected direction. */
export class Binding extends BaseObject implements IBinding {
  private _state: IBindingState | null = null;
  private readonly _mode: BINDING_MODE;
  private _converter: IConverter | null;
  private _param: unknown;
  private readonly _srcPath: string[];
  private readonly _tgtPath: string[];
  private readonly _srcFixed: boolean;
  private readonly _uniqueID = getNewID("bnd");
  private readonly _listeners = {
    [BindTo.Source]: new Map<number, () => void>(),
    [BindTo.Target]: new Map<number, () => void>()
  };
  private _notification: IErrorNotification | null = null;
  private _srcEnd: unknown = null;
  private _tgtEnd: unknown = null;
  private _source: unknown = null;
  private _target: IBaseObject | null = null;
  private _updating: BindTo | null = null;

  constructor(options: TBindingOptions) {
    super();
    const mode = isString(options.mode) ? bindModeMap[options.mode] : options.mode;
    if (mode == null || !Object.values(bindModeMap).includes(mode)) {
      throw new Error(format(ERRS.ERR_BIND_MODE_INVALID!, options.mode));
    }
    if (!isString(options.targetPath)) {
      throw new Error(format(ERRS.ERR_BIND_TGTPATH_INVALID!, options.targetPath));
    }
    this._tgtPath = getPathParts(options.targetPath);
    if (!this._tgtPath.length) {
      throw new Error(format(ERRS.ERR_BIND_TGTPATH_INVALID!, options.targetPath));
    }
    if (!options.target) {
      throw new Error(ERRS.ERR_BIND_TARGET_EMPTY!);
    }
    this._mode = mode;
    this._converter = options.converter ?? null;
    this._param = options.converterParam;
    this._srcPath = getPathParts(options.sourcePath);
    this._srcFixed = !!options.isSourceFixed;
    try {
      this._setTarget(options.target);
      this._setSource(options.source);
      this._refresh();
    } catch (error) {
      this._disconnect();
      throw error;
    }
  }

  /** Releases subscriptions without modifying the bound values. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    this._disconnect();
    this._state = null;
    this._converter = null;
    this._param = null;
    super.dispose();
  }

  private _disconnect(): void {
    this._unsubscribe(BindTo.Source);
    this._unsubscribe(BindTo.Target);
    this._source = null;
    this._target = null;
    this._srcEnd = this._tgtEnd = null;
  }

  private _unsubscribe(side: BindTo, from = 0): void {
    const listeners = this._listeners[side];
    for (const [level, remove] of listeners) {
      if (level >= from) {
        remove();
        listeners.delete(level);
      }
    }
    if (side === BindTo.Source) {
      this._notification?.offOnErrorsChanged(this._uniqueID);
      this._notification = null;
    }
  }

  private _syncErrors(): void {
    if (this._tgtEnd != null && typeof this._tgtEnd === "object" && sys.isValidatable(this._tgtEnd)) {
      const field = this._srcPath[this._srcPath.length - 1];
      this._tgtEnd.validationErrors = field ? this._notification?.getFieldErrors(field) ?? [] : [];
    }
  }

  private _refresh(): void {
    if (this._tgtEnd == null || this.isDisabled || this.getIsStateDirty()) {
      return;
    }
    if (this._mode === BINDING_MODE.BackWay) {
      this.updateSource();
    } else {
      this.updateTarget();
    }
    this._syncErrors();
  }

  private _observe(side: BindTo, level: number, obj: IBaseObject, prop: string, last: boolean): void {
    const namespace = `${this._uniqueID}:${side}:${level}`;
    const changed = () => {
      if (this.isDisabled || this.getIsStateDirty()) {
        return;
      }
      if (!last) {
        this._resolve(side, getProp(obj, prop), level + 1);
        this._refresh();
      } else if (side === BindTo.Source) {
        this.updateTarget();
      } else {
        this.updateSource();
      }
    };
    const events = obj.objEvents;
    events.onProp(prop, changed, namespace);
    if (prop !== "[*]" && sys.isPropBag(obj)) {
      events.onProp("[*]", changed, namespace);
    }
    this._listeners[side].set(level, () => events.offNS(namespace));
  }

  /** Rebuilds only the portion of a path below a replaced object. */
  private _resolve(side: BindTo, root: unknown, from = 0): void {
    this._unsubscribe(side, from);
    const source = side === BindTo.Source;
    const path = source ? this._srcPath : this._tgtPath;
    const watchLeaf = this._mode === BINDING_MODE.TwoWay ||
      this._mode === (source ? BINDING_MODE.OneWay : BINDING_MODE.BackWay);
    let obj = root;
    for (let level = from; level < path.length && obj != null; level++) {
      const prop = path[level];
      const last = level === path.length - 1;
      if (sys.isBaseObj(obj)) {
        if (obj.getIsStateDirty()) {
          obj = null;
          break;
        }
        if (this._mode !== BINDING_MODE.OneTime && (!last || watchLeaf)) {
          this._observe(side, level, obj, prop, last);
        }
      }
      if (last) {
        if (debug.isDebugging() && !(sys.isBaseObj(obj) ? obj.isHasProp(prop) : isHasProp(obj, prop))) {
          fn_reportUnResolved(side, root, path.join("."), prop);
          obj = null;
        }
      } else {
        obj = getProp(obj, prop);
        if (obj === undefined) {
          fn_reportUnResolved(side, root, path.join("."), prop);
        }
      }
    }
    if (source) {
      this._srcEnd = obj;
      this._notification = path.length ? getErrorNotification(obj) : null;
      if (this._mode !== BINDING_MODE.OneTime) {
        this._notification?.addOnErrorsChanged(() => this._syncErrors(), this._uniqueID, this);
      }
    } else {
      this._tgtEnd = obj;
    }
  }

  protected _setTarget(value: IBaseObject | null): boolean {
    if (this.getIsStateDirty()) {
      return false;
    }
    if (value != null && !sys.isBaseObj(value)) {
      throw new Error(ERRS.ERR_BIND_TARGET_INVALID!);
    }
    if (this._state) {
      this._state.target = value;
      return false;
    }
    if (this._target === value) {
      return false;
    }
    this._target = value;
    this._resolve(BindTo.Target, value);
    if (value && !this._tgtEnd) {
      throw new Error(format(ERRS.ERR_BIND_TGTPATH_INVALID!, this._tgtPath.join(".")));
    }
    return true;
  }

  protected _setSource(value: unknown): boolean {
    if (this.getIsStateDirty()) {
      return false;
    }
    if (this._state) {
      this._state.source = value;
      return false;
    }
    if (this._source === value) {
      return false;
    }
    this._source = value;
    this._resolve(BindTo.Source, value);
    return true;
  }

  private _write(side: BindTo): void {
    // Setters may synchronously notify both sides of a two-way binding.
    if (this._updating !== null || this.isDisabled || this.getIsStateDirty() || this._tgtEnd == null) {
      return;
    }
    this._updating = side;
    try {
      if (side === BindTo.Target) {
        this.targetValue = this._converter
          ? this._converter.convertToTarget(this.sourceValue, this.param, this.source)
          : this.sourceValue;
      } else if (this._srcEnd != null && this._srcPath.length) {
        this.sourceValue = this._converter
          ? this._converter.convertToSource(this.targetValue, this.param, this.source)
          : this.targetValue;
      }
    } catch (error) {
      this.handleError(error, this);
    } finally {
      this._updating = null;
    }
  }

  /** Copies the source value to the target through the configured converter. */
  updateTarget(): void {
    this._write(BindTo.Target);
  }

  /** Writes the target value back through the reverse conversion. */
  updateSource(): void {
    this._write(BindTo.Source);
  }
  /** Returns a diagnostic description of this binding. */
  override toString(): string {
    return "Binding";
  }
  /** Identifier used to distinguish this binding's subscriptions. */
  get uniqueID(): string {
    return this._uniqueID;
  }
  /** Object receiving the display value. Replacing it updates the binding. */
  get target(): IBaseObject | null {
    return this._target;
  }
  set target(v: IBaseObject | null) {
    if (this._setTarget(v)) {
      this._refresh();
    }
  }
  /** Object supplying the model value. Replacing it updates the binding. */
  get source(): any {
    return this._source;
  }
  set source(v: unknown) {
    if (this._setSource(v)) {
      this._refresh();
    }
  }
  /** Path to the bound property on the target. */
  get targetPath(): string[] {
    return this._tgtPath.slice();
  }
  /** Path to the bound property on the source. */
  get sourcePath(): string[] {
    return this._srcPath.slice();
  }
  /** Reads or writes the source property. Writes require a resolved path and ignore undefined. */
  get sourceValue(): any {
    let res: unknown = null;
    if (this._srcPath.length === 0) {
      res = this._srcEnd;
    } else if (!!this._srcEnd) {
      const prop = this._srcPath[this._srcPath.length - 1];
      res = getProp(this._srcEnd, prop);
    }
    return res;
  }
  set sourceValue(v: any) {
    if (this._srcPath.length === 0 || !this._srcEnd || v === _undefined) {
      return;
    }
    const prop = this._srcPath[this._srcPath.length - 1];
    setProp(this._srcEnd, prop, v);
  }
  /** Reads or writes the target property. Writes require a resolved path and ignore undefined. */
  get targetValue(): any {
    let res: unknown = null;
    if (this._tgtPath.length === 0) {
      res = this._tgtEnd;
    } else if (!!this._tgtEnd) {
      const prop = this._tgtPath[this._tgtPath.length - 1];
      res = getProp(this._tgtEnd, prop);
    }
    return res;
  }
  set targetValue(v: any) {
    if (this._tgtPath.length === 0 || !this._tgtEnd || v === _undefined) {
      return;
    }
    const prop = this._tgtPath[this._tgtPath.length - 1];
    setProp(this._tgtEnd, prop, v);
  }
  /** Whether this binding keeps a fixed source object. */
  get isSourceFixed(): boolean {
    return this._srcFixed;
  }
  /** Direction and timing of updates between the two properties. */
  get mode(): BINDING_MODE {
    return this._mode;
  }
  /** Translates values between endpoints. Replacing it updates the binding. */
  get converter(): IConverter | null {
    return this._converter;
  }
  set converter(val: IConverter | null) {
    if (!this.getIsStateDirty() && this._converter !== val) {
      this._converter = val;
      this._refresh();
    }
  }
  /** Argument supplied to the converter. Changes trigger a binding update. */
  get param(): any {
    return this._param;
  }
  set param(val: unknown) {
    if (!this.getIsStateDirty() && this._param !== val) {
      this._param = val;
      this._refresh();
    }
  }
  /** Temporarily disconnects the endpoints. Re-enabling restores the saved binding state. */
  get isDisabled(): boolean {
    return !!this._state;
  }
  set isDisabled(v: boolean) {
    if (this.getIsStateDirty() || this.isDisabled === v) {
      return;
    }
    if (v) {
      this._state = { source: this._source, target: this._target };
      this._disconnect();
    } else if (this._state) {
      const { source, target } = this._state;
      this._state = null;
      this._setTarget(target);
      this._setSource(source);
      this._refresh();
    }
  }

  /** Application associated with this binding. */
  get app(): IBaseObject | null {
    return sys.getApp();
  }
}
