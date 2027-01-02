import { Component, inject, OnInit, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ViewChild, ElementRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TreeModule } from 'primeng/tree';
import { TreeNode } from 'primeng/api';
import { Graph } from './diagram';
import { relationshipLabel } from './names';
import { CanvasComponent } from './canvas.component';
import { ConnectionComponent, Intent } from './connection.component';
import { ArchiveComponent } from '../archive.component';
import { ArchiveService, Level, Row, Section } from '../archive.service';
import { Branches, BranchPage, Lease } from './branches';

interface Branch {
  total?:number|null;
  level: Level;
  owner?: Item;
  lease?: Lease;
  page?: BranchPage;
  error?: string;
  node?: TreeNode;
  loading?: boolean;
  rows: Item[];
}
interface Item {
  branch: Branch;
  row: Row;
  id: string;
  label: string;
  node: TreeNode;
  groups: Branch[];
  ancestor?: Item;
}

@Component({
  selector:'archive-browser', imports:[TreeModule,FormsModule,NgTemplateOutlet,ConnectionComponent,CanvasComponent],providers:[Branches],
  templateUrl:'./browser.component.html',styleUrl:'./workspace.scss'
})
export class BrowserComponent implements OnInit,OnDestroy {
  @ViewChild('preview') set preview(el:ElementRef<HTMLDialogElement>|undefined){el?.nativeElement.showModal();}
  store=inject(ArchiveService);
  host=inject(ArchiveComponent);
  pool=inject(Branches);
  root!: Branch;
  nodes: TreeNode[]=[];
  selected?: Item;
  center?:Item;
  private opened=new Set<Branch>();
  graph:Graph={cards:[],arrows:[]};
  vertices=new Map<string,Item>();
  aggregates=new Map<string,Branch>();
  groupStart=0;
  get centerGroups(){return this.center?.groups.filter(g=>this.large(g))??[];}
  groupPage(delta:number){
    this.groupStart=Math.max(0,this.groupStart+delta*20);
    this.opened.clear();
    this.draw();
  }
  edges=new Map<string,Item>();
  partial=false;
  find='';
  drop?:{source:Item;target:Item};
  showGraph(item?:Item){
    this.groupStart=0;
    this.opened.clear();
    this.center=item;
    this.find='';
    this.draw();
  }
  draw(){
    this.aggregates.clear();
    this.vertices.clear();
    this.edges.clear();
    this.partial=false;
    const graph:Graph={cards:[],arrows:[]};
    const add=(i:Item)=>{
      if(this.vertices.has(i.id))return true;
      if(graph.cards.length>=100){this.partial=true;return false;}
      const section=i.branch.level.section;
      this.vertices.set(i.id,i);
      graph.cards.push({id:i.id,label:i.label,detail:section.label+' · r'+i.row['Revision'],icon:section.icon});
      return true;
    };
    if(this.center){
      add(this.center);
      // Map iteration includes newly discovered records, visiting each identity once.
      for(const owner of this.vertices.values()){
        for(const g of owner.groups){
          if(this.store.aggregateGraph && this.large(g)){
            if(owner===this.center && !this.centerGroups.slice(this.groupStart,this.groupStart+20).includes(g)){
              this.partial=true;
              continue;
            }
            const id='group/'+owner.id+'/'+g.level.key;
            if(graph.cards.length>=100 || graph.arrows.length>=200){this.partial=true;continue;}
            this.aggregates.set(id,g);
            graph.cards.push({id,label:g.level.label,detail:'Select to browse',icon:'folder-open'});
            const [source,target]=g.level.key!.endsWith('/true')?[id,owner.id]:[owner.id,id];
            graph.arrows.push({id:'arrow/'+id,source,target,label:'Group'});
          }
          if(!g.page || !this.opened.has(g))continue;
          if(g.page.info.next || g.page.info.previous)this.partial=true;
          const [set,reverse]=g.level.key!.split('/');
          const label=this.store.links.find(l=>l.set===set)!.link!.Relation;
          for(const row of g.rows){
            if(graph.arrows.length>=200){this.partial=true;break;}
            if(!add(row.ancestor??row))break;
            const [source,target]=reverse==='true'?[row.id,owner.id]:[owner.id,row.id];
            const id=[set,source,target].join(':');
            if(this.edges.has(id))continue;
            this.edges.set(id,row);
            graph.arrows.push({id,source,target,label});
          }
        }
      }
    }
    this.graph=graph;
  }
  get matches(){
    const term=this.find.toLowerCase().trim();
    return this.graph.cards.filter(c=>c.label.toLowerCase().includes(term)||c.id.includes(term));
  }
  selectGraph(id:string){
    const group=this.aggregates.get(id)??this.aggregates.get(id.replace(/^arrow\//,''));
    if(group){if(group.owner)this.choose(group.owner);this.toggle(group);return;}
    const item=this.vertices.get(id)??this.edges.get(id);
    if(item)this.choose(item);
  }
  propose(source:string,target:string){
    const a=this.vertices.get(source),b=this.vertices.get(target);
    if(a && b)this.drop={source:a,target:b};
  }
  canMove(item:Item,target:Item){
    return !!item.branch.owner && item.branch.owner.branch.level.section.set===target.branch.level.section.set
      && item.branch.owner.id!==target.id;
  }
  accept(action:'Link'|'Move'){
    const {source,target}=this.drop!;
    this.drop=undefined;
    this.selected=source;
    this.manage(source,action);
    this.intent!.proposed=this.endpoint(target);
  }
  toggle(g:Branch){
    g.owner!.node.expanded=true;
    if(this.center && this.opened.delete(g)){
      this.collapse(g.node!);
      this.draw();
    }else{
      if(this.center){
        if(this.graph.cards.length>=100 || this.graph.arrows.length>=200){this.partial=true;return;}
        g.level.size=Math.min(50,100-this.graph.cards.length,200-this.graph.arrows.length);
        this.opened.add(g);
      }
      g.node!.expanded=true;
      this.expand(g.node!);
      if(this.center && g.page)this.draw();
    }
  }
  expanded(g:Branch){return this.center && this.opened.has(g);}
  intent?: Intent;
  endpoint(item:Item){return {section:item.branch.level.section,id:item.row['Id'],label:item.label};}
  manage(item:Item,action:Intent['action']){
    const owner=item.branch.owner;
    this.intent={action,anchor:this.endpoint(item)};
    if(action!=='Link' && owner){
      const [set,direction]=item.branch.level.key!.split('/');
      this.intent.original=this.endpoint(owner);
      this.intent.relation=set+'/'+(direction!=='true');
    }
  }
  finish(changed:boolean){
    this.intent=undefined;
    if(changed && this.selected)this.invalidate(this.selected);
  }
  lastFocus?: HTMLElement;
  ngOnInit(){
    const selection = this.host.workspace?.selection;
    this.reset(this.store.records.find(s => s.typeId === selection?.entity), selection?.id);
  }
  ngOnDestroy(){this.closeGrid();if(this.root)this.release(this.root);}
  reset(section=this.store.records[0],id?:string){
    this.closeGrid();
    this.showGraph();
    if(this.root)this.release(this.root);
    this.selected=undefined;
    this.nodes=[];
    this.root={level:{section,label:section.label,search:''},rows:[]};
    void this.load(this.root,0,id);
  }
  release(b:Branch){
    if(b!==this.root)this.opened.delete(b);
    for(const item of b.rows)for(const child of item.groups)this.release(child);
    b.lease?.release();
    b.lease=undefined;
    b.page=undefined;
    b.rows=[];
    b.loading=false;
    if(b.node)b.node.children=[];
  }
  path(b:Branch){
    const path:Item[]=[];
    for(let i=b.owner;i;i=i.branch.owner)path.push(i);
    return path;
  }
  make(b:Branch,row:Row):Item{
    const id=b.level.section.set+'/'+row['Id'];
    const label=this.store.label(b.level.section.set,row);
    const path=this.path(b);
    const ancestor=path.find(a=>a.id===id);
    const node:TreeNode={key:(b.node?.key??'root')+'/'+id,label,children:[]};
    const item:Item={id,label,node,branch:b,row,groups:[],ancestor};
    node.data={item};
    if(!ancestor && path.length<19){
      for(const {link} of this.store.links){
        if(!link)continue;
        for(const incoming of [false,true]){
          if((incoming?link.TargetId:link.SourceId)!==b.level.section.typeId)continue;
          const matches=b.page!.info.related.filter(e=>e.parent===row['Id'] && e.link===link.Id && e.incoming===incoming);
          if(!matches.length)continue;
          const total=matches[0].total;
          const count=total===undefined?(matches.length>50?'50+':matches.length):total??'…';
          const section=this.store.records.find(s=>s.typeId===(incoming?link.SourceId:link.TargetId))!;
          const key='Link'+link.Id+'/'+incoming;
          const text=relationshipLabel(link,incoming,section.label,this.store.links)+' ('+count+')';
          const group:Branch={total,owner:item,rows:[],level:{key,section,label:text,parent:row['Id'],search:''},
            node:{key:node.key+'/'+key,label:text,leaf:false,children:[]}};
          group.node!.data={group};
          if(!incoming && link.Relation==='contains')item.groups.unshift(group);
          else item.groups.push(group);
        }
      }
    }
    node.children=item.groups.map(g=>g.node!);
    node.leaf=!node.children.length;
    return item;
  }
  async load(b:Branch,direction=0,id?:string){
    const info=b.page?.info;
    const cursor=direction>0?info?.next:direction<0?info?.previous:undefined;
    if(this.selected && (this.selected.branch===b || this.path(this.selected.branch).some(a=>a.branch===b)))
      this.selected=b.owner;
    this.release(b);
    if(b===this.root)this.nodes=[];
    b.error='';
    b.loading=true;
    const level={...b.level,cursor,back:direction<0,info:cursor?info:undefined};
    let lease:Lease|undefined;
    try{
      lease=b.lease=this.pool.acquire(level,b.owner?.row,id?{Id:id}:{});
      const page=await lease.ready;
      if(b.lease!==lease)return;
      if(this.center)this.opened.add(b);
      b.page=page;
      b.rows=(page.set.items as Row[]).map(row=>this.make(b,row));
      if(b.node)b.node.children=b.rows.map(i=>i.node);
      else this.nodes=b.rows.map(i=>i.node);
      if(id) {
        this.selected=b.rows.find(item=>item.row['Id']===id);
        if(!this.selected) b.error='The selected record is no longer available.';
        else if(this.host.workspace?.view==='graph') this.showGraph(this.selected);
      }
    }catch(e){
      if(b.lease===lease)b.error=e instanceof Error?e.message:'Unable to load records.';
    }finally{
      if(b.lease===lease){b.loading=false;this.nodes=[...this.nodes];if(this.center)this.draw();}
    }
  }
  expand(node:TreeNode){
    const group:Branch|undefined=node.data?.group;
    if(group && !this.center && this.large(group)){
      node.expanded=false;
      this.openGrid(group);
      return;
    }
    if(group && !group.page && !group.loading)void this.load(group);
  }
  collapse(node:TreeNode){
    const item:Item|undefined=node.data?.item;
    for(const group of item?.groups ?? [node.data.group]){
      if(!group)continue;
      if(this.selected && (this.selected.branch===group || this.path(this.selected.branch).some(a=>a.branch===group)))this.selected=group.owner;
      this.release(group);
      group.node!.expanded=false;
    }
  }
  choose(item:Item,button?:HTMLElement){
    this.selected=item.ancestor??item;
    const {branch,row}=this.selected;
    if(this.host.workspace && this.host.workspace.selection?.id!==row['Id']){
      const path = [...this.path(branch),this.selected].map(i=>i.branch.level)
        .filter(l=>l.key && l.parent).map(l=>({key:l.key!,parent:l.parent!}));
      this.host.workspace.select(this.store.navigationId!,branch.level.section.typeId!,row['Id'],path);
    }
    this.lastFocus=button;
    if(item.ancestor)document.getElementById(this.selected.node.key!)?.focus();
    else if(window.innerWidth<=850)requestAnimationFrame(()=>document.getElementById('branch-details')?.focus());
  }
  edit(item:Item){
    this.host.editBranch(item.branch.level.section,item.branch.page!.ctx,item.row,()=>this.invalidate(item));
  }
  history(item:Item){
    this.host.active=item.branch.level.section;
    void this.host.history(item.row['Id'],item.row['Revision']);
  }
  invalidate(item:Item){
    const id=item.row['Id'];
    const branch=this.grid;
    const owner=branch?.owner;
    if(branch && owner){
      const anchor=owner.row['Id'];
      const key=branch.level.key;
      this.closeGrid();
      this.pool.clear();
      this.showGraph();
      this.release(this.root);
      this.selected=undefined;
      const section=owner.branch.level.section;
      this.root={level:{section,label:section.label,search:''},rows:[]};
      void this.load(this.root,0,anchor).then(()=>{
        const next=this.root.rows.find(x=>x.row['Id']===anchor)?.groups.find(g=>g.level.key===key);
        if(next)this.openGrid(next,id);
      });
      return;
    }
    this.pool.clear();
    this.reset(item.branch.level.section,id);
  }
  fields(item:Item){
    return item.branch.page!.set.getFieldInfos().filter(f=>!f.fieldName.startsWith('_') && typeof item.row[f.fieldName]!=='object');
  }

  @ViewChild('viewport') viewport?:ElementRef<HTMLElement>;
  large(g:Branch){return this.store.collections && (g.total==null || g.total>100);}
  grid?:Branch;
  windows:Branch[]=[];
  pending?:Branch;
  filterField='Id';
  term='';
  through='';
  mode='equals';
  private debounce?:ReturnType<typeof setTimeout>;
  get indexed():{fieldName:string;dataType:string}[]{
    const def=this.store.definitions.find(d=>d.Id===this.grid?.level.section.typeId);
    return JSON.parse(def?.Fields??'[]').filter((f:{index:string})=>f.index==='btree');
  }
  get fieldType(){return this.indexed.find(f=>f.fieldName===this.filterField)?.dataType;}
  openGrid(g:Branch,anchor?:string){
    this.closeGrid();
    this.showGraph();
    this.grid=g;
    this.term=this.through='';
    this.mode='equals';
    this.filterField=this.indexed.find(f=>f.fieldName==='Reference')?.fieldName??'Id';
    this.selected=g.owner;
    void this.windowPage(0,false,anchor);
  }
  closeGrid(){
    clearTimeout(this.debounce);
    if(this.grid)this.selected=this.grid.owner;
    if(this.pending)this.release(this.pending);
    this.pending=undefined;
    this.windows.forEach(b=>this.release(b));
    this.windows=[];
    this.grid=undefined;
  }
  filterLater(){
    clearTimeout(this.debounce);
    if(this.pending)this.release(this.pending);
    this.pending=undefined;
    this.debounce=setTimeout(()=>void this.windowPage(0),300);
  }
  get before(){return this.windows[0]?.page?.info.previous;}
  get gridTotal(){return this.windows[0]?.page?.info.visibleTotal;}
  get after(){return this.windows.at(-1)?.page?.info.next;}
  scrollGrid(el:HTMLElement){
    if(this.pending)return;
    if(el.scrollTop<80 && this.before)void this.windowPage(-1,true);
    else if(el.scrollHeight-el.scrollTop-el.clientHeight<80 && this.after)void this.windowPage(1,true);
  }
  async windowPage(direction:number,scroll=false,anchor?:string){
    clearTimeout(this.debounce);
    const grid=this.grid;
    if(!grid)return;
    if(this.pending)this.release(this.pending);
    const cursor=direction===1?this.after:direction===-1?this.before:undefined;
    const search=this.term.trim();
    const match=search?(this.filterField==='Id'?'id':this.mode):undefined;
    const b:Branch={owner:grid.owner,rows:[],level:{...grid.level,search,anchor,
      field:match && match!=='id'?this.filterField:undefined,match,through:match==='range'?this.through:undefined,
      last:direction===2,cursor,back:direction===-1,size:50}};
    this.pending=b;
    grid.error='';
    try{
      b.lease=this.pool.acquire(b.level,b.owner?.row);
      const page=await b.lease.ready;
      if(this.pending!==b)return;
      b.page=page;
      b.rows=(page.set.items as Row[]).map(row=>this.make(b,row));
      if(anchor && !b.rows.length){
        this.release(b);
        this.pending=undefined;
        return void this.windowPage(2);
      }
      const el=this.viewport?.nativeElement;
      let top=scroll && el?el.scrollTop:0;
      if(!scroll){
        this.windows.forEach(old=>this.release(old));
        this.windows=[];
        this.selected=grid.owner;
      }
      if(direction===-1){
        this.windows.unshift(b);
        if(scroll)top+=b.rows.length*44;
      }else this.windows.push(b);
      if(this.windows.length>2){
        const old=direction===-1?this.windows.pop()!:this.windows.shift()!;
        if(direction===1)top-=old.rows.length*44;
        if(this.selected?.branch===old)this.selected=grid.owner;
        this.release(old);
      }
      requestAnimationFrame(()=>{
        const view=this.viewport?.nativeElement;
        if(!view||!this.windows.includes(b))return;
        view.scrollTop=direction===2?view.scrollHeight:top;
        if(anchor)view.querySelector<HTMLButtonElement>('.member')?.focus();
        else if(!scroll && document.activeElement?.tagName!=='INPUT')view.focus();
      });
    }catch(error){
      b.lease?.release();
      if(this.pending===b)grid.error=error instanceof Error?error.message:'Unable to load collection';
    }finally{if(this.pending===b)this.pending=undefined;}
  }
}
