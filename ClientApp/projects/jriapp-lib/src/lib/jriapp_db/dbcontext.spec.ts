import { HttpClient, provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { fakeAsync, flushMicrotasks, TestBed, tick } from "@angular/core/testing";
import { AbortError, OBJ_SIGNATURE } from "../jriapp_shared";
import { IFieldInfo } from "../jriapp_shared/collection/int";
import { SysUtils } from "../jriapp_shared/utils/sysutils";
import { EMPTY } from "rxjs";
import { DbContext } from "./dbcontext";
import { Entity, EntityAspect } from "./entity_aspect";
import { IChangeRequest, IMetadata, ISubset } from "./int";

class TestContext extends DbContext<{ read: () => Promise<number> }> {
  readonly errors = jasmine.createSpy();
  protected override _onDataOperError(error: unknown): boolean {
    this.errors(error);
    return true;
  }
}

describe("JRIApp database operations", () => {
  let context: TestContext;
  let http: HttpTestingController;
  const metadata: IMetadata = {
    associations: [], serverTimezone: 0,
    dbSets: [{ dbSetName: "Items", enablePaging: true, pageSize: 1, fieldInfos: [] }],
    methods: [
      { isQuery: false, methodName: "read", methodResult: true, parameters: [] },
      { isQuery: true, methodName: "list", methodResult: true, parameters: [] }
    ]
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    context = new TestContext();
    context.addOnDbSetCreating(({ options }) => {
      options.itemFactory = aspect => new Entity(aspect);
    });
  });

  afterEach(() => http.verify());

  it("keeps the first connection through concurrent and repeated initialization", fakeAsync(() => {
    const client = TestBed.inject(HttpClient);
    const failed = jasmine.createSpy();
    const first = context.initialize({ http: client, serviceUrl: "/test" });
    const conflicting = { http: jasmine.createSpyObj<HttpClient>("other", ["get"]), serviceUrl: "/other" };
    context.initialize(conflicting, { ...metadata, methods: [] }).catch(failed);
    tick();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(context.serviceUrl).toBe("/test");
    http.expectOne("/test/metadata/").flush(metadata);
    first.catch(fail);
    tick();
    const sets = context.dbSets;
    context.initialize(conflicting, metadata).catch(failed);
    tick();
    expect(failed).toHaveBeenCalledTimes(2);
    expect(context.serviceUrl).toBe("/test");
    expect(context.http === client).toBeTrue();
    expect(context.dbSets).toBe(sets);
  }));

  it("permits retry after an HTTP failure", fakeAsync(() => {
    const failed = jasmine.createSpy();
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }).catch(failed);
    tick();
    http.expectOne("/test/metadata/").flush({}, { status: 500, statusText: "Failed" });
    tick();
    expect(failed).toHaveBeenCalledTimes(1);
    init();
    expect(context.isInitialized).toBeTrue();
  }));

  it("disposes partial sets and discards stale service bindings before retry", fakeAsync(() => {
    const disposed = jasmine.createSpy();
    class BrokenOnce extends TestContext {
      protected override _initMethods(methods: IMetadata["methods"]): void {
        super._initMethods(methods);
        if (methods.length) {
          spyOn(this.getDbSet("Items"), "dispose").and.callFake(disposed);
          throw new Error("setup");
        }
      }
    }
    context = new BrokenOnce();
    const options = { http: TestBed.inject(HttpClient), serviceUrl: "/test" };
    const failed = jasmine.createSpy();
    context.initialize(options, metadata).catch(failed);
    tick();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(context.isInitialized).toBeFalse();
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(context.serviceMethods.read).toBeUndefined();
    context.initialize(options, { ...metadata, methods: [] }).catch(fail);
    tick();
    expect(context.isInitialized).toBeTrue();
  }));

  it("cannot repopulate a disposed context after metadata response", fakeAsync(() => {
    const failed = jasmine.createSpy();
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }).catch(failed);
    tick();
    http.expectOne("/test/metadata/").flush(metadata);
    context.dispose();
    tick();
    expect(context.isInitialized).toBeFalse();
    expect(failed).toHaveBeenCalledTimes(1);
  }));

  it("preserves self-reference order without eagerly constructing sets", fakeAsync(() => {
    const created = jasmine.createSpy();
    context.addOnDbSetCreating(({ options }) => {
      created(options.childAssoc.map(a => a.name), options.parentAssoc.map(a => a.name));
    });
    const associations: IMetadata["associations"] = ["second", "first"].map(name => ({
      name, childDbSetName: "Items", parentDbSetName: "Items", childToParentName: name + "Parent",
      parentToChildrenName: name + "Children", onDeleteAction: "NoAction", fieldRels: []
    }));
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }, { ...metadata, associations }).catch(fail);
    tick();
    expect(created).not.toHaveBeenCalled();
    context.getDbSet("Items");
    expect(created).toHaveBeenCalledOnceWith(["second", "first"], ["second", "first"]);
  }));

  it("settles metadata when an interceptor completes without a value", fakeAsync(() => {
    const client = TestBed.inject(HttpClient);
    spyOn(client, "get").and.returnValue(EMPTY);
    const failed = jasmine.createSpy();
    context.initialize({ http: client, serviceUrl: "/test" }).catch(failed);
    tick();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(context.requestCount).toBe(0);
    expect(context.isBusy).toBeFalse();
    context.dispose();
    tick();
  }));

  it("releases active requests on disposal while ignoring late HTTP results", fakeAsync(() => {
    init();
    const failed = jasmine.createSpy();
    context.serviceMethods.read().catch(failed);
    tick();
    const request = http.expectOne("/test/invoke/");
    context.dispose();
    tick();
    expect(context.requestCount).toBe(0);
    expect(context.isBusy).toBeFalse();
    expect(request.cancelled).toBeFalse();
    request.flush({ result: 2 });
    tick();
    expect(failed).toHaveBeenCalledTimes(1);
  }));

  it("finishes disposing sets and context when an association throws", fakeAsync(() => {
    const { parents, items } = dynamicSets();
    const association = context.getAssociation("family");
    spyOn(association, "dispose").and.throwError("association cleanup");
    expect(() => context.dispose()).toThrowError("association cleanup");
    expect(context.getIsDisposed()).toBeTrue();
    expect(items.getIsDisposed()).toBeTrue();
    expect(parents.getIsDisposed()).toBeTrue();
    expect(() => context.dispose()).not.toThrow();
    tick();
  }));

  it("still releases other sets when one set throws", fakeAsync(() => {
    const { parents, items } = dynamicSets();
    spyOn(items, "dispose").and.throwError("set cleanup");
    expect(() => context.dispose()).toThrowError("set cleanup");
    expect(parents.getIsDisposed()).toBeTrue();
    expect(context.getIsDisposed()).toBeTrue();
    tick();
  }));

  for (const phase of ["start", "finish", "failure"]) {
    it("releases both refresh flags after a throwing " + phase + " listener", fakeAsync(() => {
      const item = loadItem();
      const set = item._aspect.dbSet;
      const failed = jasmine.createSpy();
      const cleanup = spyOn(item._aspect, "_setIsRefreshing").and.callThrough();
      set.objEvents.onProp("isLoading", () => {
        if (set.isLoading === (phase === "start")) {
          throw new Error("loading listener");
        }
      }, "bad");
      item._aspect.refresh().then(fail, failed);
      tick();
      if (phase !== "start") {
        const request = http.expectOne("/test/refresh/");
        if (phase === "failure") {
          request.flush({}, { status: 500, statusText: "Failed" });
        } else {
          request.flush({ rowInfo: { values: [] } });
        }
        tick();
      }
      expect(failed).toHaveBeenCalledTimes(1);
      expect(set.isLoading).toBeFalse();
      expect(item._aspect.isRefreshing).toBeFalse();
      expect(cleanup.calls.allArgs().filter(([value]) => !value).length).toBe(1);
      expect(context.errors).toHaveBeenCalledTimes(1);
      set.objEvents.offNS("bad");
      const done = jasmine.createSpy();
      item._aspect.refresh().then(done, fail);
      tick();
      http.expectOne("/test/refresh/").flush({ rowInfo: { values: [] } });
      tick();
      expect(done).toHaveBeenCalledTimes(1);
    }));
  }

  it("reports a throwing submitted listener without publishing a save failure", fakeAsync(() => {
    loadItem()._aspect.deleteItem();
    const submitted = jasmine.createSpy();
    const failure = jasmine.createSpy();
    context.addOnSubmitError(failure);
    context.addOnSubmitted(() => { throw new Error("submitted"); }, "bad");
    context.submitChanges().then(submitted, fail);
    tick();
    const save = http.expectOne("/test/save/");
    save.flush({ dbSets: save.request.body.dbSets });
    tick();
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(failure).not.toHaveBeenCalled();
    expect(context.errors).toHaveBeenCalledTimes(1);
    expect(context.isBusy).toBeFalse();
    context.offOnSubmitted("bad");
    context.submitChanges().then(submitted, fail);
    tick();
    expect(submitted).toHaveBeenCalledTimes(2);
  }));

  it("cleans up a completed query only once when its loading listener throws", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    const loading = spyOn(set._getInternal(), "setIsLoading").and.callThrough();
    set.objEvents.onProp("isLoading", () => {
      if (!set.isLoading) {
        throw new Error("end");
      }
    });
    const done = jasmine.createSpy();
    set.createQuery("list").load().then(done, fail);
    tick();
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [], pageIndex: 0, pageCount: 1, totalCount: 0
    });
    tick();
    expect(done).toHaveBeenCalledTimes(1);
    expect(loading.calls.allArgs().filter(([value]) => !value).length).toBe(1);
    expect(context.errors).toHaveBeenCalledTimes(1);
  }));

  it("reports a throwing validation listener only once and keeps the queued retry", fakeAsync(() => {
    loadItem()._aspect.deleteItem();
    const listener = jasmine.createSpy().and.throwError("validation listener");
    context.addOnSubmitError(listener, "bad");
    const failed = jasmine.createSpy();
    context.submitChanges().catch(failed);
    tick();
    const first = http.expectOne("/test/save/");
    const done = jasmine.createSpy();
    context.submitChanges().then(done, fail);
    first.flush({
      error: { name: "ValidationException", message: "Failed" },
      dbSets: [{ dbSetName: "Items", rows: [{ clientKey: "1", invalid: [{ fieldName: "", message: "Invalid" }] }] }]
    });
    tick();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledOnceWith(undefined);
    context.offOnSubmitError("bad");
    const next = http.expectOne("/test/save/");
    next.flush({ dbSets: next.request.body.dbSets });
    tick();
    expect(done).toHaveBeenCalledTimes(1);
  }));

  it("applies returned subsets after commit and before the submitted event", fakeAsync(() => {
    const item = loadItem();
    const set = item._aspect.dbSet;
    item._aspect.deleteItem();
    const events: string[] = [];
    const subset: ISubset = { dbSetName: "Items", rows: [], columns: [] };
    const refresh = spyOn(set, "refreshData").and.callFake(() => {
      expect(set.count).toBe(0);
      events.push("refresh");
    });
    context.addOnSubmitted(() => events.push("submitted"));
    context.submitChanges().then(() => events.push("resolved"), fail);
    tick();
    const save = http.expectOne("/test/save/");
    save.flush({ dbSets: save.request.body.dbSets, subsets: [subset] });
    tick();
    expect(refresh).toHaveBeenCalledOnceWith(subset);
    expect(events).toEqual(["refresh", "submitted", "resolved"]);
  }));

  function init() {
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }, metadata);
    tick();
  }

  it("aborts metadata before queued startup once and ignores a late response", fakeAsync(() => {
    const failed = jasmine.createSpy();
    const counts: number[] = [];
    context.objEvents.onProp("requestCount", () => counts.push(context.requestCount));
    const init = context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" });
    init.catch(failed);
    context.abortRequests("wrong operation", "Query");
    flushMicrotasks();
    expect(context.requestCount).toBe(1);
    context.abortRequests("first", "Init");
    context.abortRequests("second", "Init");
    expect(failed).not.toHaveBeenCalled();
    flushMicrotasks();
    expect(failed.calls.count()).toBe(1);
    expect(failed.calls.first().args[0] instanceof AbortError).toBeTrue();
    expect(failed.calls.first().args[0].reason).toBe("first");
    expect(counts).toEqual([1, 0]);
    tick();
    http.expectOne("/test/metadata/").flush(metadata);
    tick();
    expect(context.isInitialized).toBeFalse();
    expect(counts).toEqual([1, 0]);
  }));

  it("removes a request when synchronous HTTP setup throws", fakeAsync(() => {
    const error = new Error("setup");
    const client = TestBed.inject(HttpClient);
    spyOn(client, "get").and.throwError(error);
    const failed = jasmine.createSpy();
    context.initialize({ http: client, serviceUrl: "/test" }).catch(failed);
    tick();
    expect(failed).toHaveBeenCalledOnceWith(error);
    expect(context.isBusy).toBeFalse();
  }));

  it("keeps a completed response when abort races the cleanup microtask", fakeAsync(() => {
    init();
    const done = jasmine.createSpy();
    const result = context.serviceMethods.read();
    expect(result instanceof Promise).toBeTrue();
    result.then(value => value + 1).then(done);
    tick();
    http.expectOne("/test/invoke/").flush({ result: 4 });
    context.abortRequests();
    tick();
    expect(done).toHaveBeenCalledOnceWith(5);
    expect(context.errors).not.toHaveBeenCalled();
    expect(context.requestCount).toBe(0);
  }));

  it("tracks metadata and concurrent invocations through reverse completion", fakeAsync(() => {
    const events: string[] = [];
    context.objEvents.onProp("requestCount", () => events.push(String(context.requestCount)));
    context.objEvents.onProp("isBusy", () => events.push(String(context.isBusy)));
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" });
    tick();
    http.expectOne("/test/metadata/").flush(metadata);
    tick();
    context.serviceMethods.read().then(value => events.push("first" + value));
    context.serviceMethods.read().then(value => events.push("second" + value));
    tick();
    const [first, second] = http.match("/test/invoke/");
    second.flush({ result: 2 });
    tick();
    first.flush({ result: 1 });
    tick();
    expect(events).toEqual(["1", "true", "0", "false", "1", "true", "2", "1", "second2", "0", "false", "first1"]);
  }));

  for (const kind of ["empty", "service", "http", "abort"]) {
    it("reports an invocation failure once for " + kind, fakeAsync(() => {
      init();
      const failed = jasmine.createSpy();
      context.serviceMethods.read().catch(failed);
      tick();
      const request = http.expectOne("/test/invoke/");
      switch (kind) {
        case "abort":
          context.abortRequests();
          tick();
          request.flush({ result: 3 });
          break;
        case "empty": request.flush(null); break;
        case "http": request.flush({}, { status: 500, statusText: "Failed" }); break;
        default: request.flush({ error: { name: "Error", message: "Failed" } });
      }
      tick();
      expect(failed.calls.count()).toBe(1);
      expect(context.errors.calls.count()).toBe(1);
      expect(context.isBusy).toBeFalse();
    }));
  }

  it("shares queued submits and completes an empty submit without HTTP", fakeAsync(() => {
    init();
    const events: string[] = [];
    context.objEvents.onProp("isSubmiting", () => events.push(String(context.isSubmiting)));
    context.addOnSubmitted(() => events.push("submitted"));
    const pending = context.submitChanges();
    expect(pending instanceof Promise).toBeTrue();
    expect(context.submitChanges()).toBe(pending);
    pending.then(() => events.push("done"));
    tick();
    expect(events).toEqual(["true", "false", "submitted", "done"]);
  }));

  it("releases a cancelled shared save, removes handlers and allows retry", fakeAsync(() => {
    const item = loadItem();
    const removed = spyOn(context, "offOnSubmitError").and.callThrough();
    const saved = jasmine.createSpy();
    const failed = jasmine.createSpy();
    context.addOnSubmitted(saved);
    context.addOnSubmitting(args => { args.isCancelled = true; }, "cancel");
    const first = item._aspect.submitChanges();
    expect(context.submitChanges()).toBe(first);
    first.catch(failed);
    tick();
    expect(failed).toHaveBeenCalledOnceWith(jasmine.any(AbortError));
    expect(removed.calls.count()).toBe(1);
    expect(saved).not.toHaveBeenCalled();
    context.offOnSubmitting("cancel");
    expect(context.submitChanges()).not.toBe(first);
    tick();
    expect(saved.calls.count()).toBe(1);
  }));

  it("keeps changes when auto-submit is cancelled", fakeAsync(() => {
    const item = loadItem();
    const rollback = spyOn(context, "rejectChanges").and.callThrough();
    context.addOnSubmitting(args => { args.isCancelled = true; });
    item._aspect.dbSet.isSubmitOnDelete = true;
    item._aspect.deleteItem();
    tick();
    expect(rollback).not.toHaveBeenCalled();
    expect(context.isHasChanges).toBeTrue();
  }));

  it("preserves a queued retry when the running submit fails", fakeAsync(() => {
    const item = loadItem();
    item._aspect.deleteItem();
    const first = context.submitChanges();
    const failed = jasmine.createSpy();
    first.catch(failed);
    tick();
    const save = http.expectOne("/test/save/");
    const retry = context.submitChanges();
    const saved = jasmine.createSpy();
    retry.then(saved, fail);
    context.addOnSubmitError(() => {
      expect(context.submitChanges()).toBe(retry);
    });
    save.flush({}, { status: 500, statusText: "Failed" });
    tick();
    expect(failed.calls.count()).toBe(1);
    const next = http.expectOne("/test/save/");
    next.flush({ dbSets: next.request.body.dbSets });
    tick();
    expect(saved.calls.count()).toBe(1);
  }));

  it("releases the submit slot after a throwing listener", fakeAsync(() => {
    init();
    context.addOnSubmitting(() => { throw new Error("listener"); }, "bad");
    const failed = jasmine.createSpy();
    context.submitChanges().catch(failed);
    tick();
    expect(failed.calls.count()).toBe(1);
    context.offOnSubmitting("bad");
    const done = jasmine.createSpy();
    context.submitChanges().then(done, fail);
    tick();
    expect(done.calls.count()).toBe(1);
  }));

  for (const busy of [false, true]) {
    it("settles a queued save on disposal, busy=" + busy, fakeAsync(() => {
      init();
      const failed = jasmine.createSpy();
      if (busy) {
        context.serviceMethods.read().catch(() => undefined);
        tick();
      }
      context.submitChanges().catch(failed);
      if (busy) {
        tick();
        http.expectOne("/test/invoke/");
      }
      context.dispose();
      tick();
      expect(failed).toHaveBeenCalledOnceWith(jasmine.any(AbortError));
      expect(failed.calls.first().args[0].reason).toBe("Submit cancelled");
    }));
  }

  function loadItem() {
    init();
    const set = context.getDbSet("Items");
    const query = set.createQuery("list");
    const result = query.load();
    expect(result instanceof Promise).toBeTrue();
    tick();
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [{ k: "1", v: [] }],
      pageIndex: 0, pageCount: 1, totalCount: 1
    });
    tick();
    expect(set.isLoading).toBeFalse();
    return set.getItemByKey("1")!;
  }

  it("isolates reverse-order loads, selections and change journals", fakeAsync(() => {
    init();
    const root = context.getDbSet("Items");
    const open = (term: string) => {
      const q = root.createQuery<{term:string},{count:number}>("list");
      q.page = {offset:0};
      // @ts-expect-error a query extension is checked at compile time
      q.extensions = {term:42};
      q.extensions = {term};
      return q.openResult();
    };
    const a = open("a"), b = open("b");
    tick();
    const requests = http.match("/test/query/");
    expect(requests.map(r=>r.request.body.extensions.term)).toEqual(["a","b"]);
    for (const r of requests.reverse()) {
      r.flush({dbSetName:"Items",columns:[],rows:[{k:"1",v:[]},{k:"2",v:[]}],
        pageIndex:0,pageCount:1,totalCount:2,page:{next:"next"},extensions:{count:2}});
      tick();
    }
    expect(a.rows[0]).not.toBe(b.rows[0]);
    expect(root.items.length).toBe(0);
    a.selected = a.rows[1];
    b.selected = b.rows[0];
    expect(a.selected).toBe(a.rows[1]);
    a.set.deleteRow(a.rows[0]);
    b.set.deleteRow(b.rows[1]);
    const failed = jasmine.createSpy();
    const event = jasmine.createSpy();
    context.addOnSubmitError(args => {args.isHandled = true; event(args.error);}, "test");
    a.submit().catch(failed);
    tick();
    const save = http.expectOne("/test/save/");
    const changes = save.request.body.dbSets;
    expect(changes[0].rows.map((r:{clientKey:string})=>r.clientKey)).toEqual(["1"]);
    save.flush({dbSets:changes,error:{code:"RecordConflict",name:"Conflict",message:"stale"}});
    tick();
    expect(event).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledOnceWith(event.calls.first().args[0]);
    expect(failed.calls.first().args[0].code).toBe("RecordConflict");
    a.submit().catch(failed);
    tick();
    http.expectOne("/test/save/").flush("offline", { status: 503, statusText: "Unavailable" });
    tick();
    expect(event).toHaveBeenCalledTimes(2);
    expect(failed.calls.mostRecent().args[0].code).toBe("Transport");
    http.expectNone("/test/save/");
    a.rejectChanges();
    expect(b.set.isHasChanges).toBeTrue();
    const busy = jasmine.createSpy();
    b.set.objEvents.onProp("isBusy", busy);
    a.dispose();
    context.objEvents.raiseProp("isSubmiting");
    expect(busy).toHaveBeenCalledTimes(1);
    expect(b.rows[1]._aspect.isDeleted).toBeTrue();
    b.rejectChanges();
    expect(b.rows[1]._aspect.isDeleted).toBeFalse();
    b.dispose();
    context.dispose();
    tick();
  }));

  it("marks overlapping changes for review after a sibling save", fakeAsync(() => {
    init();
    const root = context.getDbSet("Items");
    const a = root.createQuery("list").openResult();
    const b = root.createQuery("list").openResult();
    tick();
    for (const request of http.match("/test/query/")) {
      request.flush({dbSetName:"Items", columns:[], rows:[{k:"1",v:[]}], totalCount: 1});
      tick();
    }
    a.set.deleteRow(a.rows[0]);
    b.set.deleteRow(b.rows[0]);
    a.submit();
    tick();
    const save = http.expectOne("/test/save/");
    save.flush({dbSets:save.request.body.dbSets});
    tick();
    expect(b.needsReview).toBeTrue();
    expect(b.set.isHasChanges).toBeTrue();
    b.rejectChanges();
    expect(b.needsReview).toBeFalse();
    context.dispose();
    tick();
  }));

  it("cancels the isolated HTTP request when disposed", fakeAsync(() => {
    init();
    const result = context.getDbSet("Items").createQuery("list").openResult();
    const rejected = jasmine.createSpy();
    result.ready.catch(rejected);
    tick();
    const pending = http.expectOne("/test/query/");
    result.dispose();
    tick();
    expect(pending.cancelled).toBeTrue();
    expect(rejected).toHaveBeenCalledOnceWith(jasmine.any(AbortError));
  }));

  for (const failure of ["service", "missing", "merge", "http"]) {
    it("rejects refresh once and clears flags after " + failure + " failure", fakeAsync(() => {
      const item = loadItem();
      const set = item._aspect.dbSet;
      const failed = jasmine.createSpy();
      if (failure === "merge") {
        spyOn(item._aspect, "_refreshValues").and.throwError("merge");
      }
      item._aspect.refresh().then(fail, failed);
      tick();
      expect(item._aspect.isRefreshing).toBeTrue();
      const req = http.expectOne("/test/refresh/");
      switch (failure) {
        case "service": req.flush({ error: { name: "Error", message: "Failed" } }); break;
        case "missing": req.flush({ rowInfo: null }); break;
        case "merge": req.flush({ rowInfo: { values: [] } }); break;
        case "http": req.flush({}, { status: 500, statusText: "Failed" }); break;
      }
      tick();
      expect(failed.calls.count()).toBe(1);
      expect(context.errors.calls.count()).toBe(1);
      expect(item._aspect.isRefreshing).toBeFalse();
      expect(set.isLoading).toBeFalse();
      expect(context.isBusy).toBeFalse();
    }));
  }

  it("removes both temporary handlers from a shared entity submission", fakeAsync(() => {
    const item = loadItem();
    const remove = spyOn(context, "offOnSubmitError").and.callThrough();
    const pending = item._aspect.submitChanges();
    expect(item._aspect.submitChanges()).toBe(pending);
    tick();
    expect(remove.calls.count()).toBe(2);
    expect(remove.calls.argsFor(0)[0]).not.toBe(remove.calls.argsFor(1)[0]);
  }));

  it("restores selection before the local sort promise continues", fakeAsync(() => {
    const item = loadItem();
    const set = item._aspect.dbSet;
    set.currentItem = item;
    const events: string[] = [];
    set.objEvents.onProp("isLoading", () => events.push(String(set.isLoading)));
    const sorted = set.sortLocal(["_key"], "ASC");
    sorted.then(() => {
      events.push("done");
      expect(set.currentItem).toBe(item);
    });
    tick();
    expect(events).toEqual(["true", "false", "done"]);
  }));

  it("reports a detached page failure once", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    const query = set.createQuery("list");
    query.isPagingEnabled = true;
    query.load();
    tick();
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [{ k: "1", v: [] }],
      pageIndex: 0, pageCount: 1, totalCount: 2
    });
    tick();
    set.pageIndex = 1;
    tick(400);
    http.expectOne("/test/query/").flush({}, { status: 500, statusText: "Failed" });
    tick();
    expect(context.errors.calls.count()).toBe(1);
    expect(set.isLoading).toBeFalse();
    expect(context.isBusy).toBeFalse();
  }));

  it("settles superseded loads and runs only the last replacement", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    set._getInternal().setIsLoading(true);
    const failed = jasmine.createSpy();
    const done = jasmine.createSpy();
    for (let i = 0; i < 3; i++) {
      set.createQuery("list").load().then(done, failed);
    }
    tick();
    set._getInternal().setIsLoading(false);
    tick();
    expect(failed.calls.count()).toBe(2);
    expect(failed.calls.allArgs().map(([error]) => error.reason)).toEqual(["Load cancelled", "Load cancelled"]);
    expect(set.isLoading).toBeTrue();
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [], pageIndex: 0, pageCount: 1, totalCount: 0
    });
    tick();
    expect(done.calls.count()).toBe(1);
    expect(set.isLoading).toBeFalse();
    expect(context.errors).not.toHaveBeenCalled();
  }));

  it("cancels older same-item refreshes and local sorts independently", fakeAsync(() => {
    const item = loadItem();
    const set = item._aspect.dbSet;
    set._getInternal().setIsLoading(true);
    const failed = jasmine.createSpy();
    const done = jasmine.createSpy();
    for (let i = 0; i < 2; i++) {
      item._aspect.refresh().then(done, failed);
      set.sortLocal(["_key"], "ASC").then(done, failed);
    }
    set._getInternal().setIsLoading(false);
    tick();
    http.expectOne("/test/refresh/").flush({ rowInfo: { values: [] } });
    tick();
    expect(failed.calls.count()).toBe(2);
    expect(failed.calls.allArgs().map(([error]) => error.reason).sort()).toEqual(["Refresh cancelled", "Sort cancelled"]);
    expect(done.calls.count()).toBe(2);
    expect(set.isBusy).toBeFalse();
  }));

  it("settles waiting loads, sorts and refreshes on set teardown", fakeAsync(() => {
    const item = loadItem();
    const set = item._aspect.dbSet;
    set._getInternal().setIsLoading(true);
    const failed = jasmine.createSpy();
    set.createQuery("list").load().catch(failed);
    set.sortLocal(["_key"], "ASC").catch(failed);
    item._aspect.refresh().catch(failed);
    context.dispose();
    tick();
    expect(failed.calls.count()).toBe(3);
    expect(failed.calls.allArgs().map(([error]) => error.reason).sort()).toEqual([
      "Load cancelled", "Refresh cancelled", "Sort cancelled"
    ]);
  }));

  it("supersedes only a refresh belonging to the reloaded set", fakeAsync(() => {
    const other = { ...metadata.dbSets[0], dbSetName: "Other" };
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" },
      { ...metadata, dbSets: [...metadata.dbSets, other] });
    tick();
    function load(name: string) {
      const set = context.getDbSet(name);
      set.createQuery("list").load();
      tick();
      http.expectOne("/test/query/").flush({
        dbSetName: name, columns: [], rows: [{ k: "1", v: [] }], pageIndex: 0, pageCount: 1, totalCount: 1
      });
      tick();
      return set;
    }
    const first = load("Items");
    const second = load("Other");
    const failed = jasmine.createSpy();
    const done = jasmine.createSpy();
    first.getItemByKey("1")!._aspect.refresh().then(fail, failed);
    second.getItemByKey("1")!._aspect.refresh().then(done, fail);
    tick();
    const stale = http.expectOne(r => r.body.dbSetName === "Items");
    const active = http.expectOne(r => r.body.dbSetName === "Other");
    first.createQuery("list").load();
    tick();
    expect(failed.calls.count()).toBe(1);
    expect(second.isLoading).toBeTrue();
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [{ k: "2", v: [] }], pageIndex: 0, pageCount: 1, totalCount: 1
    });
    tick();
    stale.flush({ rowInfo: null });
    active.flush({ rowInfo: { values: [] } });
    tick();
    expect(done.calls.count()).toBe(1);
    expect(first.getItemByKey("2")).toBeTruthy();
    expect(context.isBusy).toBeFalse();
    expect(context.errors).not.toHaveBeenCalled();
  }));

  it("reuses unchanged pages but reloads after a size or paging change", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    const query = set.createQuery("list");
    query.isPagingEnabled = true;
    query.loadPageCount = 2;
    query.isClearCacheOnEveryLoad = false;
    function page(size: number, index: number, start: number) {
      query.pageSize = size;
      query.pageIndex = index;
      query.load();
      tick();
      const request = http.expectOne("/test/query/");
      expect(request.request.body).toEqual(jasmine.objectContaining({ pageIndex: start, pageSize: size, pageCount: 2 }));
      const rows = Array.from({ length: 2 * size }, (_, i) => ({ k: String(start * size + i + 1), v: [] }));
      request.flush({ dbSetName: "Items", columns: [], rows, pageIndex: start, pageCount: 2, totalCount: 10 });
      tick();
      expect(set.items.map(item => item._key)).toEqual(rows.slice((index - start) * size, (index - start + 1) * size).map(r => r.k));
    }
    page(1, 0, 0);
    page(2, 0, 0);
    query.pageSize = 2;
    query.pageIndex = 1;
    query.load();
    tick();
    http.expectNone("/test/query/");
    expect(set.items.map(item => item._key)).toEqual(["3", "4"]);
    page(1, 1, 1);
    query.isPagingEnabled = false;
    expect(query.isCacheValid).toBeFalse();
  }));

  for (const dataType of ["String", "Integer"] as const) {
    it("round trips " + dataType + " enum values through query and save", fakeAsync(() => {
      const field = (fieldName: string, isNullable: boolean): IFieldInfo => ({
        fieldName, fieldType: "None", dataType, isPrimaryKey: 0, isNullable,
        isReadOnly: false, isAutoGenerated: false, isNeedOriginal: true, maxLength: 0,
        dateConversion: "None", allowClientDefault: false, dependentOn: null, nested: null
      });
      context = new TestContext();
      context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }, {
        ...metadata, dbSets: [{ ...metadata.dbSets[0], fieldInfos: [
          { ...field("id", false), dataType: "Integer", isPrimaryKey: 1 },
          field("mode", false), field("optional", true)
        ] }]
      });
      tick();
      const set = context.getDbSet("Items");
      const modes = dataType === "String" ? ["None", "UseOnlyFirstN", "ExcludeFirstN", "None"] : [0, 1, 2, 0];
      let stored = String(modes[0]);
      let optional: string | null = stored;
      const load = () => {
        set.createQuery("list").load().catch(fail);
        tick();
        http.expectOne("/test/query/").flush({
          dbSetName: "Items", columns: ["id", "mode", "optional"].map(name => ({ name, nested: null })),
          rows: [{ k: "1", v: ["1", stored, optional] }], pageIndex: 0, pageCount: 1, totalCount: 1
        });
        tick();
        return set.getItemByKey("1")!;
      };
      let item = load();
      expect(Reflect.get(item, "mode")).toBe(modes[0]);
      Reflect.set(item, "mode", modes[1]);
      item._aspect.cancelEdit();
      expect(Reflect.get(item, "mode")).toBe(modes[0]);
      for (const next of modes.slice(1)) {
        Reflect.set(item, "mode", next);
        Reflect.set(item, "optional", null);
        item._aspect.endEdit();
        context.submitChanges().catch(fail);
        tick();
        const save = http.expectOne("/test/save/");
        const body: IChangeRequest = save.request.body;
        const values = body.dbSets[0].rows[0].values;
        const mode = values.find(value => value.fieldName === "mode")!;
        expect(mode.orig).toBe(stored);
        expect(mode.val).toBe(String(next));
        stored = mode.val;
        if (optional !== null) {
          const cleared = values.find(value => value.fieldName === "optional")!;
          expect(cleared.orig).toBe(optional);
          expect(cleared.val).toBeNull();
          optional = cleared.val;
        }
        save.flush({ dbSets: body.dbSets });
        tick();
        item = load();
        expect(Reflect.get(item, "mode")).toBe(next);
        expect(Reflect.get(item, "optional")).toBeNull();
      }
    }));
  }

  function dynamicSets() {
    const field = (fieldName: string, fieldType: IFieldInfo["fieldType"] = "None"): IFieldInfo => ({
      fieldName, fieldType, dataType: "String", isPrimaryKey: 0, isNullable: true,
      isReadOnly: false, isAutoGenerated: false, isNeedOriginal: false, maxLength: 0,
      dateConversion: "None", allowClientDefault: false, dependentOn: null, nested: null
    });
    context = new TestContext();
    context.initialize({ http: TestBed.inject(HttpClient), serviceUrl: "/test" }, {
      ...metadata,
      dbSets: [
        { ...metadata.dbSets[0], fieldInfos: [
          field("name"), field("parentId"), field("label", "Calculated"),
          field("parent", "Navigation"), { ...field("code"), isReadOnly: true }
        ] },
        { ...metadata.dbSets[0], dbSetName: "Parents", fieldInfos: [
          { ...field("id"), isPrimaryKey: 1 }, field("children", "Navigation")
        ] }
      ],
      associations: [{
        name: "family", childDbSetName: "Items", parentDbSetName: "Parents",
        childToParentName: "parent", parentToChildrenName: "children", onDeleteAction: "NoAction",
        fieldRels: [{ childField: "parentId", parentField: "id" }]
      }]
    });
    tick();
    return { items: context.getDbSet("Items"), parents: context.getDbSet("Parents") };
  }

  it("shares fallback descriptors only within a set and keeps instance state separate", fakeAsync(() => {
    const { items, parents } = dynamicSets();
    const aspect = jasmine.createSpyObj<EntityAspect>("aspect", ["dispose"], { key: "one" });
    const item = items.itemFactory(aspect);
    const other = items.itemFactory(jasmine.createSpyObj<EntityAspect>("other", ["dispose"]));
    const parent = parents.itemFactory(jasmine.createSpyObj<EntityAspect>("parent", ["dispose"]));
    const proto = Object.getPrototypeOf(item);
    expect(Object.getPrototypeOf(other)).toBe(proto);
    expect(Object.getPrototypeOf(parent)).not.toBe(proto);
    expect(item._aspect).toBe(aspect);
    expect(other._aspect).not.toBe(aspect);
    expect(item.objEvents).not.toBe(other.objEvents);
    expect(item.isHasProp("name")).toBeTrue();
    expect(parent.isHasProp("name")).toBeFalse();
    expect(item.isHasProp("children")).toBeFalse();
    expect(Object.isSealed(item)).toBeTrue();
    expect(Reflect.get(item, OBJ_SIGNATURE)).toBeTrue();
    expect(SysUtils.isBaseObj(item)).toBeTrue();
    expect(proto._typename).toBe("ItemsEntity");
    expect(String(item)).toBe("ItemsEntity");
    expect(String(parent)).toBe("ParentsEntity");
    for (const name of ["name", "parentId", "label", "parent", "code", "_aspect", "_key"]) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, name)!;
      expect(descriptor.enumerable).toBe(!name.startsWith("_"));
      expect(descriptor.configurable).toBeFalse();
      expect(descriptor.get).toBeDefined();
      expect(Object.keys(item)).not.toContain(name);
    }
    expect(Reflect.set(parent, "children", [])).toBeFalse();
  }));

  it("resolves lazy endpoints only for persisted parents and deduplicates loads", fakeAsync(() => {
    const { parents } = dynamicSets();
    Object.assign(context.metadata!.associations[0],{childQuery:"list",targetSet:"Items",direction:"outgoing"});
    const open = (parent?: ReturnType<typeof parents.addNew>) =>
      context.openChildren("family",parent,q => {q.extensions={parent:parent?._key};});
    expect(open()).toBeUndefined();
    const fresh = parents.addNew();
    expect(open(fresh)).toBeUndefined();
    parents.rejectChanges();
    tick();
    http.expectNone("/test/query/");
    const result = parents.createQuery("list").openResult();
    tick();
    http.expectOne("/test/query/").flush({dbSetName:"Parents",columns:[],rows:[{k:"1",v:[]}],
      pageIndex:0,pageCount:1,totalCount:2});
    tick();
    const parent = result.rows[0];
    const first = open(parent)!;
    expect(open(parent)).toBe(first);
    tick();
    const request = http.expectOne("/test/query/");
    expect(request.request.body.extensions.parent).toBe("1");
    request.flush({dbSetName:"Items",columns:[],rows:[],pageIndex:0,pageCount:1,totalCount:0});
    tick();
    result.set.deleteRow(parent);
    expect(open(parent)).toBeUndefined();
    context.dispose();
    expect(first.disposed).toBeTrue();
    expect(result.disposed).toBeTrue();
  }));

  it("keeps dynamic defaults and mutable field state local to each result", fakeAsync(() => {
    const { items } = dynamicSets();
    const state = items.getFieldInfo("code");
    const isolated = items._resultSet();
    expect(isolated.getFieldInfo("code")).not.toBe(state);
    expect(() => isolated.createWithDefaults({code:"forbidden"})).toThrow();
    isolated.getFieldInfo("code").allowClientDefault = true;
    const item = isolated.createWithDefaults({code:"a"});
    expect(item._aspect._getFieldVal("code")).toBe("a");
    expect(state.allowClientDefault).toBeFalse();
    isolated.cancelRow(item);
    isolated.dispose();
    context.dispose();
    tick();
  }));

  it("delegates fallback fields and the current key to the supplied aspect", fakeAsync(() => {
    const { items } = dynamicSets();
    const aspect = jasmine.createSpyObj<EntityAspect>("aspect", [
      "_getFieldVal", "_setFieldVal", "_getCalcFieldVal", "_getNavFieldVal", "_setNavFieldVal"
    ]);
    let key = "temporary";
    Object.defineProperty(aspect, "key", { get: () => key });
    const item = items.itemFactory(aspect);
    expect(item._key).toBe("temporary");
    key = "saved";
    expect(item._key).toBe("saved");
    aspect._getFieldVal.and.returnValues("before", "after");
    expect(Reflect.get(item, "name")).toBe("before");
    expect(Reflect.set(item, "name", "after")).toBeTrue();
    expect(aspect._setFieldVal).toHaveBeenCalledOnceWith("name", "after");
    expect(Reflect.get(item, "name")).toBe("after");
    expect(aspect._getFieldVal).toHaveBeenCalledWith("name");
    aspect._getCalcFieldVal.and.returnValue("computed");
    expect(Reflect.get(item, "label")).toBe("computed");
    expect(aspect._getCalcFieldVal).toHaveBeenCalledOnceWith("label");
    const parent = {};
    aspect._getNavFieldVal.and.returnValue(parent);
    expect(Reflect.get(item, "parent")).toBe(parent);
    expect(aspect._getNavFieldVal).toHaveBeenCalledOnceWith("parent");
    expect(Reflect.set(item, "parent", parent)).toBeTrue();
    expect(aspect._setNavFieldVal).toHaveBeenCalledOnceWith("parent", parent);
    expect(Reflect.set(item, "label", "ignored")).toBeFalse();
    expect(Reflect.set(item, "code", "ignored")).toBeFalse();
  }));

  it("finishes fallback cleanup after a reentrant aspect throws", fakeAsync(() => {
    context = new TestContext();
    const item = loadItem();
    const events = item.objEvents;
    const off = spyOn(events, "off").and.callThrough();
    const order: string[] = [];
    events.addOnDisposed(() => order.push("entity"));
    const failure = new Error("aspect disposal");
    spyOn(item._aspect, "dispose").and.callFake(() => {
      expect(item.getIsStateDirty()).toBeTrue();
      expect(item.getIsDisposed()).toBeFalse();
      order.push("aspect");
      item.dispose();
      throw failure;
    });
    expect(() => item.dispose()).toThrow(failure);
    item.dispose();
    expect(order).toEqual(["aspect", "entity"]);
    expect(off).toHaveBeenCalledTimes(1);
    expect(item.objEvents).not.toBe(events);
    expect(item.getIsDisposed()).toBeTrue();
  }));

  it("skips an aspect that is already disposing", fakeAsync(() => {
    context = new TestContext();
    const item = loadItem();
    spyOn(item._aspect, "getIsStateDirty").and.returnValue(true);
    const dispose = spyOn(item._aspect, "dispose");
    item.dispose();
    expect(dispose).not.toHaveBeenCalled();
    expect(item.getIsDisposed()).toBeTrue();
  }));

  for (const action of ["direct", "delete", "teardown"]) {
    it("disposes fallback entities once on " + action, fakeAsync(() => {
      context = new TestContext();
      const item = loadItem();
      const disposed = jasmine.createSpy();
      item.objEvents.addOnDisposed(() => {
        disposed();
        item.dispose();
      });
      if (action === "delete") {
        item._aspect.deleteItem();
        const saved = jasmine.createSpy();
        context.submitChanges().then(saved, fail);
        tick();
        const save = http.expectOne("/test/save/");
        save.flush({ dbSets: save.request.body.dbSets });
        tick();
        expect(saved.calls.count()).toBe(1);
      } else if (action === "teardown") {
        context.dispose();
        tick();
      } else {
        item.dispose();
      }
      expect(item.getIsDisposed()).toBeTrue();
      expect(item._aspect.getIsDisposed()).toBeTrue();
      item.dispose();
      expect(disposed.calls.count()).toBe(1);
    }));
  }

  it("uses the second cached page and restores the original query after append", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    const query = set.createQuery("list");
    query.isPagingEnabled = true;
    query.isClearCacheOnEveryLoad = false;
    query.loadPageCount = 2;
    query.load();
    tick();
    const request = http.expectOne("/test/query/");
    expect(request.request.body.pageCount).toBe(2);
    request.flush({
      dbSetName: "Items", columns: [], rows: [{ k: "1", v: [] }, { k: "2", v: [] }],
      pageIndex: 0, pageCount: 2, totalCount: 2
    });
    tick();
    query.pageIndex = 1;
    query.load();
    tick();
    http.expectNone("/test/query/");
    expect(set.getItemByKey("2")).toBeTruthy();
    const append = set.createQuery("list");
    append.isForAppend = true;
    append.load();
    tick();
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [], pageIndex: 1, pageCount: 1, totalCount: 2
    });
    tick();
    expect(set.query).toBe(query);
    expect(append.getIsDisposed()).toBeTrue();
    expect(set.isLoading).toBeFalse();
  }));

  it("aborts a superseded query and ignores its late response", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    const failed = jasmine.createSpy();
    set.createQuery("list").load().catch(failed);
    tick();
    const previous = http.expectOne("/test/query/");
    set.createQuery("list").load();
    tick();
    expect(failed.calls.count()).toBe(1);
    previous.flush(null);
    http.expectOne("/test/query/").flush({
      dbSetName: "Items", columns: [], rows: [], pageIndex: 0, pageCount: 1, totalCount: 0
    });
    tick();
    expect(context.requestCount).toBe(0);
    expect(set.isLoading).toBeFalse();
  }));

  it("checks disposal before starting a delayed invoke", fakeAsync(() => {
    init();
    const failed = jasmine.createSpy();
    context.serviceMethods.read().catch(failed);
    context.dispose();
    tick();
    expect(failed.calls.count()).toBe(1);
  }));

  it("clears a DbSet once when disposing it", fakeAsync(() => {
    const item = loadItem();
    const set = item._aspect.dbSet;
    const clearing = jasmine.createSpy();
    set.addOnClearing(clearing);
    set.dispose();
    tick();
    expect(clearing).toHaveBeenCalledTimes(1);
    expect(item.getIsDisposed()).toBeTrue();
  }));

  it("checks a server key before accepting an insert and clears errors on success", fakeAsync(() => {
    const existing = loadItem();
    const set = context.getDbSet("Items");
    const added = set.addNew()!;
    set.endEdit();
    const clientKey = added._key;
    const commit = (serverKey: string) => set._getInternal().commitChanges([{
      clientKey, serverKey, changeType: "Added", values: [], error: null
    }]);
    expect(() => commit(existing._key)).toThrow();
    expect(added._aspect.status).toBe("Added");
    expect(added._key).toBe(clientKey);
    expect(set.getItemByKey(existing._key)).toBe(existing);
    set.errors.addError(added, null, ["old"]);
    commit("saved");
    expect(set.getItemByKey(clientKey)).toBeUndefined();
    expect(set.getItemByKey("saved")).toBe(added);
    expect(set.getItemsWithErrors()).toEqual([]);
    tick();
  }));

  it("rejects refresh of a new item without sending HTTP", fakeAsync(() => {
    init();
    const item = context.getDbSet("Items").addNew();
    const failed = jasmine.createSpy();
    item!._aspect.refresh().catch(failed);
    tick();
    expect(failed).toHaveBeenCalledOnceWith(undefined);
    expect(item!._aspect.isRefreshing).toBeFalse();
    expect(context.isBusy).toBeFalse();
  }));

  it("refreshes the same item and clears flags after HTTP failure", fakeAsync(() => {
    const item = loadItem();
    const done = jasmine.createSpy();
    item._aspect.refresh().then(done);
    tick();
    http.expectOne("/test/refresh/").flush({ rowInfo: { values: [] } });
    tick();
    expect(done).toHaveBeenCalledOnceWith(item);
    expect(context.errors).not.toHaveBeenCalled();
    const failed = jasmine.createSpy();
    item._aspect.refresh().catch(failed);
    tick();
    http.expectOne("/test/refresh/").flush({}, { status: 500, statusText: "Failed" });
    tick();
    expect(failed).toHaveBeenCalledOnceWith(undefined);
    expect(item._aspect.isRefreshing).toBeFalse();
    expect(item._aspect.dbSet.isLoading).toBeFalse();
  }));

  for (const outcome of ["disabled", "success", "failure"]) {
    it("handles automatic delete submission on " + outcome, fakeAsync(() => {
      const item = loadItem();
      const rollback = spyOn(context, "rejectChanges").and.callThrough();
      item._aspect.dbSet.isSubmitOnDelete = outcome !== "disabled";
      item._aspect.deleteItem();
      tick();
      if (outcome !== "disabled") {
        const save = http.expectOne("/test/save/");
        if (outcome === "failure") {
          save.flush({}, { status: 500, statusText: "Failed" });
        } else {
          save.flush({ dbSets: save.request.body.dbSets, subsets: [] });
        }
        tick();
      }
      if (outcome === "success") {
        expect(context.errors.calls.allArgs()).toEqual([]);
      }
      expect(rollback).not.toHaveBeenCalled();
      if (outcome === "failure") {
        expect(item._aspect.status).toBe("None");
        expect(context.isHasChanges).toBeFalse();
      }
      expect(context.isBusy).toBeFalse();
    }));
  }

  it("handles validation for one submission and permits a queued retry", fakeAsync(() => {
    const item = loadItem();
    item._aspect.deleteItem();
    const remove = spyOn(context, "offOnSubmitError").and.callThrough();
    const failed = jasmine.createSpy();
    const first = item._aspect.submitChanges();
    first.catch(failed);
    tick();
    const save = http.expectOne("/test/save/");
    const retry = context.submitChanges();
    expect(retry).not.toBe(first);
    tick();
    http.expectNone("/test/save/");
    save.flush({
      error: { name: "ValidationException", message: "Failed" },
      dbSets: [{ dbSetName: "Items", rows: [{ clientKey: "1", invalid: [{ fieldName: "", message: "Invalid" }] }] }]
    });
    tick();
    expect(failed).toHaveBeenCalledOnceWith(undefined);
    expect(remove.calls.count()).toBe(1);
    expect(context.errors).not.toHaveBeenCalled();
    const second = http.expectOne("/test/save/");
    const done = jasmine.createSpy();
    retry.then(done);
    second.flush({ dbSets: second.request.body.dbSets });
    tick();
    expect(done).toHaveBeenCalledTimes(1);
    expect(context.isBusy).toBeFalse();
  }));

  it("clears loading on query failure and preserves reasonless rejection", fakeAsync(() => {
    init();
    const set = context.getDbSet("Items");
    const failed = jasmine.createSpy();
    set.createQuery("list").load().catch(failed);
    tick();
    expect(set.isLoading).toBeTrue();
    http.expectOne("/test/query/").flush({}, { status: 500, statusText: "Failed" });
    tick();
    expect(set.isLoading).toBeFalse();
    expect(failed).toHaveBeenCalledOnceWith(undefined);
    expect(context.errors.calls.count()).toBe(1);
  }));
});
