import { Component, inject, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArchiveService, LinkRow, FieldDefinition } from '../archive.service';
import { CanvasComponent } from './canvas.component';
import { Graph, Layout, restoreLayout } from './diagram';

@Component({
  selector:'archive-designer',imports:[CanvasComponent,FormsModule],
  templateUrl:'./designer.component.html',styleUrl:'./workspace.scss'
})
export class DesignerComponent {
  @ViewChild('dialog') set dialog(el:import('@angular/core').ElementRef<HTMLDialogElement>|undefined) {
    el?.nativeElement.showModal();
  }
  readonly store=inject(ArchiveService);
  @ViewChild(CanvasComponent) canvas!: CanvasComponent;
  graph!: Graph;
  layout!: Layout;
  key='';
  selected='';
  error='';
  busy=false;
  staged=new Set<number>();
  draft?: {SourceId:number;TargetId:number;Relation:string;NavigationId:number;InverseRelation?:string|null};
  comparing=false;
  stale=false;
  editing?: LinkRow;
  remove=false;
  constructor(){this.rebuild();}
  get entities(){return this.store.definitions;}
  get current(){return this.entities.find(d=>'Entity'+d.Id===this.selected);}
  get fields():FieldDefinition[]{return JSON.parse(this.current?.Fields || '[]');}
  get link(){return this.store.links.find(s=>s.set===this.selected)?.link;}
  get available(){return this.entities.filter(d=>!this.graph.cards.some(c=>c.id==='Entity'+d.Id));}
  rebuild() {
    this.key='archive.layout.v1.demo.'+this.store.navigationId;
    const ids=new Set([...this.store.records.map(s=>s.typeId!),...this.staged]);
    this.graph={
      cards:[...ids].flatMap(id=>{
        const d=this.entities.find(e=>e.Id===id);
        if(!d)return [];
        const type=this.store.items('EntityType').find(t=>t['Id']===d.EntityTypeId)?.['Name'];
        return [{id:'Entity'+id,label:d.Name,icon:this.store.records.find(s=>s.typeId===id)?.icon||'box',
          detail:(id===this.store.records[0]?.typeId?'Root · ':'')+type+' · v'+d.SchemaRevision}];
      }),
      arrows:this.store.links.map(s=>({id:s.set,source:'Entity'+s.link!.SourceId,target:'Entity'+s.link!.TargetId,label:s.link!.Relation}))
    };
    this.layout=restoreLayout(this.key,this.graph.cards.map(n=>n.id));
    this.selected=this.graph.cards[0]?.id || '';
  }
  saveLayout(layout:Layout){
    try {localStorage.setItem(this.key,JSON.stringify(layout));} catch { /* Optional preference */ }
  }
  reset(){this.layout={positions:{}};this.saveLayout(this.layout);this.graph={...this.graph};}
  stage(id:number){this.staged.add(id);this.rebuild();this.selected='Entity'+id;this.canvas.fit();}
  select(id:string){
    this.selected=id;
    if(this.current) this.canvas.highlight(id);
  }
  start(source=this.current?.Id || this.entities[0].Id,target=source,link?:LinkRow,remove=false){
    this.error='';
    this.editing=link;
    this.remove=remove;
    this.stale=this.comparing=false;
    this.draft={SourceId:source,TargetId:target,Relation:link?.Relation||'',NavigationId:this.store.navigationId!,
      InverseRelation:link?.InverseRelation??null};
  }
  get sameDefinition(){
    const d=this.draft,l=this.editing;
    return !!d && !!l && d.SourceId===l.SourceId && d.TargetId===l.TargetId && d.Relation.trim()===l.Relation;
  }
  async compare(){
    const id=this.editing?.Id;
    this.busy=true;
    try{
      await this.store.reload();
      this.rebuild();
      const current=this.store.links.find(s=>s.link?.Id===id)?.link;
      if(!current){this.error='This relationship was retired. Cancel to review the current definitions.';return;}
      this.editing=current;
      this.comparing=true;
      this.stale=false;
      this.error='';
    }catch{this.error='Unable to refresh this relationship.';}
    finally{this.busy=false;}
  }
  get duplicate(){
    const d=this.draft;
    return !!d && this.store.links.some(({link:l})=>l?.SourceId===d.SourceId && l.Id!==this.editing?.Id && l.TargetId===d.TargetId && l.Relation===d.Relation.trim());
  }
  async submit(){
    const d=this.draft;
    if(!d || this.busy || this.stale || (!this.remove && (!d.Relation.trim() || this.duplicate || this.store.inverseError(d.InverseRelation)))) return;
    this.busy=true;
    try {
      d.Relation=d.Relation.trim();
      await this.store.save(this.store.schema.find(s=>s.set==='EntityLink')!,this.editing,this.remove,d);
      this.draft=undefined;
      this.error='';
      await this.store.reload();
      this.staged.clear();
      this.rebuild();
      this.selected=this.store.links.find(({link:l})=>l?.SourceId===d.SourceId && l.TargetId===d.TargetId && l.Relation===d.Relation)?.set ?? this.selected;
    } catch(e){
      this.error=e instanceof Error?e.message:'Refresh the catalog to check this relationship.';
      this.stale=!!this.editing && !this.remove && this.error.includes('SchemaConflict');
    }
    finally {this.busy=false;}
  }
}
