import { TestBed } from '@angular/core/testing';
import { ArchiveService } from '../archive.service';
import { ArchiveComponent } from '../archive.component';
import { Branches } from './branches';
import { ConnectionComponent, endpoints } from './connection.component';
import { BrowserComponent } from './browser.component';

describe('Record relationships',()=>{
  const section={set:'Entity2',typeId:2,label:'Case',icon:'folder'};
  const anchor={section,id:'case',label:'Case'};
  const other={set:'Entity3',typeId:3,label:'Contract',icon:'file'};
  const link={set:'Link2',link:{SourceId:2,TargetId:3,Id:2,Relation:'contains'}};
  const page=()=>({ctx:{dispose:jasmine.createSpy(),rows:[]}});
  function setup(){
    const save=jasmine.createSpy().and.resolveTo({});
    const request=jasmine.createSpy().and.callFake(async()=>page());
    const store={request,save,links:[link],records:[section,other],label:()=>'',pick:async()=>({choices:[]})};
    TestBed.configureTestingModule({providers:[Branches,{provide:ArchiveService,useValue:store},
      {provide:ArchiveComponent,useValue:{}}]});
    const editor=TestBed.runInInjectionContext(()=>new ConnectionComponent());
    editor.intent={anchor,action:'Link'};
    editor.ngOnInit();
    return {editor,save,request};
  }
  it('orders the same junction consistently from both endpoints',()=>{
    expect(endpoints('case','contract',false)).toEqual(endpoints('contract','case',true));
  });
  it('switches at 101, keeps unknown totals bounded and never edits a group',()=>{
    setup();
    const browser=TestBed.runInInjectionContext(()=>new BrowserComponent());
    Object.assign(browser.store,{collections:true,aggregateGraph:true});
    const g:any={total:100,level:{key:'Link2/false',label:'Contains'},rows:[]};
    expect(browser.large(g)).toBeFalse();
    g.total=null;
    expect(browser.large(g)).toBeTrue();
    g.total=101;
    expect(browser.large(g)).toBeTrue();
    const center:any={id:'owner',branch:{level:{section}},row:{Revision:1},groups:[g]};
    g.owner=center;
    browser.showGraph(center);
    expect(browser.graph.cards.length).toBe(2);
    expect(browser.aggregates.size).toBe(1);
    browser.propose('owner',browser.graph.cards[1].id);
    expect(browser.drop).toBeUndefined();
    center.groups=Array.from({ length: 21 },(_,i)=>({...g,level:{key:'Link'+i+'/false',label:'Group '+i}}));
    browser.draw();
    expect(browser.aggregates.size).toBe(20);
    browser.groupPage(1);
    expect(browser.aggregates.size).toBe(1);
  });
  it('bounds displayed edges and nodes with a shared target',()=>{
    setup();
    const browser=TestBed.runInInjectionContext(()=>new BrowserComponent());
    const item=(id:string)=>({id,label:id,branch:{level:{section}},row:{Revision: 1},groups:[]});
    const center:any=item('center');
    const targets=Array.from({length: 125},(_,i)=>item(String(i)));
    const branch={page:{info:{}},rows:targets,level:{key:'Link2/false'}};
    const opened=browser['opened'];
    for(const node of [center,...targets.slice(0,4)]){
      node.groups.push(branch);
    }
    opened.add(branch as any);
    browser.center=center;
    browser.draw();
    expect(browser.graph.cards.length).toBe(100);
    expect(browser.graph.arrows.length).toBe(200);
    expect(browser.partial).toBeTrue();
  });
  it('blocks replay until membership is checked and retains the created UUID',async()=>{
    const {editor,save}=setup();
    await editor.change();
    editor.choice='new-uuid';
    editor.created=true;
    save.and.rejectWith(Error('Lost response'));
    await editor.save();
    await editor.save();
    expect(save).toHaveBeenCalledTimes(1);
    expect(editor.review).toBeTrue();
    await editor.recheck();
    expect(editor.choice).toBe('new-uuid');
    expect(editor.review).toBeFalse();
    expect(save).toHaveBeenCalledTimes(1);
    save.and.resolveTo({});
    await editor.save();
    expect(save.calls.mostRecent().args[3]).toEqual({SourceId:'case',TargetId:'new-uuid'});
    editor.ngOnDestroy();
  });
  it('never retries a link already present after response loss',async()=>{
    const {editor,save,request}=setup();
    await editor.change();
    editor.choice='saved';
    editor.review=true;
    request.and.resolveTo({ctx:{rows:[{}],dispose:jasmine.createSpy()}});
    await editor.recheck();
    await editor.save();
    expect(editor.error).toContain('Already linked');
    expect(save).not.toHaveBeenCalled();
    editor.ngOnDestroy();
  });
  it('cuts off recursion at the ancestor and at depth twenty',()=>{
    setup();
    const browser=TestBed.runInInjectionContext(()=>new BrowserComponent());
    let owner:any;
    function make(id:string){
      const b:any={owner,level:{section},page:{info:{related:[{parent:id,link:2,incoming:false}]}}};
      return browser.make(b,{Id:id} as any);
    }
    owner=make('case');
    expect(make('case').ancestor).toBe(owner);
    expect(make('case').groups).toEqual([]);
    for(let i=1;i<20;i++)owner=make(String(i));
    expect(owner.groups).toEqual([]);
  });
});
