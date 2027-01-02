import { ChangeLine, execute, typed } from './batch.component';

describe('Archive batch',()=>{
  const make=(count:number):ChangeLine[]=>Array.from({length:count},(_,i)=>({id:String(i),values:{}}));
  for(const n of [0,1,20,21]){
    it('submits only '+n+' explicit rows',async()=>{
      const calls:number[]=[];
      await execute(make(n),20,async part=>{calls.push(part.length);});
      expect(calls).toEqual(n===0?[]:n===21?[20,1]:[n]);
    });
  }
  it('does not replay a committed or uncertain batch',async()=>{
    const lines=make(42);
    const persisted=new Set<string>();
    await expectAsync(execute(lines,20,async part=>{
      part.forEach(row=>persisted.add(row.id));
      if(persisted.size===40)throw Error('response lost');
    })).toBeRejected();
    expect(lines[19].state).toBe('Committed');
    expect(lines[20].state).toContain('unconfirmed');
    expect(lines[40].state).toBeUndefined();
    await execute(lines,20,async part=>expect(part.map(r=>r.id)).toEqual(['40','41']));
  });
  it('validates preview values',()=>{
    expect(()=>typed({dataType:'Date'} as any,'2027-02-29')).toThrow();
    expect(typed({dataType:'Bool'} as any,'false')).toBeFalse();
    expect(()=>typed({dataType:'Integer'} as any,'1.2')).toThrow();
  });
});
