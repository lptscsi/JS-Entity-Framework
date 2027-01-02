import { HttpClient, HttpResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { ArchiveInspector } from './archive-inspector';
import { ArchiveService } from './archive.service';

describe('Archive inspector',()=>{
  it('limits captured changes and redacts private fields',()=>{
    const trace=new ArchiveInspector();
    trace.active=true;
    for(let i=0;i<110;i++)trace.capture('Entity3',{}, {Title:String(i),token:'private',fileBytes:'private'});
    expect(trace.events.length).toBe(100);
    expect(trace.events[0].values?.['Title']).toEqual([undefined,'109']);
    expect(JSON.stringify(trace.events)).not.toContain('private');
  });
  it('does not add subscriptions, replay requests or retain stale responses',()=>{
    const events=new Subject<HttpResponse<unknown>>();
    const send=jasmine.createSpy('send').and.returnValue(events);
    const store=new ArchiveService({request:send} as unknown as HttpClient);
    const trace=store.inspector;
    trace.active=true;
    const client=trace.wrap({request:send} as unknown as HttpClient);
    const sub=client.get('/api/archive/1/metadata').subscribe();
    expect(send).toHaveBeenCalledTimes(1);
    expect(events.observers.length).toBe(1);
    trace.clear();
    events.next(new HttpResponse({status:200}));
    expect(trace.events).toEqual([]);
    sub.unsubscribe();
    store.ngOnDestroy();
    expect(events.observers.length).toBe(0);
    expect(trace.active).toBeFalse();
  });
});
