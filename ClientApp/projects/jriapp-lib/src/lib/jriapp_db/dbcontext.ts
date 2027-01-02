/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { Observable } from "rxjs";
import { QueryResult, ServiceFailure } from "./query-result";
import type { DataQuery } from "./dataquery";
import { HttpClient } from "@angular/common/http";
import {
  AbortError,
  BaseObject,
  LocaleERRS as ERRS,
  IBaseObject, IIndexer, Lazy,
  TErrorHandler, TEventHandler, Utils, WaitQueue
} from "../jriapp_shared";
import { COLL_CHANGE_REASON } from "../jriapp_shared/collection/const";
import { ValueUtils } from "../jriapp_shared/collection/utils";
import { runAll } from "../jriapp_shared/utils/run-all";
import { Association } from "./association";
import { DATA_OPER } from "./const";
import { TDataQuery } from "./dataquery";
import { DBSET_EVENTS, DbSet } from "./dbset";
import { DbSets, TDbSetCreatingArgs } from "./dbsets";
import {
  AccessDeniedError, ConcurrencyError, DataOperationError, SubmitError, SvcUserFriendlyError, SvcValidationError
} from "./error";
import {
  IAssocConstructorOptions, IAssociationInfo, IChangeRequest, IChangeResponse,
  IEntityItem, IInvokeRequest,
  IInvokeResponse, IMetadata, IQueryInfo, IQueryRequest, IQueryResponse, IQueryResult, IRefreshRequest, IRefreshResponse,
  ISubset
} from "./int";


const utils = Utils, { isArray, isNt, isFunc, isString } = utils.check,
  { format, endsWith } = utils.str, { Indexer } = utils.core, ERROR = utils.err,
  { stringifyValue } = ValueUtils, { delay } = utils.async;

const enum DATA_SVC_METH {
  Invoke = "invoke",
  Query = "query",
  Submit = "save",
  Refresh = "refresh",
  Metadata = "metadata"
}

function fn_checkError(svcError: { name: string; message?: string; }, oper: DATA_OPER) {
  if (!svcError || ERROR.checkIsDummy(svcError)) {
    return;
  }
  switch (svcError.name) {
    case "AccessDeniedException":
      throw new AccessDeniedError(ERRS.ERR_ACCESS_DENIED, oper);
    case "ConcurrencyException":
      throw new ConcurrencyError(ERRS.ERR_CONCURRENCY, oper);
    case "ValidationException":
      throw new SvcValidationError(format(ERRS.ERR_SVC_VALIDATION!,
        svcError.message), oper);
    case "NsmUserFriendlyException":
      throw new SvcUserFriendlyError(format(ERRS.ERR_SVC_USERFRIENDLY!,
        svcError.message), oper);
    case "DomainServiceException":
      throw new DataOperationError(format(ERRS.ERR_SVC_ERROR!,
        svcError.message), oper);
    default:
      throw new DataOperationError(format(ERRS.ERR_UNEXPECTED_SVC_ERROR!,
        svcError.message), oper);
  }
}

/** Context operations used by entity aspects and sets. */
export interface IInternalDbxtMethods {
  /** Applies the refresh response to the requested item. */
  onItemRefreshed(res: IRefreshResponse, item: IEntityItem): void;
  /** Queues a refresh when the item's set becomes available. */
  refreshItem(item: IEntityItem): Promise<IEntityItem>;
  /** Returns the service declaration used to build the request. */
  getQueryInfo(name: string): IQueryInfo;
  /** Updates the context when a set gains or loses pending edits. */
  onDbSetHasChangesChanged(eSet: DbSet): void;
  /** Executes the query and applies the result to its set. */
  load(query: TDataQuery, reason: COLL_CHANGE_REASON): Promise<IQueryResult<IEntityItem>>;
}

interface Operation {
  fn_onStart: () => void;
  fn_onEnd: () => void;
  fn_onErr: (error: unknown) => void;
}

interface LoadOperation<T> extends Operation {
  dbSet: DbSet;
  fn_onOK: (response: T) => void;
}

interface QueryOperation extends LoadOperation<IQueryResult<IEntityItem>> {
  query: TDataQuery;
  reason: COLL_CHANGE_REASON;
  pageIndex: number;
  dbSetName: string;
}

interface RefreshOperation extends LoadOperation<IRefreshResponse> {
  item: IEntityItem;
}

interface SubmitOperation extends Operation {
  fn_onOk: () => void;
}

interface IRequest {
  controller: AbortController;
  operType: DATA_OPER;
  name?: string;
}

const enum DBCTX_EVENTS {
  SUBMITTING = "submitting",
  SUBMITTED = "submitted",
  SUBMIT_ERROR = "submit_error",
  DBSET_CREATING = "dbset_creating",
  REJECT_CHANGES = "rejected_changes"
}

/** Failure details passed to listeners for a save attempt. */
export type TSubmitErrArgs = {
  /** Failure reported while saving the changes. */
  error: any,
  /** Set to true to suppress default error handling. */
  isHandled: boolean,
  /** State shared by listeners during this save attempt. */
  context: IIndexer<any> };
/** State available before the context starts a save. */
export type TSubmittingArgs = {
  /** Set to true to prevent the queued save from starting. */
  isCancelled: boolean,
  /** State shared by listeners during this save attempt. */
  context: IIndexer<any> };
/** State passed to listeners after a successful save. */
export type TSubmittedArgs = {
  /** State shared by listeners during this save attempt. */
  context: IIndexer<any> };

