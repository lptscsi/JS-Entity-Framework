/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import {
  BaseObject,
  LocaleERRS as ERRS,
  IBaseObject,
  IErrorNotification,
  IValidationInfo,
  TEventHandler,
  Utils
} from "../jriapp_shared";
import { IFieldInfo } from "../jriapp_shared/collection/int";
import { EntityAspect } from "./entity_aspect";

const utils = Utils, { format } = utils.str;

/** Access to a group of fields stored inside one entity. */
export interface IBaseComplexProperty extends IErrorNotification {
  /** Local field name without enclosing property names. */
  getName(): string;
  /** Registers a resource for cleanup with the owning object. */
  _addDisposable(obj: IBaseObject): void;
  /** Builds an entity-relative path for a nested field. */
  _getFullPath(path: string): string;
  /** Writes through to the owning entity using a relative field name. */
  setValue(fullName: string, value: any): void;
  /** Reads a nested value from the owning entity. */
  getValue(fullName: string): any;
  /** Looks up metadata for a field in this group. */
  getFieldInfo(): IFieldInfo;
  /** Lists the properties exposed by this group. */
  getProperties(): IFieldInfo[];
  /** Returns the record that stores the group's values. */
  getEntity(): EntityAspect;
  /** Returns the path from the entity to this property. */
  getFullPath(name: string): string;
  /** Resolves a named member of this group. */
  getPropertyByName(name: string): IFieldInfo;
}

/** Nested field group with access to its enclosing groups. */
export interface IChildComplexProperty extends IBaseComplexProperty {
  /** Returns the immediately enclosing property. */
  getParent(): IBaseComplexProperty;
  /** Returns the top-level group containing this property. */
  getRootProperty(): IBaseComplexProperty;
}

/** BaseComplexProperty resolves nested field paths and exposes validation errors for an entity property. */
export abstract class BaseComplexProperty extends BaseObject implements IBaseComplexProperty {
  private _name: string;

  constructor(name: string) {
    super();
    this._name = name;
  }
  /** Local field name without enclosing property names. */
  getName(): string {
    return this._name;
  }
  /** Registers a resource for cleanup with the owning object. */
  abstract _addDisposable(obj: IBaseObject): void;
  /** Builds an entity-relative path for a nested field. */
  abstract _getFullPath(path: string): string;
  /** Writes through to the owning entity using a relative field name. */
  abstract setValue(fullName: string, value: any): void;
  /** Reads a nested value from the owning entity. */
  abstract getValue(fullName: string): any;
  /** Looks up metadata for a field in this group. */
  abstract getFieldInfo(): IFieldInfo;
  /** Lists the properties exposed by this group. */
  abstract getProperties(): IFieldInfo[];
  /** Returns the path from the entity to this property. */
  abstract getFullPath(name: string): string;
  /** Returns the record that stores the group's values. */
  abstract getEntity(): EntityAspect;
  /** Resolves a named member of this group. */
  getPropertyByName(name: string): IFieldInfo {
    const indexed = metadata.get(this.getFieldInfo())?.get(name);
    if (indexed) {
      return indexed;
    }
    const arrProps = this.getProperties().filter((f) => { return f.fieldName === name; });
    if (!arrProps || arrProps.length !== 1) {
      throw new Error(format(ERRS.ERR_ASSERTION_FAILED!, "arrProps.length === 1"));
    }
    return arrProps[0];
  }
  /** Whether validation found errors in this group. */
  getIsHasErrors(): boolean {
    return this.getEntity().getIsHasErrors();
  }
  /** Registers a listener for changes to validation errors. */
  addOnErrorsChanged(fn: TEventHandler, nmspace?: string, context?: any): void {
    this.getEntity().addOnErrorsChanged(function (this: any, args) {
      fn.apply(this, [args]);
    }, nmspace, context);
  }
  /** Removes listeners for validation error changes. */
  offOnErrorsChanged(nmspace?: string): void {
    this.getEntity().offOnErrorsChanged(nmspace);
  }
  /** Lists validation messages for one relative field. */
  getFieldErrors(fieldName: string): IValidationInfo[] {
    const name = this.getFullPath(fieldName);
    return this.getEntity().getFieldErrors(name);
  }
  /** Collects validation errors across this group. */
  getAllErrors(): IValidationInfo[] {
    return this.getEntity().getAllErrors();
  }
  /** Exposes the validation notification interface for bindings. */
  getIErrorNotification(): IErrorNotification {
    return this;
  }
}

/** RootComplexProperty connects a top-level field group to its entity. */
export class RootComplexProperty extends BaseComplexProperty {
  private _entity: EntityAspect;

  constructor(name: string, owner: EntityAspect, children?: ChildTypes) {
    super(name);
    this._entity = owner;
    const instance = children ? createComplexProxy(this, children) : this;
    owner._addDisposable(instance);
    return instance;
  }

