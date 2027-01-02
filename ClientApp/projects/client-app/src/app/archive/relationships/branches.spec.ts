import { Branches } from './branches';
import { Level } from '../archive.service';

describe('Archive branch ownership',()=>{
  const level:Level={section:{set:'Entity1',label:'',icon:''},label:'',search:''};
  it('isolates navigation, generation and metadata across reverse completions',async()=>{
    const pending:Array<(p:any)=>void>=[];
    const store={workspaceKey:['one'],request:()=>new Promise(resolve=>pending.push(resolve))};
    const pool=new Branches(store as any);
    const a=pool.acquire(level);
    store.workspaceKey=['two'];
    const b=pool.acquire(level);
    const c=pool.acquire({...level,info:{generation: 2,related:[],unresolved:false}});
    const complete=(index:number)=>pending[index]({ctx:{dispose:()=>{}},info:{generation:index}});
    complete(2);complete(1);complete(0);
    expect((await c.ready).info.generation).toBe(2);
    expect((await b.ready).info.generation).toBe(1);
    expect((await a.ready).info.generation).toBe(0);
    pool.clear();
  });
  it('coalesces reads, aborts on last release and disposes a late response',async()=>{
    let complete!:(page:unknown)=>void;
    const request=jasmine.createSpy().and.returnValue(new Promise(resolve=>complete=resolve));
    const pool=new Branches({request} as any);
    const a=pool.acquire(level),b=pool.acquire(level);
    expect(request).toHaveBeenCalledTimes(1);
    a.release();a.release();
    const signal=request.calls.first().args[3];
    expect(signal.aborted).toBeFalse();
    b.release();
    expect(signal.aborted).toBeTrue();
    const dispose=jasmine.createSpy();
    complete({ctx:{dispose}});
    await expectAsync(a.ready).toBeRejected();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(pool.size).toBe(0);
  });
  it('pins active pages and evicts only released clean pages',async()=>{
    const dispose=jasmine.createSpy();
    const pool=new Branches({request:async()=>({ctx:{dispose},set:{isHasChanges:false}})} as any);
    const leases=Array.from({length:20},(_,i)=>pool.acquire({...level,search:String(i)}));
    await Promise.all(leases.map(l=>l.ready));
    expect(()=>pool.acquire(level)).toThrow();
    leases[3].release();
    await pool.acquire(level).ready;
    expect(dispose).toHaveBeenCalledTimes(1);
    pool.clear();
    expect(dispose).toHaveBeenCalledTimes(21);
  });
});
