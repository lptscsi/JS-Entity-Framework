import { Component, ElementRef, EventEmitter, Input, Output, ViewChild, inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { relationshipLabel } from './names';
import { ArchiveService, Row, Section } from '../archive.service';
import { ArchiveComponent } from '../archive.component';
import { Branches, BranchPage } from './branches';

export interface Endpoint {section:Section; id:string; label:string}
export interface Intent {
  anchor:Endpoint;
  action:'Link'|'Move'|'Unlink';
  original?:Endpoint;
  relation?:string;
  proposed?:Endpoint;
}
export function endpoints(anchor:string,other:string,incoming:boolean){
  return incoming?{SourceId:other,TargetId:anchor}:{SourceId:anchor,TargetId:other};
}

@Component({
  selector:'archive-connection',imports:[FormsModule],styleUrl:'./workspace.scss',
  template:`
  <dialog #dialog (cancel)="$event.preventDefault();cancel()" aria-labelledby="intent">
    <form (ngSubmit)="save()">
      <h2 id="intent">{{intent.action}} relationship</h2>
      <p>{{intent.anchor.label}}</p>
      @if(rules.length){
        <label>Direction and relationship
          <select name="rule" [(ngModel)]="rule" (ngModelChange)="change()" [disabled]="busy || !!intent.original || created">
            @for(r of rules;track r.key){<option [ngValue]="r">{{r.label}}</option>}
          </select>
        </label>
        @if(intent.original){<p>Current {{rule.incoming?'source':'target'}} · {{intent.original.label}} · {{intent.original.id}}</p>}
        @if(intent.action!=='Unlink'){
          @if(created){<p>Record saved · {{choice}}. Confirm to link it. Cancel leaves it unlinked.</p>}
          @else {
            <label>Find {{rule.other.label}}
              <input type="search" name="term" [(ngModel)]="term" (keydown.enter)="$event.preventDefault();search()">
            </label>
            <button type="button" (click)="search()" [disabled]="busy">Search</button>
            @if(next){<button type="button" (click)="search(next)" [disabled]="busy">Next matches</button>}
            <label>Record
              <select name="choice" [(ngModel)]="choice" [disabled]="busy">
                <option value="">Choose a record</option>
                @for(c of choices; track c.id){<option [value]="c.id">{{c.label}}</option>}
              </select>
            </label>
            @if(intent.action==='Link'){
              <button type="button" [disabled]="busy" (click)="create()">Create record first (two saves)</button>
            }
          }
        }
        @if(choice){<p>{{rule.incoming?otherName:intent.anchor.label}} · {{rule.section.link?.Relation}} → {{rule.incoming?intent.anchor.label:otherName}}</p>}
        @if(intent.action==='Unlink'){<p>Only this relationship will be removed. Both records will remain.</p>}
      } @else {<p>No relationship is defined for these record types in this direction.</p>}
      @if(error){<p role="alert">{{error}}</p>}
      <button type="button" [disabled]="busy" (click)="cancel()">Cancel</button>
      @if(review){<button type="button" [disabled]="busy" (click)="recheck()">Review membership</button>}
      @else if(rule){<button class="primary" [disabled]="busy || !choice || (intent.original && !page) || (intent.action==='Move' && intent.original?.id===choice)">Confirm {{intent.action}}</button>}
    </form>
  </dialog>`
})
export class ConnectionComponent implements OnDestroy {
  @Input({required:true}) intent!:Intent;
  @Output() closed=new EventEmitter<boolean>();
  @ViewChild('dialog') dialog!:ElementRef<HTMLDialogElement>;
  store=inject(ArchiveService);
  host=inject(ArchiveComponent);
  pool=inject(Branches);
  rules:{section:Section;key:string;label:string;incoming:boolean;other:Section}[]=[];
  rule!:typeof this.rules[number];
  choice='';
  choices:{id:string;label:string}[]=[];
  term='';
  next?:string;
  busy=false;
  created=false;
  review=false;
  error='';
  page?:BranchPage;
  private creation?:BranchPage;
  private lifetime=new AbortController();
  get otherName(){return this.choices.find(c=>c.id===this.choice)?.label??this.intent.original?.label??this.choice;}
  ngOnInit(){
    const {anchor,relation,proposed}=this.intent;
    for(const section of this.store.links){
      const link=section.link!;
      for(const incoming of [false,true]){
        const key=section.set+'/'+incoming;
        if((relation && relation!==key) || (incoming?link.TargetId:link.SourceId)!==anchor.section.typeId)continue;
        const other=this.store.records.find(s=>s.typeId===(incoming?link.SourceId:link.TargetId))!;
        if(proposed && proposed.section.set!==other.set)continue;
        this.rules.push({section,key,incoming,other,label:relationshipLabel(link,incoming,other.label,this.store.links)});
      }
    }
    this.rule=this.rules[0];
    if(this.rule)void this.change();
  }
  ngAfterViewInit(){this.dialog.nativeElement.showModal();}
  ngOnDestroy(){this.lifetime.abort();this.page?.ctx.dispose();this.creation?.ctx.dispose();}
  cancel(){if(!this.busy)this.closed.emit(this.created||this.review);}
  async change(){
    this.error='';
    this.choice=this.intent.proposed?.id??'';
    this.term='';
    if(this.intent.original)await this.recheck();
    if(this.intent.action!=='Unlink' && !this.review)await this.search();
  }
  async search(cursor?:string){
    if(this.busy)return;
    this.busy=true;
    try{
      const data=await this.store.pick(this.rule.other,this.term,cursor);
      const old=this.otherName;
      this.choices=data.choices;
      if(this.choice && !this.choices.some(c=>c.id===this.choice))
        this.choices.unshift({id:this.choice,label:this.intent.proposed?.label??old});
      this.next=data.next;
    }catch(e){this.error=String(e);}
    finally{this.busy=false;}
  }
  async recheck(){
    this.busy=true;
    const edge=this.page?.ctx.rows[0] as Row|undefined;
    const edgeId=edge?.['Id'];
    this.page?.ctx.dispose();
    this.page=undefined;
    try{
      const {anchor,original}=this.intent;
      const pair=endpoints(anchor.id,original?.id??this.choice,this.rule.incoming);
      if(original){
        if(edgeId){
          const current=await this.store.request({section:this.rule.section,label:'',search:'',size: 1},false,undefined,
            this.lifetime.signal,{Id:String(edgeId)});
          const row=current.ctx.rows[0] as Row|undefined;
          if(!row || row[this.rule.incoming?'TargetId':'SourceId']!==anchor.id){
            current.ctx.dispose();
            throw Error('This link no longer belongs to the selected record. Close and refresh.');
          }
          this.page=current;
          const id=row[this.rule.incoming?'SourceId':'TargetId'];
          this.intent.original={...original,id,label:this.choices.find(c=>c.id===id)?.label??original.section.label};
        }else this.page=await this.pool.junction(this.rule.section,pair.SourceId,pair.TargetId,this.lifetime.signal);
        if(this.intent.action==='Unlink')this.choice=this.intent.original!.id;
      }else{
        const check=await this.store.request({section:this.rule.section,label:'',search:'',size:2},false,undefined,this.lifetime.signal,pair);
        const exists=check.ctx.rows.length>0;
        check.ctx.dispose();
        if(exists){this.error='Already linked. Close and refresh to see this connection.';return;}
      }
      this.error=this.review?'Membership refreshed. Review before confirming again.':'';
      this.review=false;
    }catch(e){this.error=String(e);this.review=true;}
    finally{this.busy=false;}
  }
  async create(){
    this.busy=true;
    try{
      const section=this.rule.other;
      this.creation?.ctx.dispose();
      this.creation=await this.store.request({section,label:'',search:'',size:1},false,undefined,this.lifetime.signal);
      if(this.lifetime.signal.aborted)return;
      this.host.editBranch(section,this.creation.ctx,undefined,row=>{
        this.choice=row['Id'];
        this.created=true;
        this.choices=[{id:this.choice,label:this.store.label(section.set,row)}];
      });
    }catch(e){this.error=String(e);}
    finally{this.busy=false;}
  }
  async save(){
    if(!this.choice||this.busy||this.review||!this.rule)return;
    this.busy=true;
    try{
      const section=this.rule.section;
      if(!this.intent.original){
        this.page?.ctx.dispose();
        this.page=await this.store.request({section,label:'',search:'',size:1},false,undefined,this.lifetime.signal);
      }
      if(!this.page || this.lifetime.signal.aborted)return;
      const row=this.intent.original?this.page.ctx.rows[0] as Row:undefined;
      const values=endpoints(this.intent.anchor.id,this.choice,this.rule.incoming);
      await this.store.save(section,row,this.intent.action==='Unlink',values,this.page.ctx);
      this.closed.emit(true);
    }catch(e){this.error=String(e);this.review=true;}
    finally{this.busy=false;}
  }
}
