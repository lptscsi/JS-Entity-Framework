import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { Advanced, ArchiveService, Condition, FieldDefinition, Level, Section } from './archive.service';

interface Hits {
  rows: {id:string; label:string}[];
  next?: string;
  generation?: number;
  busy?: boolean;
}

interface SavedSearch {
  name: string;
  query: Advanced;
  types: Record<string,string>;
}

@Component({
  selector:'archive-search',
  standalone:false,
  templateUrl:'./archive-search.component.html',
  styleUrls:['./archive-search.component.scss']
})
export class ArchiveSearchComponent implements OnChanges, OnDestroy {
  @Input({required:true}) level!: Level;
  @Input() runId?: string;
  @Output() applyQuery = new EventEmitter<Advanced | undefined>();
  @Output() found = new EventEmitter<{section:Section; id:string}>();
  root: Condition = {mode:'all',children:[]};
  order: NonNullable<Advanced['order']> = [];
  fields: FieldDefinition[] = [];
  saved: SavedSearch[] = [];
  name = '';
  message = '';
  scope = 'local';
  term = '';
  hits = new Map<number,Hits>();
  private lifetime = new AbortController();
  constructor(public store: ArchiveService) {}
  private get key() {
    return ['archive.search.v1',this.runId || 'default',this.store.navigationId,this.level.section.typeId].join('.');
  }
  ngOnChanges() {
    this.cancel();
    this.scope='local';
    this.message='';
    this.name='';
    this.term='';
    this.fields = JSON.parse(this.store.definitions.find(d=>d.Id===this.level.section.typeId)?.Fields ?? '[]')
      .filter((f:FieldDefinition)=>!!f.fieldId && f.fieldName!=='Id');
    this.load(this.level.advanced);
    this.saved=[];
    try {
      const data = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      if (Array.isArray(data)) this.saved=data.filter(item=>item?.name && item?.query?.version===1 && item?.types);
    } catch { this.message='Local searches are unavailable in this browser.'; }
  }
  ngOnDestroy() { this.cancel(); }
  cancel() {
    this.lifetime.abort();
    this.lifetime=new AbortController();
    this.hits.clear();
  }
  get large() {
    const total = this.level.info?.visibleTotal;
    return !!this.level.key && (total==null || total>10000);
  }
  allowed(f:FieldDefinition) { return !this.large || f.index==='btree'; }
  field(id?:string) { return this.fields.find(f=>f.fieldId===id); }
  type(id?:string) {
    switch(this.field(id)?.dataType) {
      case 'Date': case 'DateTime': return 'date';
      case 'Integer': case 'Decimal': return 'number';
      default:return 'text';
    }
  }
  add(group:Condition) {
    const field=this.fields.find(f=>this.allowed(f));
    if(field) group.children!.push({fieldId:field.fieldId,op:'eq',value:''});
  }
  addGroup(group:Condition) {
    const child:Condition={mode:'any',children:[]};
    this.add(child);
    group.children!.push(child);
  }
  addOrder() {
    const next=this.fields.find(f=>f.index==='btree' && !this.order.some(o=>o.fieldId===f.fieldId));
    if(next)this.order.push({fieldId:next.fieldId!,descending:false});
  }
  operator(c:Condition,op:string) {
    c.op=op;
    if(op==='null'||op==='notNull') delete c.value;
    else c.value ??= '';
    if(op!=='between') delete c.through;
  }
  private load(query?:Advanced) {
    this.root=structuredClone(query?.root ?? {mode:'all',children:[]});
    this.order=structuredClone(query?.order ?? []);
  }
  private build():Advanced|undefined {
    let count=0;
    const visit=(node:Condition):Condition=>{
      if(node.children){
        if(!node.children.length)throw Error('Add a condition to each group.');
        return {mode:node.mode,children:node.children.map(visit)};
      }
      const f=this.field(node.fieldId);
      if(!f || !this.allowed(f) || this.large && node.op==='contains')throw Error('Select an available indexed field.');
      if(++count>20)throw Error('Use up to 20 conditions.');
      const result:Condition={fieldId:node.fieldId,op:node.op};
      if(node.op!=='null' && node.op!=='notNull')result.value=String(node.value??'');
      if(node.op==='between')result.through=String(node.through??'');
      return result;
    };
    if(!this.root.children?.length && !this.order.length)return undefined;
    return {version:1,root:this.root.children?.length?visit(this.root):undefined,order:structuredClone(this.order)};
  }
  apply() {
    this.message='';
    try { this.applyQuery.emit(this.build()); }
    catch(e){this.message=(e as Error).message;}
  }
  clear() {
    this.load();
    this.cancel();
    this.name=this.message=this.term='';
    this.applyQuery.emit(undefined);
  }
  save() {
    try {
      const query=this.build();
      const name=this.name.trim();
      if(!query || !name)throw Error('Enter a name and a condition or sort.');
      const types:Record<string,string>={};
      const collect=(node:Condition)=>{
        if(node.fieldId)types[node.fieldId]=this.field(node.fieldId)!.dataType;
        node.children?.forEach(collect);
      };
      collect(this.root);
      for(const sort of this.order)types[sort.fieldId]=this.field(sort.fieldId)!.dataType;
      const saved=[...this.saved.filter(s=>s.name!==name),{name,query,types}];
      localStorage.setItem(this.key,JSON.stringify(saved));
      this.saved=saved;
      this.message='Saved on this device.';
    } catch(e) {this.message=(e as Error).message;}
  }
  restore(item:SavedSearch) {
    if(Object.entries(item.types).some(([id,type])=>this.field(id)?.dataType!==type)
      || item.query.order?.some(sort=>this.field(sort.fieldId)?.index!=='btree')) {
      this.message='A field changed or was removed. Create a new search.';
      return;
    }
    this.message='';
    this.name=item.name;
    this.load(item.query);
  }
  async find(section:Section) {
    const term=this.term.trim();
    const id=section.typeId!;
    const existing=this.hits.get(id);
    if(!term || existing?.busy)return;
    const signal=this.lifetime.signal;
    this.message='';
    this.hits.set(id,{rows:existing?.rows??[],busy:true});
    const exact=/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(term);
    try {
      const result=await this.store.request({section,label:section.label,size:20,search:exact?'':term,
        cursor:existing?.next,info:existing?.generation?{generation:existing.generation,related:[],unresolved:false}:undefined},
        false,undefined,signal,exact?{Id:term}:{});
      try {
        if(signal.aborted)return;
        this.hits.set(id,{rows:(result.set.items as import('./archive.service').Row[])
          .map(row=>({id:row['Id'],label:this.store.label(section.set,row)})),
          next:result.info.next,generation:result.info.generation});
      } finally { result.ctx.dispose(); }
    } catch {
      if(!signal.aborted){this.hits.delete(id);this.message='Search failed. Retry this type.';}
    }
  }
}
