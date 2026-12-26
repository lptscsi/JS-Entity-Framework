/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseObject, LocaleERRS as ERRS, IBaseObject, IIndexer, Lazy, TEventHandler, Utils } from "../jriapp_shared";
import { runAll } from "../jriapp_shared/utils/run-all";
import { DbSet } from "./dbset";
import { DbContext } from "./dbcontext";
import { IDbSetConstuctorOptions } from "./int";

const utils = Utils, { Indexer, toArray } = utils.core, { format } = utils.str;

const enum DBSETS_EVENTS {
  DBSET_CREATING = "dbset_creating"
}

/** Lets a listener supply a custom set before default construction. */
export type TDbSetCreatingArgs = {
  /** Name under which the set is registered. */
  name: string;
  /** Construction settings for the requested set. */
  options: IDbSetConstuctorOptions;
  /** Set this to supply an instance instead of using the registered factory. */
  dbSet: DbSet | null; };

/** DbSets creates registered sets on demand and provides lookup by name. */
export class DbSets extends BaseObject {
  private _dbSets: IIndexer<Lazy<DbSet>>;
  private _dbSetOptions: IIndexer<IDbSetConstuctorOptions>;
  private _initializedDbSets: IIndexer<DbSet>;
  private _count: number;
  private _dbContext: DbContext | null;


  constructor(dbConext: DbContext) {
    super();
    this._dbContext = dbConext;
    this._initializedDbSets = Indexer();
    this._dbSets = Indexer();
    this._dbSetOptions = Indexer();
    this._count = 0;
  }
  /** Releases the registry and its created sets. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    runAll(
      ...this.arrDbSets.map(set => () => set.dispose()),
      () => {
        this._dbContext = null;
        this._count = 0;
        this._initializedDbSets = Indexer();
        this._dbSets = Indexer();
        this._dbSetOptions = Indexer();
      },
      () => super.dispose()
    );
  }
  protected _onDbSetInitialized(name: string, dbSet: DbSet): void {
    this._initializedDbSets[name] = dbSet;
    dbSet.objEvents.onProp("isHasChanges", () => {
      this._dbContext?._getInternal().onDbSetHasChangesChanged(dbSet);
    });
  }
  /** Stores the construction settings for a named set. */
  _addDbSetOptions(name: string, options: IDbSetConstuctorOptions): void {
     this._dbSetOptions[name] = options;
  }
  /** Registers a factory for deferred creation of a set. */
  _createDbSet(name: string, factory: (options: IDbSetConstuctorOptions) => DbSet): void {
    const self = this;
  
    if (!!self._dbSets[name]) {
      throw new Error(utils.str.format("DbSet: {0} is already created", name));
    }
    self._dbSets[name] = new Lazy<DbSet>(() => {
      const options = self._dbSetOptions[name];
      const args: TDbSetCreatingArgs = { name: name, options: options, dbSet: null };
      self.objEvents.raise(DBSETS_EVENTS.DBSET_CREATING, args);
      const res = !args.dbSet ? factory(options) : args.dbSet;
      self._onDbSetInitialized(name, res);
      return res;
    });
    this._count += 1;
  }
  /** Registers a listener for set construction. */
  addOnDbSetCreating(fn: TEventHandler<TDbSetCreatingArgs>, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.on(DBSETS_EVENTS.DBSET_CREATING, fn, nmspace, context);
  }
  /** Removes matching listeners for set construction. */
  offOnDbSetCreating(nmspace?: string): void {
    this.objEvents.off(DBSETS_EVENTS.DBSET_CREATING, nmspace);
  }
  /** Number of sets in the registry. */
  get count() {
    return this._count;
  }
  /** Names available for lookup. */
  get dbSetNames(): string[] {
    return Object.keys(this._dbSets);
  }
  /** Returns only sets already initialized, leaving unused factories untouched. */
  get arrDbSets(): DbSet[] {
    return toArray(this._initializedDbSets);
  }
  /** Checks whether a name has a registered set. */
  isDbSetExists(name: string): boolean {
    const res = this._dbSets[name];
    return !!res;
  }
  /** Removes a set from the registry. */
  removeDbSet(name: string, removeOptions: boolean = false): boolean {
    const res = this._dbSets[name];
    if (!res) {
      return false;
    }
  
    const dbSet = this._initializedDbSets[name];
    if (!!dbSet){
      dbSet.dispose();
      delete this._initializedDbSets[name];
    }
    delete this._dbSets[name];
    if (removeOptions) {
      delete this._dbSetOptions[name];
    }
    this._count -= 1;
    return true;
  }
  /** Returns the named set or null when the name is unknown. */
  findDbSet(name: string): DbSet|null {
    const res = this._dbSets[name];
    if (!res) {
      return null;
    }
    return res.Value ?? null;
  }
  /**
   * Returns the requested set, creating it on first use.
   * @throws If the name does not identify a registered set.
   */
  getDbSet(name: string): DbSet {
    const dbSet = this.findDbSet(name);
    if (!dbSet) {
      throw new Error(format(ERRS.ERR_DBSET_NAME_INVALID!, name));
    }
    return dbSet;
  }
}
