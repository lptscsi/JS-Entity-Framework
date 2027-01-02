import { AttachmentComponent } from './attachment.component';
import { ArchiveComponent } from './archive.component';
import { ArchiveService } from './archive.service';

describe('Archive attachment',()=>{
  it('releases preview URLs and drops late data when switching records', async()=>{
    const control=new AttachmentComponent(null!);
    control.preview='blob:old';
    const release=spyOn(URL,'revokeObjectURL');
    let complete!:(r:Response)=>void;
    spyOn(window,'fetch').and.returnValues(new Promise<Response>(resolve=>complete=resolve),
      Promise.resolve(new Response(null,{status:204})));
    const previous=control.ngOnChanges();
    await control.ngOnChanges();
    complete(new Response(JSON.stringify({name:'old'})));
    await previous;
    expect(release).toHaveBeenCalledWith('blob:old');
    expect(control.file).toBeUndefined();
    expect(control.message).toBe('No attachment');
    control.preview='blob:new';
    control.ngOnDestroy();
    expect(release).toHaveBeenCalledWith('blob:new');
  });
  it('aligns renamed and removed fields independently of the order of revisions',()=>{
    const host=new ArchiveComponent(new ArchiveService(null!));
    host.versions=[{revision:1,fields:[{},{fieldId:'a',fieldName:'Old'},{fieldId:'b',fieldName:'Removed'}]},
      {revision:3,fields:[{},{fieldId:'a',fieldName:'New'}]}] as any;
    host.focus={entry:{schema:3,values:{a:'current'}}} as any;
    host.other={entry:{schema:1,values:{a:'previous',b:null}}} as any;
    expect(host.compareValues()).toEqual([
      {id:'a',left:'New · "current"',right:'Old · "previous"'},
      {id:'b',left:'Absent',right:'Removed · null'}]);
  });
});
