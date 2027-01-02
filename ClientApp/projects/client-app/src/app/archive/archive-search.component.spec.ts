import { ArchiveSearchComponent } from './archive-search.component';
import { ArchiveService, FieldDefinition } from './archive.service';

describe('Archive search', () => {
  function create(fields: FieldDefinition[]) {
    const store = {navigationId: 1, definitions:[{Id: 3, Fields: JSON.stringify(fields)}]};
    const search=new ArchiveSearchComponent(store as unknown as ArchiveService);
    search.level={section:{set:'Entity3',label:'Contract',icon:'',typeId: 3},label:'Contract',search:''};
    search.ngOnChanges();
    return search;
  }
  const title={fieldId:'stable',fieldName:'Title',dataType:'String',index:'btree',isNullable:false};
  it('resolves a renamed field and refuses incompatible searches',()=>{
    const search=create([title]);
    search.restore({name:'Test',types:{stable:'String'},query:{version: 1,
      root:{mode:'all',children:[{fieldId:'stable',op:'eq',value:'Title'}]}}});
    const renamed=create([{...title,fieldName:'Subject'}]);
    const item={name:'Test',types:{stable:'String'},query:{version: 1 as const,root:search.root}};
    renamed.restore(item);
    expect(renamed.field(renamed.root.children![0].fieldId)?.fieldName).toBe('Subject');
    const changed=create([{...title,dataType:'Integer'}]);
    changed.restore(item);
    expect(changed.message).toContain('changed');
    expect(changed.root.children).toEqual([]);
  });
  it('disables expensive matches on large branches and clears the query',()=>{
    const search=create([title]);
    search.level.key='Link2/false';
    search.level.info={visibleTotal:100000,generation:1,related:[],unresolved:false};
    search.add(search.root);
    search.root.children![0].op='contains';
    const emit=spyOn(search.applyQuery,'emit');
    search.apply();
    expect(emit).not.toHaveBeenCalled();
    search.clear();
    expect(emit).toHaveBeenCalledWith(undefined);
    expect(search.root.children).toEqual([]);
  });
});