  /** Registers a resource for cleanup with the owning object. */
  _addDisposable(obj: IBaseObject): void {
    this._entity._addDisposable(obj);
  }
  /** Builds an entity-relative path for a nested field. */
  _getFullPath(path: string): string {
    return this.getName() + "." + path;
  }
  /** Writes through to the owning entity using a relative field name. */
  setValue(fullName: string, value: any): void {
    this._entity._setFieldVal(fullName, value);
  }
  /** Reads a nested value from the owning entity. */
  getValue(fullName: string): any {
    return this._entity._getFieldVal(fullName);
  }
  /** Looks up metadata for a field in this group. */
  getFieldInfo(): IFieldInfo {
    return this._entity.getFieldInfo(this.getName());
  }
  /** Lists the properties exposed by this group. */
  getProperties(): IFieldInfo[] {
    return this.getFieldInfo().nested ?? [];
  }
  /** Returns the record that stores the group's values. */
  getEntity(): EntityAspect {
    return this._entity;
  }
  /** Returns the path from the entity to this property. */
  getFullPath(name: string): string {
    return this.getName() + "." + name;
  }
}

/** ChildComplexProperty addresses nested fields relative to an enclosing group. */
export class ChildComplexProperty extends BaseComplexProperty implements IChildComplexProperty {
  private _parent: BaseComplexProperty;

  constructor(name: string, parent: BaseComplexProperty, children?: ChildTypes) {
    super(name);
    this._parent = parent;
    const instance = children ? createComplexProxy(this, children) : this;
    parent._addDisposable(instance);
    return instance;
  }
  /** Registers a resource for cleanup with the owning object. */
  _addDisposable(obj: IBaseObject): void {
    this._parent._addDisposable(obj);
  }
  /** Builds an entity-relative path for a nested field. */
  _getFullPath(path: string): string {
    return this._parent._getFullPath(this.getName() + "." + path);
  }
  /** Writes through to the owning entity using a relative field name. */
  setValue(fullName: string, value: any): void {
    this.getEntity()._setFieldVal(fullName, value);
  }
  /** Reads a nested value from the owning entity. */
  getValue(fullName: string): any {
    return this.getEntity()._getFieldVal(fullName);
  }
  /** Looks up metadata for a field in this group. */
  getFieldInfo(): IFieldInfo {
    const name = this.getName();
    return this._parent.getPropertyByName(name);
  }
  /** Lists the properties exposed by this group. */
  getProperties(): IFieldInfo[] {
    return this.getFieldInfo().nested ?? [];
  }
  /** Returns the path from the entity to this property. */
  getFullPath(name: string): string {
    return this._parent._getFullPath(this.getName() + "." + name);
  }
  /** Returns the record that stores the group's values. */
  getEntity(): EntityAspect {
    return this.getRootProperty().getEntity();
  }
  /** Returns the immediately enclosing property. */
  getParent(): BaseComplexProperty {
    return this._parent;
  }
  /** Returns the top-level group containing this property. */
  getRootProperty(): BaseComplexProperty {
    let parent = this._parent;
    while (!!parent && (parent instanceof ChildComplexProperty)) {
      parent = (<ChildComplexProperty>parent).getParent();
    }
    if (!parent || !(parent instanceof RootComplexProperty)) {
      throw new Error(format(ERRS.ERR_ASSERTION_FAILED!, "parent instanceof RootComplexProperty"));
    }
    return parent;
  }
}

type ChildType = new (name: string, parent: BaseComplexProperty) => ChildComplexProperty;
type ChildTypes = Readonly<Record<string, ChildType>>;

/** Validates dynamic metadata before DbSet's recursive field walks. */
export function validateDynamicGroup(field: IFieldInfo, ancestors = new Set<IFieldInfo>()): void {
  if (ancestors.has(field)) {
    throw new Error(`Cyclic complex field '${field.fieldName}'`);
  }
  ancestors.add(field);
  for (const nested of indexFields(field).values()) {
    if (nested.fieldType === "Object") {
      validateDynamicGroup(nested, ancestors);
    }
  }
  ancestors.delete(field);
}

/** Each path needs a distinct prototype because proxy accessors capture its full name. */
function dynamicChildren(field: IFieldInfo): ChildTypes {
  const children: Record<string, ChildType> = Object.create(null);
  for (const [name, nested] of indexFields(field)) {
    if (nested.fieldType === "Object") {
      const descendants = dynamicChildren(nested);
      children[name] = class extends ChildComplexProperty {
        constructor(key: string, parent: BaseComplexProperty) {
          if (parent.getIsStateDirty() || parent.getEntity().getIsStateDirty()) {
            throw new Error("Cannot create a child on a disposed complex property");
          }
          super(key, parent, descendants);
        }
      };
    }
  }
  return children;
}

/** Compiles one lazy root accessor per dynamic field, shared across the set's rows. */
export function dynamicGroupGetter(field: IFieldInfo): (aspect: EntityAspect) => RootComplexProperty {
  const children = dynamicChildren(field);
  class DynamicRoot extends RootComplexProperty {
    constructor(aspect: EntityAspect) {
      super(field.fieldName, aspect, children);
    }
  }
  const roots = new WeakMap<EntityAspect, RootComplexProperty>();
  return aspect => {
    let root = roots.get(aspect);
    if (!root) {
      if (aspect.getIsStateDirty()) {
        throw new Error("Cannot create a complex property on a disposed entity");
      }
      root = new DynamicRoot(aspect);
      roots.set(aspect, root);
    }
    return root;
  };
}

