import { Component, EventEmitter, HostListener, Output } from '@angular/core';
import { ArchiveService } from './archive.service';

export interface WorkerRow {
  entity:number;name:string;active:number;generation?:number;stage:string;
  processed:number;total:number;checkpoint?:string;heartbeat?:string;started?:string;
  token:string;repair:boolean;error?:string;draft:boolean;pending:number;
}
interface Diagnostics {
  data:{jobs:WorkerRow[],more:boolean,maintenance:{name:string,checkpoint:number,ready:boolean}[]};
  local:{last?:string,source:string,recent:string[]};
}

@Component({
  selector:'archive-worker',standalone:false,templateUrl:'./worker.component.html',
  styles:[`
    :host{display:block;margin:1rem 0;padding:1rem;border:1px solid var(--surface-border);border-radius:.75rem;background:var(--surface-card)}
    header,footer{display:flex;align-items:center;gap:.65rem;flex-wrap:wrap}
    section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:.75rem;margin:.75rem 0}
    article{border-inline-start:3px solid var(--primary-color);padding:.8rem;background:var(--surface-ground);overflow-wrap:anywhere}
    h2,p{margin:.4rem 0} h2{font-size:1.2rem} strong{display:block}
    button{color:inherit;background:var(--surface-card);border:1px solid var(--surface-border);border-radius:.4rem;padding:.45rem;cursor:pointer}
    button:disabled{opacity:.55;cursor:default}
    [role=alert]{color:#bf5529}
  `]
})
export class WorkerComponent {
  @Output() closed=new EventEmitter<void>();
  info?:Diagnostics;
  busy=false;
  error='';
  pages=[0];
  constructor(public store:ArchiveService){}
  private timer?:ReturnType<typeof setTimeout>;
  private stopped=false;
  private interval=2000;
  ngOnInit(){this.visibility();}
  ngOnDestroy(){this.stopped=true;clearTimeout(this.timer);}
  @HostListener('document:visibilitychange')
  visibility(){
    clearTimeout(this.timer);
    if(!document.hidden)void this.load();
  }
  async command(row:WorkerRow,action:string){
    if(this.busy||!this.store.canDesign)return;
    const description=action==='repair'?'Rebuild the published projection in a new generation':
      action==='cancel'?'Pause after the current committed batch':'Continue scanning at the checkpoint and repeat indexing';
    if(!confirm(description+' for '+row.name+'?'))return;
    clearTimeout(this.timer);
    this.busy=true;
    let failed=false;
    try{await this.store.job(row.entity,action,action==='repair'?crypto.randomUUID():row.token);}
    catch{failed=true;}
    finally{this.busy=false;}
    if(this.stopped)return;
    await this.load();
    if(failed)this.error='Command rejected or outcome uncertain. Check the latest stage before retrying.';
  }
  elapsed(start?:string){return start?Math.max(0,Math.floor((Date.now()-Date.parse(start))/1000)):0;}
  stale(row:WorkerRow){
    return ['Scanning','Indexing'].includes(row.stage)&&this.elapsed(row.heartbeat)>60;
  }
  async load(direction=0){
    if(this.busy||this.stopped)return;
    clearTimeout(this.timer);
    this.busy=true;
    this.error='';
    const pages=this.pages.slice();
    if(direction>0)pages.push(this.info!.data.jobs.at(-1)!.entity);
    if(direction<0)pages.pop();
    try{
      this.info=await this.store.get<Diagnostics>('/api/archive-schema/diagnostics?after='+pages.at(-1));
      this.pages=pages;
      this.interval=2000;
    }catch{
      this.interval=Math.min(30000,this.interval*2);
      this.info=undefined;this.error='Diagnostics unavailable. Refresh to try again.';
    }finally{
      this.busy=false;
      if(!this.stopped&&!document.hidden)this.timer=setTimeout(()=>void this.load(),this.interval);
    }
  }
}
