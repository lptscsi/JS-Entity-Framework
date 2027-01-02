import { arrange, restoreLayout, Graph } from './diagram';

describe('Archive diagram',()=>{
  const graph:Graph={
    cards:['A','B'].map(id=>({id,label:id,detail:'',icon:'file'})),
    arrows:['AB','AB','BA','AA'].map(([source,target],i)=>({source,target,id:String(i),label:'link'}))
  };
  it('positions shared targets once and preserves parallel, reverse and self arrows',()=>{
    const result=arrange(graph,{positions:{}});
    expect(result.nodes.map(n=>n.id)).toEqual(['A','B']);
    expect(result.edges.map(e=>e.id)).toEqual(['0','1','2','3']);
    expect(result.edges[0].data.positionOnEdge).not.toEqual(result.edges[1].data.positionOnEdge);
    expect(result.edges[3].sourcePort).not.toBe(result.edges[3].targetPort);
  });
  it('restores only visible positions and valid viewport values',()=>{
    const storage=spyOn(Storage.prototype,'getItem').and.returnValue('{');
    expect(restoreLayout('test',['A']).positions).toEqual({});
    const point={x: 2,y: 5}, view={...point,scale: 1};
    storage.and.returnValue(JSON.stringify({positions:{A:point,B:point},view}));
    expect(restoreLayout('test',['A'])).toEqual({positions:{A:point},view});
  });
});
