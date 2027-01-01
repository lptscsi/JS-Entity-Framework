import { HttpClient } from '@angular/common/http';
import { DbSet } from 'jriapp-lib';
import { ArchiveComponent } from './archive.component';

import { ArchiveService } from './archive.service';

describe('Archive store navigation', () => {
  const service = () => new ArchiveService(jasmine.createSpyObj<HttpClient>('http', ['get', 'post']));

  it('resolves creators by relation and designated field after a translation', () => {
    const store = service();
    store.records = [{ set:'Entity1', typeId:1, label:'Autor', icon:'' }, { set:'Entity2', typeId:2, label:'Case', icon:'' }];
    store.links = [{ set:'Link3', label:'Verfasst von', icon:'',
      link: { Id: 3, SourceId: 2, TargetId: 1, Relation:'created-by' } as any }];
    store.sets.set('Entity', {items:[{Id:1, Fields:'[{"fieldName":"Email"},{"fieldName":"FullName","display":true}]'}]} as any);
    store.sets.set('Entity1', {items:[{Id:7,Email:'test',FullName:'Ada'}]} as any);
    store.sets.set('Link3', {items:[{SourceId:4,TargetId:7}]} as any);
    store['indexRelations']([{parent: 4, link: 3, incoming:false,child: 7,label:'Ada'},{parent: 7,link: 3,incoming:true,child: 4}]);
    expect(store.related('Entity2',4)[0].label).toContain('Ada');
    expect(store.related('Entity1',7)[0].key).toBe('Link3/true');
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
    page.pending = [3,4].map(id=>({id,revision:1,schema:2,operation:'Upgrade',values:{}}));
    page.report = ['Committed #2'];
    spyOn(store,'versions').and.resolveTo([{revision:2,name:'Case',fields:[]}]);
    spyOn(store,'refresh').and.resolveTo();
    store.inspections.set(2,[{id:4,revision:3,published:2,issues:[]} as any]);
    await page.retry();
    expect(page.report[0]).toBe('Committed #2');
    expect(page.pending.map(r=>[r.id,r.revision])).toEqual([[4,3]]);
    page.ngOnDestroy();
  });

  it('pins ancestor contexts even when a cycle visits the same set', async () => {
    const store=service();
    const page=new ArchiveComponent(store);
    const section={set:'Entity1',typeId: 1,label:'Case',icon:''};
    let index=0;
    const request=spyOn<any>(store,'request').and.callFake(async()=>{
      const set={items:[{Id:++index}],getFieldInfos:()=>[]};
      return {ctx:{dispose:()=>{},dbSets:{getDbSet:()=>set}},set,info:{related:[]}};
    });
    await page.select(section);
    page.search='abc';
    page.selected.add(1);
    await page.drill(page.rows[0],{section,key:'Link1/true',label:'Related',ids:new Set([2])});
    expect(page.rows[0]['Id']).toBe(2);
    await page.goUp(0);
    expect(page.rows[0]['Id']).toBe(1);
    expect(page.search).toBe('abc');
    expect(page.selected.has(1)).toBeTrue();
    expect(request).toHaveBeenCalledTimes(2);
    store.ngOnDestroy();
  });
});
