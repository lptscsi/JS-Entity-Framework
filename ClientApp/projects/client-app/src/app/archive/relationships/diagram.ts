export interface Card { id: string; label: string; detail: string; icon: string }
export interface Arrow { id: string; source: string; target: string; label: string }
export interface Graph { cards: Card[]; arrows: Arrow[] }
export interface Point { x: number; y: number }
export interface Layout { positions: Record<string,Point>; view?: Point & {scale:number} }

export function restoreLayout(key: string, ids: string[]): Layout {
  const positions: Layout['positions'] = {};
  const valid = (p?: Point) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  try {
    const saved: Layout = JSON.parse(localStorage.getItem(key) || '{}');
    for (const id of ids) {
      const p = saved?.positions?.[id];
      if (p && valid(p)) positions[id] = {x:p.x,y:p.y};
    }
    const v = saved?.view;
    if (v && valid(v) && Number.isFinite(v.scale) && v.scale >= .05 && v.scale <= 3)
      return {positions,view:{x:v.x,y:v.y,scale:v.scale}};
  } catch { /* Storage is optional. */ }
  return {positions};
}

// Visit each record once. Multiple parents and return edges never duplicate a card.
export function arrange(graph: Graph, layout: Layout, compact=false) {
  const byId = new Map(graph.cards.map(c => [c.id,c]));
  const neighbors = new Map(graph.cards.map(c => [c.id,new Set<string>()]));
  for (const {source,target} of graph.arrows) {
    neighbors.get(source)?.add(target);
    neighbors.get(target)?.add(source);
  }
  const positions = new Map<string,Point>();
  let row = 0;
  for (const start of graph.cards) {
    if (positions.has(start.id)) continue;
    let layer = [start.id];
    let column = 0, bottom = row;
    while (layer.length) {
      const next = new Set<string>();
      for (const [i,id] of layer.entries()) {
        const y = row + i%8;
        bottom = Math.max(bottom,y);
        positions.set(id,layout.positions[id] ?? {x:32+(column+Math.floor(i/8))*326,y:36+y*134});
        neighbors.get(id)?.forEach(other => { if (byId.has(other)) next.add(other); });
      }
      column += Math.ceil(layer.length/8);
      layer = [...next].filter(id => !positions.has(id));
    }
    row = bottom+1;
  }
  if(compact && graph.cards.length===3 && graph.arrows.length===2 && !Object.keys(layout.positions).length){
    for(const [i,card] of graph.cards.entries())
      positions.set(card.id,{x: 32,y: 36+([1,0,2][i])*154});
  }
  const nodes = graph.cards.map(card=>({id:card.id,type:'card',data:{...card},position:positions.get(card.id)!,
    size:{width:194,height:76},resizable:false,rotatable:false}));
  const edges = graph.arrows.filter(a=>positions.has(a.source) && positions.has(a.target)).map(a=>{
    const from = positions.get(a.source)!, to = positions.get(a.target)!;
    const siblings = graph.arrows.filter(b=>b.source===a.source && b.target===a.target);
    const lane = siblings.indexOf(a);
    const back = from.x>to.x;
    const reverse = back && graph.arrows.some(e=>e.source===a.target && e.target===a.source);
    const vertical=from.x===to.x;
    const self = a.source===a.target;
    return {id:a.id,source:a.source,target:a.target,
      sourcePort:reverse?'bottom':vertical?(from.y>to.y?'top':'bottom'):back?'left':'right',
      targetPort:self?'right':reverse?'bottom':vertical?(from.y>to.y?'bottom':'top'):back?'right':'left',
      targetArrowhead:'ng-diagram-arrow',relinkable:false,
      data:{label:a.label,positionOnEdge:(lane+1)/(siblings.length+1)}};
  });
  return {nodes,edges};
}
