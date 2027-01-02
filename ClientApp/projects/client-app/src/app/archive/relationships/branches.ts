import { Injectable, OnDestroy } from '@angular/core';
import { ArchiveService, Level, Row, Section } from '../archive.service';

export type BranchPage = Awaited<ReturnType<ArchiveService['request']>>;
export interface Lease { ready: Promise<BranchPage>; release(): void }
interface Entry {refs:number; abort:AbortController; ready:Promise<BranchPage>; page?:BranchPage}

@Injectable()
export class Branches implements OnDestroy {
  private cache=new Map<string,Entry>();
  constructor(private store:ArchiveService){}
  get size(){return this.cache.size;}
  private discard(key:string,entry:Entry){
    if(this.cache.get(key)!==entry)return;
    this.cache.delete(key);
    entry.abort.abort();
    entry.page?.ctx.dispose();
  }
  clear(){this.cache.forEach((v,k)=>this.discard(k,v));}
  ngOnDestroy(){this.clear();}

  acquire(level:Level,parent?:Row,filter:Record<string,string>={}):Lease {
    const key=JSON.stringify([this.store.workspaceKey,level.section.set,level.parent,level.key,
      level.search,level.field,level.sort,level.descending,level.size,level.info?.generation,
      level.cursor,level.back,level.offset,level.last,level.match,level.through,level.info?.revision,level.anchor,filter]);
    let entry=this.cache.get(key);
    if(!entry){
      if(this.size>=20){
        const free=[...this.cache].find(([,e])=>!e.refs && !e.page?.set.isHasChanges);
        if(!free)throw Error('Collapse a branch or refocus to free a page.');
        this.discard(...free);
      }
      const abort=new AbortController();
      const created:Entry={refs:0,abort,ready:this.store.request(level,false,parent,abort.signal,filter)};
      created.ready=created.ready.then(page=>{
        if(abort.signal.aborted){page.ctx.dispose(); throw new Error('Branch closed');}
        created.page=page;
        return page;
      },error=>{this.discard(key,created);throw error;});
      entry=created;
    }
    const current=entry;
    this.cache.delete(key);
    this.cache.set(key,current);
    current.refs++;
    let closed=false;
    return {ready:current.ready,release:()=>{
      if(closed)return;
      closed=true;
      if(--current.refs===0 && !current.page)this.discard(key,current);
    }};
  }

  // Resolve only the chosen edge. Summary rows are truncated and carry no revision.
  async junction(section:Section,source:string,target:string,signal:AbortSignal){
    const page=await this.store.request({section,label:'',search:'',size:2},false,undefined,signal,
      {SourceId:source,TargetId:target});
    if(page.ctx.rows.length!==1 || signal.aborted){
      page.ctx.dispose();
      throw Error('Relationship changed. Refresh and select it again.');
    }
    return page;
  }
}