interface FieldAccess {
  kind: IFieldInfo["fieldType"];
  get(this: BaseComplexProperty): unknown;
  set?(this: BaseComplexProperty, value: unknown): void;
}

interface Schema {
  prefix: string;
  access: Map<string, FieldAccess>;
  children: ChildTypes;
  owners: WeakSet<Map<string, IFieldInfo>>;
}

const metadata = new WeakMap<IFieldInfo, Map<string, IFieldInfo>>();
const schemas = new WeakMap<object, Schema>();

function validateSchema(schema: Schema, fields: Map<string, IFieldInfo>, children: ChildTypes): void {
  if (fields.size !== schema.access.size || Object.keys(children).some(name => !fields.has(name))) {
    throw new Error(`Inconsistent fields for '${schema.prefix}'`);
  }
  for (const [name, field] of fields) {
    const access = schema.access.get(name);
    const group = field.fieldType === "Object";
    const writable = !group && !field.isReadOnly && field.fieldType !== "Calculated";
    if (!access || access.kind !== field.fieldType || !!access.set !== writable ||
        group !== Object.hasOwn(children, name) ||
        (group && (typeof children[name] !== "function" || children[name] !== schema.children[name]))) {
      throw new Error(`Inconsistent complex field '${schema.prefix}${name}'`);
    }
  }
  schema.owners.add(fields);
}

function indexFields(owner: IFieldInfo): Map<string, IFieldInfo> {
  const cached = metadata.get(owner);
  if (cached) {
    return cached;
  }
  if (owner.fieldType !== "Object" || !owner.nested) {
    throw new Error(`Missing nested metadata for '${owner.fieldName}'`);
  }
  const fields = new Map<string, IFieldInfo>();
  for (const field of owner.nested) {
    const name = field.fieldName;
    if (!name || name.includes(".") || fields.has(name) || field.fieldType === "Navigation") {
      throw new Error(`Invalid complex field '${name}' in '${owner.fieldName}'`);
    }
    fields.set(name, field);
  }
  metadata.set(owner, fields);
  return fields;
}

function createAccess(field: IFieldInfo, path: string, children: ChildTypes): FieldAccess {
  const name = field.fieldName;
  if (field.fieldType === "Object") {
    const Child = children[name];
    const instances = new WeakMap<BaseComplexProperty, ChildComplexProperty>();
    return {
      kind: field.fieldType,
      get() {
        let child = instances.get(this);
        if (!child) {
          child = new Child(name, this);
          instances.set(this, child);
        }
        return child;
      }
    };
  }
  if (field.fieldType === "Calculated") {
    return { kind: field.fieldType, get() { return this.getEntity()._getCalcFieldVal(path); } };
  }
  const access: FieldAccess = { kind: field.fieldType, get() { return this.getValue(path); } };
  if (!field.isReadOnly) {
    access.set = function (value) { this.setValue(path, value); };
  }
  return access;
}

/** Generated classes have one fixed field layout and entity-relative path. */
function createComplexProxy<T extends BaseComplexProperty>(target: T, children: ChildTypes): T {
  const prototype: object = Object.getPrototypeOf(target);
  if (prototype === RootComplexProperty.prototype || prototype === ChildComplexProperty.prototype) {
    throw new Error("Proxy fields require a dedicated complex property subclass");
  }
  const fields = indexFields(target.getFieldInfo());
  const prefix = target.getFullPath("");
  let schema = schemas.get(prototype);
  if (!schema) {
    const access = new Map<string, FieldAccess>();
    for (const [name, field] of fields) {
      if (name in target) {
        throw new Error(`Complex field '${prefix}${name}' conflicts with a class member`);
      }
      access.set(name, createAccess(field, prefix + name, children));
    }
    schema = { prefix, access, children, owners: new WeakSet() };
    validateSchema(schema, fields, children);
    for (const [name, descriptor] of access) {
      Object.defineProperty(prototype, name, { ...descriptor, configurable: true });
    }
    schemas.set(prototype, schema);
  } else if (schema.prefix !== prefix) {
    throw new Error(`Unexpected complex property path '${prefix}'`);
  } else if (!schema.owners.has(fields)) {
    validateSchema(schema, fields, children);
  }

  const { access } = schema;
  return new Proxy(target, {
    // Let reads use native prototype accessors. A successful write may be a no-op.
    set(obj, key, value: unknown, receiver) {
      const field = typeof key === "string" && access.get(key);
      if (!field || Object.hasOwn(obj, key)) {
        return Reflect.set(obj, key, value, receiver);
      }
      if (!field.set) {
        return false;
      }
      field.set.call(receiver, value);
      return true;
    }
  });
}
