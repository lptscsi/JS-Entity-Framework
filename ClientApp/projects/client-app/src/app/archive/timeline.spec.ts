import { ArchiveComponent } from './archive.component';

it('matches published fields by ID even through renames and conversion',()=>{
  const old={fieldName:'Name',fieldId:'1',isNullable:true,dataType:'String'};
  const changes=ArchiveComponent.prototype.changes([old,{...old,fieldId:'2'}],
    [{...old,fieldName:'Number',dataType:'Integer',isNullable:false,defaultValue:1,index:'btree'},{...old,fieldId:'3'}]);
  expect(changes.map(c=>c.kind)).toEqual(['Renamed, Type, Optionality, Default, Index','Removed','Added']);
});
