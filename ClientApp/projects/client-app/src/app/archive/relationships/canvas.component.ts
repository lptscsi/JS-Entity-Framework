import { Component, Input, Output, EventEmitter, inject, input, OnChanges, OnDestroy } from '@angular/core';
import { NgDiagramComponent, NgDiagramNodeTemplateMap, NgDiagramPortComponent, NgDiagramViewportService,
  initializeModel, provideNgDiagram, Node, EdgeDrawEndedEvent, SelectionChangedEvent, NgDiagramConfig } from 'ng-diagram';
import { arrange, Graph, Layout, Card } from './diagram';

@Component({
  selector:'archive-card', imports:[NgDiagramPortComponent],
  template:`
    <div [class.selected]="node().selected" [title]="node().data.label">
      <small><i class="pi pi-{{node().data.icon}}"></i> {{node().data.detail}}</small>
      <strong>{{node().data.label}}</strong>
    </div>
    <ng-diagram-port id="left" side="left" type="both"/>
    <ng-diagram-port id="right" side="right" type="both"/>
    <ng-diagram-port id="top" side="top" type="both"/>
    <ng-diagram-port id="bottom" side="bottom" type="both"/>
  `,
  styles:`
    :host{display:block;width:194px;height:76px}
    div{height:100%;padding:12px 15px;border:1px solid var(--surface-border);border-left:4px solid var(--primary-500);
      border-radius:10px;background:var(--surface-card);color:var(--text-color);box-shadow:0 3px 8px #18355314}
    div.selected,div:hover{outline:2px solid var(--primary-500)}
    strong,small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    small{color:var(--text-color-secondary);margin-bottom:7px} i{margin-right:5px;color:var(--primary-500)}
  `
})
class DiagramCard {
  node = input.required<Node<Card & Record<string,unknown>>>();
}

@Component({
  selector:'archive-canvas', imports:[NgDiagramComponent], providers:[provideNgDiagram()],
  template:`
    <ng-diagram [model]="model" [config]="config" [nodeTemplateMap]="templates"
      (diagramInit)="init()" (edgeDrawEnded)="draw($event)" (selectionChanged)="select($event)"
      (nodeDragEnded)="moved()" (viewportChanged)="remember()"/>
    <div class="tools">
      <button aria-label="Zoom out" (click)="viewport.zoom(0.8)">−</button>
      <button (click)="fit()">Fit</button>
      <button aria-label="Zoom in" (click)="viewport.zoom(1.25)">+</button>
    </div>`,
  styles:`
    :host{display:flex;position:relative;height:clamp(380px,58vh,800px);min-width:0;overflow:hidden;
      background:radial-gradient(var(--surface-border) 1px,transparent 1px) 0 0/18px 18px,var(--surface-ground)}
    ng-diagram{flex:1;min-width:0}
    .tools{position:absolute;top:10px;left:10px;display:flex;box-shadow:0 3px 10px #18355312}
    button{color:var(--text-color);background:var(--surface-card);border:1px solid var(--surface-border);font:inherit;padding:.45rem .8rem;cursor:pointer}
  `
})
export class CanvasComponent implements OnChanges,OnDestroy {
  @Input({required:true}) graph!: Graph;
  @Input() layout: Layout = {positions:{}};
  @Output() picked = new EventEmitter<string>();
  @Output() connect = new EventEmitter<{source:string;target:string}>();
  @Output() changed = new EventEmitter<Layout>();
  readonly viewport = inject(NgDiagramViewportService);
  readonly templates = new NgDiagramNodeTemplateMap([['card',DiagramCard]]);
  readonly model = initializeModel({nodes:[],edges:[]});
  readonly config: NgDiagramConfig = {shortcuts:[],linking:{defaultRelinkable:false},zoom:{min:.05,max:3}};
  private active = false;
  private frame = 0;
  ngOnChanges() {
    const {nodes,edges} = arrange(this.graph,this.layout,window.innerWidth<600);
    this.model.updateEdges([]);
    this.model.updateNodes(nodes);
    this.model.updateEdges(edges);
    if (this.active) this.fit();
  }
  init() {
    const v = this.layout.view;
    this.active = true;
    if (v) void this.viewport.setViewport(v.x,v.y,v.scale);
    else this.fit();
  }
  fit(id?: string) {
    cancelAnimationFrame(this.frame);
    this.frame=requestAnimationFrame(()=>void this.viewport.zoomToFit({padding:48,nodeIds:id?[id]:undefined}));
  }
  remember() {
    if (!this.active) return;
    const {x,y,scale}=this.viewport.viewport();
    this.layout.view={x,y,scale};
    this.changed.emit(this.layout);
  }
  moved() {
    for(const n of this.model.getNodes()) this.layout.positions[n.id]={...n.position};
    this.remember();
  }
  highlight(id:string) {
    this.model.updateEdges(edges=>edges.map(e=>({...e,selected:e.id===id || e.source===id || e.target===id})));
  }
  draw(e: EdgeDrawEndedEvent) {
    if (!e.success || !e.edge) return;
    const {id,source,target}=e.edge;
    this.model.updateEdges(edges=>edges.filter(edge=>edge.id!==id));
    this.connect.emit({source,target});
  }
  select(e: SelectionChangedEvent) {
    const id = (e.selectedEdges[0] ?? e.selectedNodes[0])?.id;
    if (id) this.picked.emit(id);
  }
  ngOnDestroy() { this.active=false; cancelAnimationFrame(this.frame); this.model.destroy(); }
}
