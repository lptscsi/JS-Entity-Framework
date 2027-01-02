import { HttpClient, HttpResponse } from '@angular/common/http';
import { tap } from 'rxjs/operators';

export interface Trace {
  kind:string;
  set?:string;
  ms?:number;
  status?:number;
  size?:number;
  rows?:number;
  fields?:string[];
  values?:Record<string,unknown>;
}

export class ArchiveInspector {
  active=false;
  readonly events: Trace[]=[];
  readonly tabs=['Metadata','DbSets','Changes','Queries','Associations','Events','Timing'];
  tab='Events';
  private epoch=0;
  clear() {
    this.epoch++;
    this.events.length=0;
  }
  record(event:Trace) {
    if(!this.active)return;
    this.events.unshift(event);
    if(this.events.length>100)this.events.pop();
  }
  capture(set:string, original:Record<string,unknown>, current:Record<string,unknown>) {
    if(!this.active)return;
    const values:Record<string,unknown>={};
    const scalar=(v:unknown)=>typeof v==='string'?v.slice(0,256):typeof v==='object' && v!=null?'[complex]':v;
    for(const key of Object.keys(current).slice(0,40)){
      if(!/token|password|secret|file|bytes|header/i.test(key))
        values[key]=[scalar(original?.[key]),scalar(current[key])];
    }
    this.record({kind:'Draft',set,values});
  }
  wrap(client:HttpClient,persona?:string) {
    return new HttpClient({handle:request=>{
      const started=performance.now();
      const epoch=this.epoch;
      const req=persona ? request.clone({setHeaders:{'X-Archive-Persona':persona}}) : request;
      if(!this.active)return client.request(req);
      const path=req.url.split('?')[0].split('/').filter(Boolean);
      const kind=path.includes('query')?'Query':path.includes('save')?'Submit':req.method;
      let body=req.body;
      if(typeof body==='string')try{body=JSON.parse(body);}catch{body=null;}
      const trace:Trace={kind,set:body?.dbSetName ?? body?.dbSets?.[0]?.dbSetName,size:body?.pageSize};
      if(kind==='Submit') {
        trace.rows=body?.dbSets?.reduce((n:number,s:any)=>n+s.rows.length,0);
        trace.fields=body?.dbSets?.flatMap((set:any)=>set.rows.flatMap((row:any)=>
          (row.values??[]).map((f:any)=>f.fieldName+' ['+f.flags+']'))).slice(0,60);
      }
      const finish=(status:number)=>{
        if(epoch===this.epoch)this.record({...trace,status,ms:Math.round(performance.now()-started)});
      };
      return client.request(req).pipe(tap({
        next:event=>{if(event instanceof HttpResponse)finish(event.status);},
        error:error=>finish(error.status??0)
      }));
    }});
  }
}