/** DbContext coordinates service calls, related sets and saves across those sets. */
export abstract class DbContext<TMethods extends {
  [P in keyof TMethods]: (...args: any[]) => ReturnType<TMethods[P]>;
} = any, TAssoc extends {
  [P in keyof TAssoc]: () => Association;
} = any,
  TDbSets extends DbSets = DbSets> extends BaseObject {
  private readonly _requests = new Set<IRequest>();
  private _dbSets: DbSets | null;
  private _svcMethods: TMethods;
  private _assoc: TAssoc;
  private _arrAssoc: Association[];
  private _queryInfo: { [queryName: string]: IQueryInfo; };
  private _serviceUrl: string | null;
  private _http: HttpClient | null;
  private _isSubmiting: boolean;
  private _isHasChanges: boolean;
  private _pendingSubmit: Promise<void> | null;
  private _waitQueue: WaitQueue | null;
  private _internal: IInternalDbxtMethods;
  private _initializing = false;
  private _metadata: IMetadata | null;
  private readonly results = new Set<Pick<QueryResult, '_invalidate'|'dispose'> & {set: {dbSetName:string}}>();
  private readonly childLoads = new Map<string,QueryResult>();

  _trackResult(result: Pick<QueryResult, '_invalidate'|'dispose'> & {set: {dbSetName:string}}) {
    this.results.add(result);
    return () => this.results.delete(result);
  }

  /** Resolve a dynamic endpoint and coalesce concurrent reads for one parent and criteria. */
  openChildren<I,O>(association: string, parent: IEntityItem | undefined,
      configure: (query: DataQuery<IEntityItem,I,O>) => void): QueryResult<IEntityItem,O> | undefined {
    if (!parent || parent._aspect.isNew || parent._aspect.isDeleted || parent._aspect.isDetached) return;
    const endpoint = this.metadata?.associations.find(a => a.name === association);
    if (!endpoint?.childQuery || !endpoint.targetSet || endpoint.parentDbSetName !== parent._aspect.dbSetName ||
        parent._aspect.dbSet.dbContext !== this) throw new Error('Invalid association endpoint');
    const query = this.getDbSet(endpoint.targetSet).createQuery<I,O>(endpoint.childQuery);
    configure(query);
    const key = JSON.stringify([association,parent._key,query.page,query.extensions,query.params,
      query.pageSize,query.pageIndex,query.sortInfo,query.filterInfo,query.isIncludeTotalCount]);
    const pending = this.childLoads.get(key);
    if (pending && !pending.disposed) {
      query.dispose();
      return pending as QueryResult<IEntityItem,O>;
    }
    const result = query.openResult();
    this.childLoads.set(key,result);
    const release = () => { if (this.childLoads.get(key) === result) this.childLoads.delete(key); };
    result.ready.then(release,release);
    return result;
  }

  constructor() {
    super();
    this._dbSets = null;
    this._svcMethods = <TMethods>Indexer();
    this._assoc = <TAssoc>Indexer();
    this._arrAssoc = [];
    this._queryInfo = Indexer();
    this._serviceUrl = null;
    this._http = null;
    this._isSubmiting = false;
    this._isHasChanges = false;
    this._pendingSubmit = null;
    this._metadata = null;
    this._waitQueue = new WaitQueue(this);
    this._internal = {
      onItemRefreshed: (res: IRefreshResponse, item: IEntityItem) => {
        this._onItemRefreshed(res, item);
      },
      refreshItem: (item: IEntityItem) => {
        return this._refreshItem(item);
      },
      getQueryInfo: (name: string) => {
        return this._getQueryInfo(name);
      },
      onDbSetHasChangesChanged: (eSet: DbSet) => {
        this._onDbSetHasChangesChanged(eSet);
      },
      load: (query: TDataQuery, reason: COLL_CHANGE_REASON) => {
        return this._load(query, reason);
      }
    };
    this.objEvents.onProp("isSubmiting", () => {
      this.objEvents.raiseProp("isBusy");
    });
  }
  /** Cancels tracked requests and releases associations, sets and queued work. */
  override dispose(): void {
    if (this.getIsStateDirty()) {
      return;
    }
    this.setDisposing();
    const queue = this._waitQueue;
    this._waitQueue = null;
    runAll(
      () => this.abortRequests(),
      ...Array.from(this.results, result => () => result.dispose()),
      () => this.childLoads.clear(),
      () => this._requests.clear(),
      () => queue?.dispose(),
      () => this._releaseBindings(),
      () => {
        this._isSubmiting = false;
        this._isHasChanges = false;
      },
      () => super.dispose()
    );
  }
  private _failSetup(error: unknown, cleanup: () => void): never {
    try {
      cleanup();
    } catch (cleanupError) {
      ERROR.handleError(this, cleanupError, this);
    }
    throw error;
  }

  private _releaseBindings(): void {
    runAll(
      ...this._arrAssoc.map(association => () => association.dispose()),
      () => this._dbSets?.dispose(),
      () => {
        this._arrAssoc = [];
        this._assoc = Indexer() as TAssoc;
        this._dbSets = null;
        this._svcMethods = Indexer() as TMethods;
        this._queryInfo = Indexer();
      }
    );
  }

  protected _provideDbSets(): DbSets {
    return new DbSets(this);
  }
  protected _createDbSets(): DbSets {
    const metadata = this._metadata!;
    const parents = new Map<string, IAssociationInfo[]>();
    const children = new Map<string, IAssociationInfo[]>();
    const index = (map: Map<string, IAssociationInfo[]>, name: string, association: IAssociationInfo) => {
      const group = map.get(name);
      if (group) {
        group.push(association);
      } else {
        map.set(name, [association]);
      }
    };
    for (const association of metadata.associations) {
      index(parents, association.parentDbSetName, association);
      index(children, association.childDbSetName, association);
    }

    const sets = this._provideDbSets();
    try {
      for (const dbSetInfo of metadata.dbSets) {
        const name = dbSetInfo.dbSetName;
        sets._addDbSetOptions(name, {
          dbContext: this,
          dbSetInfo,
          childAssoc: children.get(name) ?? [],
          parentAssoc: parents.get(name) ?? []
        });
        if (!sets.isDbSetExists(name)) {
          sets._createDbSet(name, options => new DbSet(options));
        }
      }
      return sets;
    } catch (error) {
      this._failSetup(error, () => sets.dispose());
    }
  }
  protected _checkDisposed(): void {
    if (this.getIsStateDirty()) {
      ERROR.abort("dbContext is disposed");
    }
  }
  protected async _initDbSets(metadata: IMetadata | null = null): Promise<void> {
    if (this.isInitialized) {
      throw new Error(ERRS.ERR_DOMAIN_CONTEXT_INITIALIZED);
    }
    if (!metadata) {
      const url = this.getUrl(DATA_SVC_METH.Metadata);
      const client = this.http;
      metadata = await this._request(() => client.get<IMetadata>(url), "Init");
    }
    this._checkDisposed();
    this._metadata = metadata;
    this._dbSets = this._createDbSets();
    this._dbSets.addOnDbSetCreating((args) => {
      this.objEvents.raise(DBCTX_EVENTS.DBSET_CREATING, args);
    });
    this._initAssociations(metadata.associations);
    this._initMethods(metadata.methods);
  }
  protected _initAssociations(associations: IAssociationInfo[]): void {
    for (const assoc of associations) {
      this._initAssociation(assoc);
    }
  }
  protected _initMethods(methods: IQueryInfo[]): void {
    for (const method of methods) {
      if (method.isQuery) {
        this._queryInfo[method.methodName] = method;
      } else {
        // service method info
        this._initMethod(method);
      }
    }
  }
  protected _initAssociation(assoc: IAssociationInfo): void {
    const options: IAssocConstructorOptions = {
      dbContext: this,
      parentName: assoc.parentDbSetName,
      childName: assoc.childDbSetName,
      onDeleteAction: assoc.onDeleteAction,
      parentKeyFields: assoc.fieldRels.map((f) => f.parentField),
      childKeyFields: assoc.fieldRels.map((f) => f.childField),
      parentToChildrenName: assoc.parentToChildrenName,
      childToParentName: assoc.childToParentName,
      name: assoc.name
    }, name = `get${assoc.name}`;

    const lazy = new Lazy<Association>(() => {
      const res = new Association(options);
      this._arrAssoc.push(res);
      return res;
    });

    Object.assign(this._assoc, { [name]: () => lazy.Value });
  }
  protected _initMethod(methodInfo: IQueryInfo): void {
    const invoke = async (args: Record<string, unknown>) => {
      try {
        const res = await this._invokeMethod(methodInfo, args);
        this._checkDisposed();
        if (!res) {
          throw new Error(format(ERRS.ERR_UNEXPECTED_SVC_ERROR!, "operation result is empty"));
        }
        fn_checkError(res.error, "Invoke");
        return await res.result;
      } catch (err) {
        this._onDataOperError(err, "Invoke");
        ERROR.throwDummy(err);
      }
    };
    Object.assign(this._svcMethods, {
      [methodInfo.methodName]: (args: Record<string, unknown>) => invoke(args)
    });
  }
  private _request<T>(start: () => Observable<T>, operType: DATA_OPER, name?: string, disposal?: AbortSignal, isolated=false): Promise<T> {
    if (disposal?.aborted) {
      return Promise.reject(new AbortError("Query disposed"));
    }
    const controller = new AbortController();
    const item: IRequest = { controller, operType, name };
    const signal = controller.signal;
    const request = new Promise<T>((resolve, reject) => {
      signal.onabort = () => reject(new AbortError(typeof signal.reason === "string" ? signal.reason : undefined));
      // Logical cancellation leaves queued and in-flight HTTP operations intact.
      utils.queue.enque(() => {
        try {
          let received = false;
          if (isolated && signal.aborted) return;
          const subscription = start().subscribe({
            next: value => {
              received = true;
              resolve(value);
            },
            error: reject,
            complete: () => {
              if (!received) {
                reject(new Error(format(ERRS.ERR_UNEXPECTED_SVC_ERROR!, "empty HTTP response")));
              }
            }
          });
          if (isolated) signal.addEventListener('abort', () => subscription.unsubscribe(), {once:true});
        } catch (error) {
          reject(error);
        }
      });
    });

    if (disposal) {
      const cancel = () => controller.abort("Query disposed");
      disposal.addEventListener("abort", cancel, { once: true });
      void utils.async.onSettled(request, () => disposal.removeEventListener("abort", cancel));
    }
    this._trackRequest(item, request);
    return request;
  }

  private _trackRequest(item: IRequest, request: Promise<unknown>): void {
    const wasBusy = this.isBusy;
    this._requests.add(item);
    void utils.async.onSettled(request, () => {
      item.controller.signal.onabort = null;
      const busyBeforeRemoval = this.isBusy;
      if (this._requests.delete(item) && !this.getIsStateDirty()) {
        this._notifyRequestCount(busyBeforeRemoval);
      }
    });
    this._notifyRequestCount(wasBusy);
  }

  private _notifyRequestCount(wasBusy: boolean): void {
    this.objEvents.raiseProp("requestCount");
    if (wasBusy !== this.isBusy) {
      this.objEvents.raiseProp("isBusy");
    }
  }

  protected _tryAbortRequest(operType: DATA_OPER[], name: string): void {
    for (const request of this._requests) {
      if (request.name === name && operType.includes(request.operType)) {
        request.controller.abort();
      }
    }
  }
  protected _getMethodParams(methodInfo: IQueryInfo, args: { [paramName: string]: any; }): IInvokeRequest {
    const methodName: string = methodInfo.methodName,
      data: IInvokeRequest = { methodName: methodName, paramInfo: { parameters: [] } },
      paramInfos = methodInfo.parameters;

    if (!args) {
      args = Indexer();
    }

    for (const pinfo of paramInfos) {
      let val = args[pinfo.name];
      if (!pinfo.isNullable && !pinfo.isArray && !(pinfo.dataType === 'String' || pinfo.dataType === 'Binary') && isNt(val)) {
        throw new Error(format(ERRS.ERR_SVC_METH_PARAM_INVALID!, pinfo.name, val, methodInfo.methodName));
      }
      if (isFunc(val)) {
        throw new Error(format(ERRS.ERR_SVC_METH_PARAM_INVALID!, pinfo.name, val, methodInfo.methodName));
      }
      if (pinfo.isArray && !isNt(val) && !isArray(val)) {
        val = [val];
      }

      let value: string | null = null;
      // byte arrays are optimized for serialization
      if (pinfo.dataType === 'Binary' && isArray(val)) {
        value = JSON.stringify(val);
      } else if (isArray(val)) {
        const arr: string[] = [];
        for (const _val of val) {
          // first convert all values to string
          arr.push(stringifyValue(_val, pinfo.dataType)!);
        }

        value = JSON.stringify(arr);
      } else {
        value = stringifyValue(val, pinfo.dataType);
      }

      data.paramInfo.parameters.push({ name: pinfo.name, value: value });
    }

    return data;
  }
  private _post<T>(action: DATA_SVC_METH, data: unknown, operation: DATA_OPER, name?: string, disposal?: AbortSignal): Promise<T> {
    const url = this.getUrl(action);
    return this._request(() => this.http.post<T>(url, data), operation, name, disposal);
  }

  protected async _invokeMethod(methodInfo: IQueryInfo, args: Record<string, unknown>): Promise<IInvokeResponse> {
    const postData = await delay<IInvokeRequest>(() => {
      this._checkDisposed();
      return this._getMethodParams(methodInfo, args);
    });
    this._checkDisposed();
    return this._post<IInvokeResponse>(DATA_SVC_METH.Invoke, postData, "Invoke");
  }
  protected _loadFromCache(query: TDataQuery, reason: COLL_CHANGE_REASON): Promise<IQueryResult<IEntityItem>> {
    return delay<IQueryResult<IEntityItem>>(() => {
      this._checkDisposed();
      if (query.getIsStateDirty() || !query.isCacheValid) {
        ERROR.abort("Cached query is no longer valid");
      }
      const dbSet = query.dbSet;
      return dbSet._getInternal().fillFromCache({ reason: reason, query: query });
    });
  }
  protected _loadSubsets(subsets: ISubset[], refreshOnly: boolean = false, isClearAll: boolean = false): void {
    if (!isArray(subsets) || !subsets.length) {
      return;
    }

    for (const subset of subsets) {
      const dbSet = this.getDbSet(subset.dbSetName);
      if (!refreshOnly) {
        dbSet.fillData(subset, !isClearAll);
      } else {
        dbSet.refreshData(subset);
      }
    }
  }
  protected _onLoaded(response: IQueryResponse, query: TDataQuery, reason: COLL_CHANGE_REASON, requestedPages?: number): Promise<IQueryResult<IEntityItem>> {
    return delay<IQueryResult<IEntityItem>>(() => {
      this._checkDisposed();
      if (query.getIsStateDirty()) {
        ERROR.abort("Query disposed");
      }
      if (isNt(response)) {
        throw new Error(format(ERRS.ERR_UNEXPECTED_SVC_ERROR!, "null result"));
      }
      const dbSetName = response.dbSetName, dbSet = this.getDbSet(dbSetName);
      if (isNt(dbSet)) {
        throw new Error(format(ERRS.ERR_DBSET_NAME_INVALID!, dbSetName));
      }
      fn_checkError(response.error, 'Query');
      // A multipage request reserves its cache before dispatch. Never relabel
      // its response with criteria changed while the request was in flight.
      if (query.isPagingEnabled && query.loadPageCount > 1 && !query.isCacheValid) {
        ERROR.abort("Query criteria changed during load");
      }
      const isClearAll = (!!query && query.isClearPrevData);
      return dbSet._getInternal().fillFromService(
        {
          res: response,
          requestedPages,
          reason: reason,
          query: query,
          onFillEnd: () => { this._loadSubsets(response.subsets!, false, isClearAll); }
        });
    });
  }
  protected _dataSaved(response: IChangeResponse, context: IIndexer<unknown>): void {
    try {
      this._validateSave(response);
      for (const { dbSetName, rows } of response.dbSets) {
        this.getDbSet(dbSetName)._getInternal().commitChanges(rows);
      }
    } catch (error) {
      this._notifySubmit(() => this._onSubmitError(error, context));
      ERROR.throwDummy(error);
    }
  }

  private _validateSave(response: IChangeResponse, isolated?: DbSet): void {
    try {
      fn_checkError(response.error, "Submit");
    } catch (error) {
      const submitted: IEntityItem[] = [];
      const invalid: IEntityItem[] = [];
      for (const { dbSetName, rows } of response.dbSets) {
        const set = isolated ?? this.getDbSet(dbSetName);
        for (const row of rows) {
          const item = set.getItemByKey(row.clientKey);
          if (!item) {
            throw new Error(format(ERRS.ERR_KEY_IS_NOTFOUND!, row.clientKey));
          }
          submitted.push(item);
          if (row.invalid) {
            set._getInternal().setItemInvalid(row);
            invalid.push(item);
          }
        }
      }
      throw new SubmitError(error, submitted, invalid);
    }
  }

  // A listener failure must not change a completed save into a second save outcome.
  private _notifySubmit(notify: () => void): void {
    try {
      notify();
    } catch (error) {
      this._onDataOperError(error, "Submit");
    }
  }
  protected _getChanges(sets = this.dbSets.arrDbSets): IChangeRequest {
    const request: IChangeRequest = { dbSets: [], trackAssocs: [] };
    if (this.metadata?.metadataVersion) request.metadataVersion = this.metadata.metadataVersion;
    for (const set of sets) {
      set.endEdit();
      const internal = set._getInternal();
      const rows = internal.getChanges();
      if (rows.length) {
        request.dbSets.push({ dbSetName: set.dbSetName, rows });
        // The server needs parent-child keys to apply inserts in dependency order.
        for (const association of internal.getTrackAssocInfo()) {
          request.trackAssocs.push(association);
        }
      }
    }
    return request;
  }
  protected _onDataOperError(ex: any, oper: DATA_OPER): boolean {
    if (ERROR.checkIsDummy(ex)) {
      return true;
    }
    const err: DataOperationError = (ex instanceof DataOperationError) ? ex : new DataOperationError(ex, oper);
    return this.handleError(err, this);
  }
  protected _onSubmitError(error: any, context: IIndexer<any>): void {
    if (ERROR.checkIsDummy(error)) {
      return;
    }
    const args: TSubmitErrArgs = { error: error, isHandled: false, context: context };
    this.objEvents.raise(DBCTX_EVENTS.SUBMIT_ERROR, args);
    if (!args.isHandled) {
      this._onDataOperError(error, "Submit");
    }
  }
  protected _onSubmitting(context: IIndexer<any>): boolean {
    const submittingArgs: TSubmittingArgs = { isCancelled: false, context: context };
    this.objEvents.raise(DBCTX_EVENTS.SUBMITTING, submittingArgs);
    return !submittingArgs.isCancelled;
  }
  protected _onSubmitted(context: IIndexer<any>): void {
    this.objEvents.raise(DBCTX_EVENTS.SUBMITTED, { context: context } as TSubmittedArgs);
  }
  protected waitForNotBusy(callback: () => void, onCancel?: () => void): void {
    if (!this._waitQueue) {
      onCancel?.();
      return;
    }
    this._waitQueue.enQueue({
      prop: "isBusy",
      predicate: value => !value,
      action: callback,
      onCancel
    });
  }
  protected waitForNotSubmiting(callback: () => void): void {
    this._waitQueue!.enQueue({
      prop: "isSubmiting",
      predicate: value => !value,
      action: callback,
      actionArgs: [],
      groupName: "submit",
      lastWins: true
    });
  }
  private async _completeOperation<T>(
    run: () => Promise<T>, succeeded: (result: T) => void, failed: (error: unknown) => void
  ): Promise<void> {
    try {
      const result = await run();
      this._checkDisposed();
      succeeded(result);
    } catch (error) {
      try {
        failed(error);
      } catch (handlerError) {
        ERROR.handleError(this, handlerError, this);
      }
    }
  }

  protected _loadInternal(context: QueryOperation): void {
    context.fn_onStart();
    void this._completeOperation(() => this._executeQuery(context), context.fn_onOK, context.fn_onErr);
  }

  private async _executeQuery(context: QueryOperation): Promise<IQueryResult<IEntityItem>> {
    await delay();
    this._checkDisposed();
    const { query, reason, dbSet } = context;
    if (query.getIsStateDirty()) {
      ERROR.abort("Query disposed");
    }
    const previous = dbSet.query;
    // Restore the queued page before the set applies its own paging rules.
    query.pageIndex = context.pageIndex;
    dbSet._getInternal().beforeLoad(query, previous);
    const page = this._queryPage(context);
    if (!page) {
      return this._loadFromCache(query, reason);
    }

    const request = this._queryRequest(context, page.start, page.cnt);
    const response = await this._post<IQueryResponse>(
      DATA_SVC_METH.Query, request, "Query", request.dbSetName, query._getInternal().disposal);
    this._checkDisposed();
    return this._onLoaded(response, query, reason, page.cnt);
  }

  private _queryPage(context: QueryOperation): { start: number; cnt: number } | null {
    const { query } = context;
    const page = query.pageIndex;
    if (query.loadPageCount <= 1 || !query.isPagingEnabled) {
      return { start: page, cnt: 1 };
    }
    const internal = query._getInternal();
    return internal.isPageCached(page) ? null : internal.getCache().getNextRange(page);
  }

  private _queryRequest({ dbSetName, query }: Pick<QueryOperation,'dbSetName'|'query'>, start: number, pageCount: number): IQueryRequest {
    return {
      ...(this.metadata?.metadataVersion && {metadataVersion: this.metadata.metadataVersion}),
      ...(query.page && {page:query.page}),
      ...(query.extensions !== undefined && {extensions:query.extensions}),
      dbSetName,
      pageIndex: query.page ? 0 : query.isPagingEnabled ? start : -1,
      pageSize: query.pageSize,
      pageCount,
      isIncludeTotalCount: query.isIncludeTotalCount,
      filterInfo: {
        filterItems: query.filterInfo.filterItems.map(item => ({ ...item, values: item.values.slice() }))
      },
      sortInfo: { sortItems: query.sortInfo.sortItems.map(item => ({ ...item })) },
      paramInfo: this._getMethodParams(query._getInternal().getQueryInfo(), query.params).paramInfo,
      queryName: query.queryName
    };
  }
  async _loadResult<T extends IEntityItem,O>(source: DataQuery<T,unknown,O>, set: DbSet<T>): Promise<IQueryResult<T,O>> {
    const query = source as unknown as TDataQuery;
    const request = this._queryRequest({query,dbSetName:set.dbSetName},query.isPagingEnabled ? query.pageIndex : -1,1);
    const signal = source._getInternal().disposal;
    const response = await this._request(() => this.http.post<IQueryResponse>(
      this.getUrl(DATA_SVC_METH.Query),request), 'Query', undefined, signal, true).catch(error => {
        if (ERROR.checkIsAbort(error)) throw error;
        throw new ServiceFailure({code:'Transport',message:'The query could not be completed.'},error);
      });
    if (signal.aborted) throw new AbortError('Disposed result');
    if (response.error) throw new ServiceFailure(response.error);
    if (response.dbSetName !== set.dbSetName) throw new Error('Unexpected result set');
    return set._getInternal().fillFromService({res:response,query,reason:'None',requestedPages:1,
      onFillEnd: () => {}}) as IQueryResult<T,O>;
  }

  /** Submit only the selected journal without touching sibling results or the catalog. */
  async submitResult<T extends IEntityItem>(source: DbSet<T>): Promise<void> {
    const set = source as unknown as DbSet;
    const context = Indexer<unknown>();
    let response: IChangeResponse | undefined;
    try {
      if (!this._onSubmitting(context)) throw new AbortError('Submit cancelled');
      const request = this._getChanges([set]);
      if (!request.dbSets.length) return;
      response = await this._post<IChangeResponse>(DATA_SVC_METH.Submit,request,'Submit');
      this._validateSave(response,set);
      for (const changes of response.dbSets) {
        if (changes.dbSetName !== set.dbSetName) throw new Error('Unexpected submitted set');
        set._getInternal().commitChanges(changes.rows);
        for (const result of this.results) {
          if (result.set !== set && result.set.dbSetName === set.dbSetName)
            result._invalidate(changes.rows.map(row => row.serverKey || row.clientKey));
        }
      }
      this._notifySubmit(() => this._onSubmitted(context));
    } catch (error) {
      const problem = response?.dbSets?.flatMap(group => group.rows).find(row => row.invalid?.length);
      const failure = new ServiceFailure(response?.error ? {
        ...response.error, rowKey: response.error.rowKey ?? problem?.clientKey,
        fieldPath: response.error.fieldPath ?? problem?.invalid?.[0]?.fieldName
      } : {
        code: ERROR.checkIsAbort(error) ? 'Cancelled' : 'Transport',
        message: error instanceof Error ? error.message : 'Save failed'
      },error);
      this._notifySubmit(() => this._onSubmitError(failure,context));
      throw failure;
    }
  }

  protected _onItemRefreshed(res: IRefreshResponse, item: IEntityItem): void {
    try {
      fn_checkError(res.error, 'Refresh');
      if (!res.rowInfo) {
        item._aspect.dbSet.removeItem(item);
        item.dispose();
        throw new Error(ERRS.ERR_ITEM_DELETED_BY_ANOTHER_USER);
      } else {
        item._aspect._refreshValues(res.rowInfo, 'MergeIntoCurrent');
        item._aspect.dbSet.objEvents.raise(DBSET_EVENTS.refreshed, { item });
      }
    } catch (ex) {
      this._onDataOperError(ex, 'Refresh');
      ERROR.throwDummy(ex);
    }
  }
  protected _loadRefresh(args: RefreshOperation): Promise<void> {
    args.fn_onStart();

    const refresh = async () => {
      await delay();
      this._checkDisposed();
      const request: IRefreshRequest = {
        dbSetName: args.item._aspect.dbSetName,
        rowInfo: args.item._aspect._getRowInfo()
      };
      args.item._aspect._checkCanRefresh();
      return this._post<IRefreshResponse>(DATA_SVC_METH.Refresh, request, "Refresh", request.dbSetName);
    };
    return this._completeOperation(refresh, args.fn_onOK, args.fn_onErr);
  }
  protected _refreshItem(item: IEntityItem): Promise<IEntityItem> {
    return new Promise<IEntityItem>((resolve, reject) => {
      const set = item._aspect.dbSet;
      const context: RefreshOperation = {
        item,
        dbSet: set,
        ...this._loadLifecycle("Refresh", reject, () => {
          item._aspect._setIsRefreshing(true);
          set._getInternal().setIsLoading(true);
        }, () => runAll(
          () => set._getInternal().setIsLoading(false),
          () => item._aspect._setIsRefreshing(false)
        )),
        fn_onOK: response => {
          this._onItemRefreshed(response, item);
          context.fn_onEnd();
          resolve(item);
        }
      };
      this._queueLoad(context, item._key, "Refresh", () => this._loadRefresh(context), reject);
    });
  }
  protected _getQueryInfo(name: string): IQueryInfo {
    return this._queryInfo[name];
  }
  protected _onDbSetHasChangesChanged(dbSet: DbSet): void {
    const old = this._isHasChanges;
    this._isHasChanges = false;
    if (dbSet.isHasChanges) {
      this._isHasChanges = true;
    } else {
      const arrDbSets = this._dbSets!.arrDbSets, len = arrDbSets.length;
      for (let i = 0; i < len; i += 1) {
        const test = arrDbSets[i];
        if (test.isHasChanges) {
          this._isHasChanges = true;
          break;
        }
      }
    }
    if (this._isHasChanges !== old) {
      this.objEvents.raiseProp("isHasChanges");
    }
  }
  protected _load(query: TDataQuery, reason: COLL_CHANGE_REASON): Promise<IQueryResult<IEntityItem>> {
    if (!query) {
      throw new Error(ERRS.ERR_DB_LOAD_NO_QUERY);
    }

    return new Promise<IQueryResult<IEntityItem>>((resolve, reject) => {
      const { disposal } = query._getInternal();
      const cancel = () => reject(new AbortError("Query disposed"));
      if (disposal.aborted) {
        cancel();
        return;
      }
      const set = this.getDbSet(query.dbSetName);
      let previous: DbSet["query"];
      const context: QueryOperation = {
        query,
        reason,
        pageIndex: query.pageIndex,
        dbSetName: query.dbSetName,
        dbSet: set,
        ...this._loadLifecycle("Query", reject, () => {
          previous = set.query;
          set._getInternal().setIsLoading(true);
        }, () => runAll(
          () => { if (query.isForAppend) { set._getInternal().setQuery(previous); } },
          () => { if (query.isForAppend) { query.dispose(); } },
          () => set._getInternal().setIsLoading(false)
        )),
        fn_onOK: result => {
          try {
            context.fn_onEnd();
          } finally {
            resolve(result);
          }
        }
      };

      if (query.isClearPrevData) {
        this._tryAbortRequest(["Query", "Refresh"], context.dbSetName);
      }
      const key = query.isClearPrevData ? context.dbSetName : undefined;
      disposal.addEventListener("abort", cancel, { once: true });
      this._queueLoad(context, key, "Load", () => {
        disposal.removeEventListener("abort", cancel);
        if (!disposal.aborted) {
          this._loadInternal(context);
        }
      }, error => {
        disposal.removeEventListener("abort", cancel);
        reject(error);
      });
    });
  }

  private _queueLoad(
    context: Operation & { dbSet: DbSet }, key: string | undefined, name: "Load" | "Refresh",
    start: () => void, reject: (error: AbortError) => void
  ): void {
    context.dbSet.waitForNotBusy(() => {
      try {
        this._checkDisposed();
        start();
      } catch (error) {
        context.fn_onErr(error);
      }
    }, key, () => reject(new AbortError(name + " cancelled")));
  }

  private _loadLifecycle(
    operation: "Query" | "Refresh", reject: () => void, start: () => void, finish: () => void
  ): Operation {
    let ended = false;
    const end = () => {
      if (!ended) {
        ended = true;
        finish();
      }
    };
    return {
      fn_onStart: start,
      fn_onEnd: end,
      fn_onErr: error => {
        try {
          runAll(end, () => {
            if (operation === "Query" || !ERROR.checkIsDummy(error)) {
              this._onDataOperError(error, operation);
            }
          });
        } finally {
          reject();
        }
      }
    };
  }
  protected _submitChanges(args: SubmitOperation, context: IIndexer<unknown>): void {
    args.fn_onStart();
    void this._completeOperation(() => this._saveChanges(context), args.fn_onOk, args.fn_onErr);
  }

  private async _saveChanges(context: IIndexer<unknown>): Promise<void> {
    const changes = await delay<IChangeRequest>(() => {
      this._checkDisposed();
      return this._getChanges();
    });
    this._checkDisposed();
    if (!changes.dbSets.length) {
      return;
    }
    const response = await this._post<IChangeResponse>(DATA_SVC_METH.Submit, changes, "Submit");
    this._checkDisposed();
    this._dataSaved(response, context);
    if (response.subsets) {
      this._loadSubsets(response.subsets, true);
    }
  }

  private _setSubmitting(value: boolean): void {
    if (this._isSubmiting !== value) {
      this._isSubmiting = value;
      this.objEvents.raiseProp("isSubmiting");
    }
  }

  private _queueSubmit(
    release: () => void, resolve: () => void, reject: (error?: unknown) => void
  ): void {
    const context: IIndexer<unknown> = Indexer();
    const cancel = () => {
      release();
      reject(new AbortError("Submit cancelled"));
    };
    const args: SubmitOperation = {
      fn_onStart: () => {
        this._setSubmitting(true);
        release();
      },
      fn_onEnd: () => this._setSubmitting(false),
      fn_onErr: error => {
        release();
        try {
          this._notifySubmit(args.fn_onEnd);
          this._notifySubmit(() => this._onSubmitError(error, context));
        } finally {
          reject(ERROR.checkIsAbort(error) ? error : undefined);
        }
      },
      fn_onOk: () => {
        try {
          this._notifySubmit(args.fn_onEnd);
        } finally {
          resolve();
          this._notifySubmit(() => this._onSubmitted(context));
        }
      }
    };

    this.waitForNotBusy(() => {
      try {
        this._checkDisposed();
        if (this._onSubmitting(context) && !this.getIsStateDirty()) {
          this._submitChanges(args, context);
        } else {
          cancel();
        }
      } catch (error) {
        args.fn_onErr(error);
      }
    }, cancel);
  }
  /** Exposes coordination methods used by other parts of the framework. */
  _getInternal(): IInternalDbxtMethods {
    return this._internal;
  }

  /**
   * Connects the context to a service and builds the sets and associations.
   * @param options Service URL and Angular HTTP client.
   * @param metadata Optional service description. Omit it to fetch metadata from the service.
   */
  public async initialize(options: {
    /** Base URL used to construct service endpoints. */
    serviceUrl: string;
    /** Angular client used to send service requests. */
    http: HttpClient;
  }, metadata?: IMetadata): Promise<void> {
    if (!isString(options.serviceUrl)) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID!, "serviceUrl", options.serviceUrl));
    }
    if (!options.http) {
      throw new Error(format(ERRS.ERR_PARAM_INVALID!, "http", "is null"));
    }
    this._checkDisposed();
    if (this._initializing || this.isInitialized) {
      throw new Error(ERRS.ERR_DOMAIN_CONTEXT_INITIALIZED);
    }
    this._initializing = true;
    try {
      this._serviceUrl = options.serviceUrl;
      this._http = options.http;
      await this._initDbSets(metadata);
      this._checkDisposed();
    } catch (error) {
      this._http = null;
      this._serviceUrl = null;
      this._metadata = null;
      this._failSetup(error, () => this._releaseBindings());
    } finally {
      this._initializing = false;
    }
  }
  /** Registers a listener for disposal. */
  addOnDisposed(handler: TEventHandler, nmspace?: string, context?: object): void {
    this.objEvents.addOnDisposed(handler, nmspace, context);
  }
  /** Removes matching listeners for disposal. */
  offOnDisposed(nmspace?: string): void {
    this.objEvents.offOnDisposed(nmspace);
  }
  /** Registers a listener for operation errors. */
  addOnError(handler: TErrorHandler, nmspace?: string, context?: object): void {
    this.objEvents.addOnError(handler, nmspace, context);
  }
  /** Removes matching listeners for operation errors. */
  offOnError(nmspace?: string): void {
    this.objEvents.offOnError(nmspace);
  }
  /** Registers a listener for the start of a save. */
  addOnSubmitting(fn: TEventHandler<TSubmittingArgs>, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.on(DBCTX_EVENTS.SUBMITTING, fn, nmspace, context);
  }
  /** Removes matching listeners for the start of a save. */
  offOnSubmitting(nmspace?: string): void {
    this.objEvents.off(DBCTX_EVENTS.SUBMITTING, nmspace);
  }
  /** Registers a listener for successful saves. */
  addOnSubmitted(fn: TEventHandler<TSubmittedArgs>, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.on(DBCTX_EVENTS.SUBMITTED, fn, nmspace, context);
  }
  /** Removes matching listeners for successful saves. */
  offOnSubmitted(nmspace?: string): void {
    this.objEvents.off(DBCTX_EVENTS.SUBMITTED, nmspace);
  }
  /** Registers a listener for save failures. */
  addOnSubmitError(fn: TEventHandler<TSubmitErrArgs>, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.on(DBCTX_EVENTS.SUBMIT_ERROR, fn, nmspace, context);
  }
  /** Removes matching listeners for save failures. */
  offOnSubmitError(nmspace?: string): void {
    this.objEvents.off(DBCTX_EVENTS.SUBMIT_ERROR, nmspace);
  }
  /** Registers a listener for rollback notifications. */
  addOnRejectChanges(fn: TEventHandler, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.on(DBCTX_EVENTS.REJECT_CHANGES, fn, nmspace, context);
  }
  /** Removes matching listeners for rollback notifications. */
  offOnRejectChanges(nmspace?: string): void {
    this.objEvents.off(DBCTX_EVENTS.REJECT_CHANGES, nmspace);
  }
  /** Registers a listener for set construction. */
  addOnDbSetCreating(fn: TEventHandler<TDbSetCreatingArgs>, nmspace?: string, context?: IBaseObject): void {
    this.objEvents.on(DBCTX_EVENTS.DBSET_CREATING, fn, nmspace, context);
  }
  /** Removes matching listeners for set construction. */
  offOnDbSetCreating(nmspace?: string): void {
    this.objEvents.off(DBCTX_EVENTS.DBSET_CREATING, nmspace);
  }
  /** Builds the service URL for a particular action. */
  getUrl(action: string): string {
    let loadUrl = this.serviceUrl;
    if (!endsWith(loadUrl, "/")) {
      loadUrl = loadUrl + "/";
    }
    loadUrl = loadUrl + [action, ""].join("/");
    return loadUrl;
  }
  /**
   * Returns the requested set, creating it on first use.
   * @throws If the name does not identify a registered set.
   */
  getDbSet(name: string): DbSet {
    return this._dbSets!.getDbSet(name);
  }
  /** Returns the named set or null when the name is unknown. */
  findDbSet(name: string): DbSet | null {
    return this._dbSets!.findDbSet(name);
  }
  /** Looks up a relationship by its metadata name. */
  getAssociation(name: string): Association {
    const fn = (this._assoc as Record<string, () => Association>)[`get${name}`];
    if (!fn) {
      throw new Error(format(ERRS.ERR_ASSOC_NAME_INVALID!, name));
    }
    return fn();
  }
  /**
   * Queues a save of pending edits across all sets. Calls share the same promise until saving starts.
   * An empty save succeeds without sending a request. Cancelling before startup rejects with AbortError and preserves edits.
   * @returns A promise that rejects with AbortError on cancellation. Other failures use the submit error event.
   */
  submitChanges(): Promise<void> {
    if (this._pendingSubmit) {
      return this._pendingSubmit;
    }

    const pending = new Promise<void>((resolve, reject) => {
      // Only the queue entry that owns this slot can release it. A retry may already be waiting.
      const release = () => {
        if (this._pendingSubmit === pending) {
          this._pendingSubmit = null;
        }
      };
      utils.queue.enque(() => this._queueSubmit(release, resolve, reject));
    });
    this._pendingSubmit = pending;
    return pending;
  }
  /** Executes the query and applies the result to its set. */
  load(query: TDataQuery): Promise<IQueryResult<IEntityItem>> {
    return this._load(query, 'None');
  }
  /** Accepts pending edits in all sets locally without sending a save request. */
  acceptChanges(): void {
    const arr = this._dbSets!.arrDbSets;
    arr.forEach((dbSet) => {
      dbSet.acceptChanges();
    });
  }
  /** Reverts pending changes in all sets and notifies listeners. */
  rejectChanges(): void {
    try {
      const arr = this._dbSets!.arrDbSets;
      arr.forEach((dbSet) => {
        dbSet.rejectChanges();
      });
    }
    finally {
      this.objEvents.raise(DBCTX_EVENTS.REJECT_CHANGES, {});
    }
  }
  /**
   * Cancels matching requests in this context. The server may still finish an operation, including a save.
   * @param reason Message carried by the cancellation error.
   * @param operType Operation to cancel. Omit it or pass "None" to cancel all kinds.
   */
  abortRequests(reason?: string, operType?: DATA_OPER): void {
    for (const request of this._requests) {
      if (!operType || operType === "None" || request.operType === operType) {
        request.controller.abort(reason);
      }
    }
  }
  /** Service description used to build this context. */
  get metadata(): IMetadata | null {
    return this._metadata;
  }
  /** Relationship objects indexed by association name. */
  get associations(): TAssoc {
    return this._assoc;
  }
  /** Callable operations generated from service metadata. */
  get serviceMethods(): TMethods {
    return this._svcMethods;
  }
  /** Registry of the sets available in this context. */
  get dbSets(): TDbSets {
    return this._dbSets as TDbSets;
  }
  /** Base URL used to construct service endpoints. */
  get serviceUrl(): string {
    return this._serviceUrl!;
  }
  /** Angular client used to send service requests. */
  get http(): HttpClient {
    return this._http!;
  }
  /** Whether the context has metadata and a set registry. */
  get isInitialized(): boolean {
    return !!this._dbSets && !!this._metadata;
  }
  /** Whether a save is running or any service request is tracked. */
  get isBusy(): boolean {
    return (this.requestCount > 0) || this.isSubmiting;
  }
  /** Whether the context has started processing a save. */
  get isSubmiting(): boolean {
    return this._isSubmiting;
  }
  /** Whether any local edits await acceptance or rollback. */
  get isHasChanges(): boolean {
    return this._isHasChanges;
  }
  /** Number of tracked requests awaiting completion or cancellation. */
  get requestCount(): number {
    return this._requests.size;
  }
}
