import { HttpClient } from '@angular/common/http';
import { DbSet } from 'jriapp-lib';
import { ArchiveComponent } from './archive.component';

import { ArchiveService } from './archive.service';

describe('Archive store navigation', () => {
  const first = '01900000-0000-7000-8000-000000000004';
  const second = '01900000-0000-7000-8000-000000000007';
  const service = () => new ArchiveService(jasmine.createSpyObj<HttpClient>('http', ['get', 'post']));

  it('refuses to launch stale exercises after a fixture reset', async () => {
    const store = service();
    const page = new ArchiveComponent(store);
    page.fixture = {runId: 'old'} as any;
    spyOn(store, 'get').and.resolveTo({runId: 'new'});
    const read = spyOn(page, 'fetchPage');
    await page.launch(page.scenarios[0]);
    expect(page.guideMessage).toContain('dataset changed');
    expect(read).not.toHaveBeenCalled();
  });

  it('resolves creators by relation and designated field after a translation', () => {
    const store = service();
    store.records = [{ set:'Entity1', typeId:1, label:'Autor', icon:'' }, { set:'Entity2', typeId:2, label:'Case', icon:'' }];
    store.links = [{ set:'Link3', label:'Verfasst von', icon:'',
      link: { Id: 3, SourceId: 2, TargetId: 1, Relation:'created-by' } as any }];
    store.sets.set('Entity', {items:[{Id:1, Fields:'[{"fieldName":"Email"},{"fieldName":"FullName","display":true}]'}]} as any);
    store.sets.set('Entity1', {items:[{Id:second,Email:'test',FullName:'Ada'}]} as any);
    store.sets.set('Link3', {items:[{SourceId:first,TargetId:second}]} as any);
    store['indexRelations']([{parent: first, link: 3, incoming:false,child: second,label:'Ada'},{parent: second,link: 3,incoming:true,child: first}]);
    expect(store.related('Entity2',first)[0].label).toContain('Ada');
    expect(store.related('Entity1',second)[0].key).toBe('Link3/true');
    store.ngOnDestroy();
  });

  it('ignores a query completed after disposal', async () => {
    const store = service();
    const query = {load: async () => store.ngOnDestroy()};
    const ctx = {dbSets:{getDbSet:()=>({ createQuery:()=>query })}};
    await store['load'](ctx as any,[{set:'Entity1',label:'Old',icon:''}]);
    expect(store.sets.size).toBe(0);
  });

  it('keeps committed IDs and retries only outstanding revisions', async () => {
    const store = service();
    const page = new ArchiveComponent(store);
    page.active = {set:'Entity2',typeId:2,label:'Case',icon:''};
    page.pending = [first,second].map(id=>({id,revision:1,schema:2,operation:'Upgrade',values:{}}));
    page.report = ['Committed #2'];
    spyOn(store,'versions').and.resolveTo([{revision:2,name:'Case',fields:[]}]);
    spyOn(store,'refresh').and.resolveTo();
    store.inspections.set(2,[{id:second,revision:3,published:2,issues:[]} as any]);
    await page.retry();
    expect(page.report[0]).toBe('Committed #2');
    expect(page.pending.map(r=>[r.id,r.revision])).toEqual([[second,3]]);
    page.ngOnDestroy();
  });

  it('disposes every evicted page and retains five recent results through 1000 jumps', async () => {
    const store = service();
    const level = {section:store.schema[0],label:'Rows',search:'',page: 1};
    const dispose = jasmine.createSpy();
    spyOn<any>(store,'request').and.callFake(async () => ({
      ctx:{dispose,set:{items:[]}}, info:{generation: 1,related:[]}
    }));
    for (let i=1;i<=1000;i++) {
      level.page=i;
      await store.page(level,true);
    }
    expect(store['pages'].size).toBe(1);
    expect(store['recent'].size).toBe(5);
    expect(dispose).toHaveBeenCalledTimes(994);
    store.ngOnDestroy();
    expect(dispose).toHaveBeenCalledTimes(1000);
  });

  it('keeps removed and retyped values for review while carrying a renamed field by ID', async () => {
    const store = service();
    const page = new ArchiveComponent(store);
    page.active = {set:'Entity1',typeId: 1,label:'Case',icon:''};
    page.draft = {Old:'edited',Removed:'copy',Changed:'text'};
    const field = (fieldId:string,fieldName:string,dataType='String') => ({fieldId,fieldName,dataType});
    const before = [field('a','Old'),field('b','Removed'),field('c','Changed')];
    const after = [field('a','New'),field('c','Changed','Integer')];
    let active = before;
    spyOnProperty(page,'definitionsForType').and.callFake(()=>active as any);
    spyOn<any>(page,'refresh').and.callFake(async () => {
      active = after;
      page.fields = after as any;
    });
    await page.compareLatest();
    expect(page.incompatible).toEqual(['Removed','Changed']);
    expect(page.draft['New']).toBe('edited');
    expect(page.draft['Changed']).not.toBe('text');
    expect(page.recovery?.['Removed']).toBe('copy');
    store.ngOnDestroy();
  });

  it('pins ancestor results even when a cycle visits the same set', async () => {
    const store=service();
    const page=new ArchiveComponent(store);
    const section={set:'Entity1',typeId: 1,label:'Case',icon:''};
    let index=0;
    const request=spyOn<any>(store,'request').and.callFake(async()=>{
      const set={items:[{Id:[first,second][index++]}],getFieldInfos:()=>[]};
      return {ctx:{dispose:()=>{},set},set,info:{related:[]}};
    });
    await page.select(section);
    page.search='abc';
    page.selected.add(first);
    await page.drill(page.rows[0],{section,key:'Link1/true',label:'Related',ids:new Set([second])});
    expect(page.rows[0]['Id']).toBe(second);
    await page.goUp(0);
    expect(page.rows[0]['Id']).toBe(first);
    expect(page.search).toBe('abc');
    expect(page.selected.has(first)).toBeTrue();
    expect(request).toHaveBeenCalledTimes(2);
    store.ngOnDestroy();
  });
});
