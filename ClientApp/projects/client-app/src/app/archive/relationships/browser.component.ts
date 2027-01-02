import { Component, inject, OnInit, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ViewChild, ElementRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TreeModule } from 'primeng/tree';
import { TreeNode } from 'primeng/api';
import { Graph } from './diagram';
import { CanvasComponent } from './canvas.component';
import { ConnectionComponent, Intent } from './connection.component';
import { ArchiveComponent } from '../archive.component';
import { ArchiveService, Level, Row, Section } from '../archive.service';
import { Branches, BranchPage, Lease } from './branches';

interface Branch {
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
  edges=new Map<string,Item>();
  partial=false;
  find='';
  drop?:{source:Item;target:Item};
  showGraph(item?:Item){
    this.opened.clear();
    this.center=item;
    this.find='';
    this.draw();
  }
  draw(){
    this.vertices.clear();
    this.edges.clear();
    this.partial=false;
    const graph:Graph={cards:[],arrows:[]};
    const add=(i:Item)=>{
      if(this.vertices.has(i.id))return true;
      if(this.vertices.size>=100){this.partial=true;return false;}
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
          if(!g.page || !this.opened.has(g))continue;
          if(g.page.info.next || g.page.info.previous)this.partial=true;
          const [set,reverse]=g.level.key!.split('/');
          const label=this.store.links.find(l=>l.set===set)!.link!.Relation;
          for(const row of g.rows){
            if(this.edges.size>=200){this.partial=true;break;}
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
    const item=this.vertices.get(id)??this.edges.get(id);
    if(item)this.selected=item;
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
      if(this.center)this.opened.add(g);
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
  ngOnInit(){this.reset();}
  ngOnDestroy(){if(this.root)this.release(this.root);}
  reset(section=this.store.records[0],id?:string){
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
          const count=b.page!.info.related.filter(e=>e.parent===row['Id'] && e.link===link.Id && e.incoming===incoming).length;
          if(!count)continue;
          const section=this.store.records.find(s=>s.typeId===(incoming?link.SourceId:link.TargetId))!;
          const key='Link'+link.Id+'/'+incoming;
          const text=(incoming?'From ':'To ')+section.label+' · '+link.Relation+' ('+(count>50?'50+':count)+')';
          const group:Branch={owner:item,rows:[],level:{key,section,label:text,parent:row['Id'],search:''},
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
      if(id && b.rows.length)this.selected=b.rows[0];
    }catch(e){
      if(b.lease===lease)b.error=e instanceof Error?e.message:'Unable to load records.';
    }finally{
      if(b.lease===lease){b.loading=false;this.nodes=[...this.nodes];if(this.center)this.draw();}
    }
  }
  expand(node:TreeNode){
    const group:Branch|undefined=node.data?.group;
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
    this.pool.clear();
    this.reset(item.branch.level.section,id);
  }
  fields(item:Item){
    return item.branch.page!.set.getFieldInfos().filter(f=>!f.fieldName.startsWith('_') && typeof item.row[f.fieldName]!=='object');
  }
}
