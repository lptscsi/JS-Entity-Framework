import { fakeAsync, flushMicrotasks, tick } from "@angular/core/testing";
import { Debounce } from "../../jriapp_shared";
import { AsyncUtils } from "./asyncutils";
import { ERROR } from "./error";

describe("JRIApp continuations", () => {
  it("defers the first factory, waits for each result and concatenates arrays", fakeAsync(() => {
    let finish!: (values: number[]) => void;
    const first = new Promise<number[]>(resolve => { finish = resolve; });
    const calls: number[] = [];
    const result = AsyncUtils.promiseSerial([
      () => { calls.push(1); return first; },
      () => { calls.push(2); return Promise.resolve([3]); }
    ]);
    const done = jasmine.createSpy();
    result.then(done);
    expect(calls).toEqual([]);
    tick();
    expect(calls).toEqual([1]);
    finish([1, 2]);
    tick();
    expect(calls).toEqual([1, 2]);
    expect(done).toHaveBeenCalledOnceWith([1, 2, 3]);
    expect(result instanceof Promise).toBeTrue();
  }));

  it("handles empty input and stops at a throw or rejection", fakeAsync(() => {
    const done = jasmine.createSpy();
    const skipped = jasmine.createSpy();
    const failed = jasmine.createSpy();
    AsyncUtils.promiseSerial([]).then(done);
    AsyncUtils.promiseSerial([() => { throw 1; }, skipped]).catch(failed);
    AsyncUtils.promiseSerial([() => Promise.reject(2), skipped]).catch(failed);
    tick();
    expect(done).toHaveBeenCalledOnceWith([]);
    expect(failed.calls.allArgs()).toEqual([[1], [2]]);
    expect(skipped).not.toHaveBeenCalled();
  }));

  it("keeps timer boundaries and adopts returned promises", fakeAsync(() => {
    const done = jasmine.createSpy();
    const failed = jasmine.createSpy();
    AsyncUtils.delay(() => Promise.resolve(3), 5).then(done);
    AsyncUtils.delay(() => { throw new Error("failed"); }).catch(failed);
    flushMicrotasks();
    expect(done).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
    tick();
    expect(failed.calls.count()).toBe(1);
    expect(done).not.toHaveBeenCalled();
    tick(5);
    expect(done).toHaveBeenCalledOnceWith(3);
  }));

  it("parses JSON asynchronously and rejects malformed JSON", fakeAsync(() => {
    const done = jasmine.createSpy();
    const failed = jasmine.createSpy();
    AsyncUtils.parseJSON<number>("42").then(done);
    AsyncUtils.parseJSON("{").catch(failed);
    tick();
    expect(done).toHaveBeenCalledOnceWith(42);
    expect(failed).toHaveBeenCalledWith(jasmine.any(SyntaxError));
  }));

  it("uses native aggregation and race with values and promises", async () => {
    const values = [1, AsyncUtils.resolve(2)];
    expect(await AsyncUtils.whenAll(values)).toEqual([1, 2]);
    expect(await AsyncUtils.race(values)).toBe(1);
    await expectAsync(AsyncUtils.reject("failed")).toBeRejectedWith("failed");
  });

  it("observes an already rejected promise and reports a cleanup error once", fakeAsync(() => {
    const report = spyOn(ERROR, "handleError").and.returnValue(true);
    const promise = Promise.reject("reason");
    const failed = jasmine.createSpy();
    void AsyncUtils.onSettled(promise, () => { throw new Error("cleanup"); });
    promise.catch(failed);
    tick();
    expect(failed).toHaveBeenCalledOnceWith("reason");
    expect(report.calls.count()).toBe(1);
  }));

  it("shares the timer promise and supports reentrant work and cancellation", fakeAsync(() => {
    const queue = new Debounce(5);
    const skipped = jasmine.createSpy();
    const done = jasmine.createSpy();
    const first = queue.enque(skipped);
    expect(queue.enque(() => {
      queue.enque(() => Promise.resolve(2)).then(done);
      return 1;
    })).toBe(first);
    first.then(done);
    tick(10);
    expect(done.calls.allArgs()).toEqual([[1], [2]]);
    queue.enque(skipped).then(done);
    queue.cancel();
    queue.dispose();
    queue.enque(skipped).then(done);
    tick(5);
    expect(done.calls.count()).toBe(4);
    expect(skipped).not.toHaveBeenCalled();
  }));

  it("reports each timer failure once and rejects the caller", fakeAsync(() => {
    const report = spyOn(ERROR, "handleError").and.returnValue(true);
    const failed = jasmine.createSpy();
    const queue = new Debounce();
    queue.enque(() => { throw 1; }).catch(failed);
    tick();
    queue.enque(() => Promise.reject(2)).catch(failed);
    tick();
    expect(failed.calls.allArgs()).toEqual([[1], [2]]);
    expect(report.calls.count()).toBe(2);
  }));
});
