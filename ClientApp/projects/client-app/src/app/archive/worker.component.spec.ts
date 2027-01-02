import { WorkerComponent, WorkerRow } from './worker.component';

describe('Projection dashboard',()=>{
  it('distinguishes stale work from waiting',()=>{
    const worker=new WorkerComponent(null!);
    for(const stage of ['Idle','Paused','Failed','Ready','Scanning','Indexing']){
      expect(worker.stale({stage,heartbeat:new Date(0).toISOString()} as WorkerRow))
        .toBe(['Scanning','Indexing'].includes(stage));
    }
  });
  it('shows unavailable without presenting old diagnostics',async()=>{
    const worker=new WorkerComponent({get:()=>Promise.reject()} as any);
    await worker.load();
    expect(worker.error).toContain('unavailable');
    expect(worker.info).toBeUndefined();
    worker.ngOnDestroy();
  });
  it('avoids overlap and stops after closing',async()=>{
    const get=jasmine.createSpy().and.resolveTo({});
    const worker=new WorkerComponent({get} as any);
    await Promise.all([worker.load(),worker.load()]);
    worker.ngOnDestroy();
    await worker.load();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
