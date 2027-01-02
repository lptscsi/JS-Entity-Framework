import { ArchiveComponent } from './archive.component';
import { ArchiveService } from './archive.service';

describe('Workspace transitions', () => {
  const id = '01900000-0000-7000-8000-000000000016';
  function subject() {
    const host = new ArchiveComponent(new ArchiveService(null!));
    return host.workspace;
  }
  it('preserves the path and ID across views without retaining the row', () => {
    const workspace = subject();
    const path = [{parent:'case-a',key:'Link2/false'}];
    workspace.select(1,3,id,path);
    for (const view of ['tree','graph','table'] as const) {
      workspace.switchView(view);
      expect(workspace.selection).toEqual({navigation:1, entity:3, id, path});
    }
    workspace.select(1,3,id,[{parent:'case-b',key:'Link2/false'}]);
    expect(workspace.selection?.path[0].parent).toBe('case-b');
  });
  it('clears selection on a navigation change', () => {
    const workspace = subject();
    workspace.select(1,3,id,[]);
    workspace.reset();
    expect(workspace.selection).toBeUndefined();
  });

  it('keeps unsaved changes on Stay or failed save, then allows discard', async () => {
    const host = new ArchiveComponent(new ArchiveService(null!));
    const editor = document.createElement('dialog');
    editor.append(document.createElement('form'));
    const guard = document.createElement('dialog');
    document.body.append(editor, guard);
    try {
      host.editor = {nativeElement:editor};
      host.guard = {nativeElement:guard};
      host.open();
      expect(await host.canLeave()).toBeTrue();
      host.draft['Title'] = 'Uncommitted';
      const event = new Event('beforeunload', {cancelable:true});
      host.beforeUnload(event as BeforeUnloadEvent);
      expect(event.defaultPrevented).toBeTrue();
      const stay = host.canLeave();
      await host.resolveEdit('stay');
      expect(await stay).toBeFalse();
      spyOn(host.store, 'save').and.rejectWith(new Error('Failed'));
      host.active = {set:'Entity3', typeId: 3, label:'Contract', icon:''};
      const save = host.canLeave();
      await host.resolveEdit('save');
      expect(await save).toBeFalse();
      expect(host.draft['Title']).toBe('Uncommitted');
      const discard = host.canLeave();
      await host.resolveEdit('discard');
      expect(await discard).toBeTrue();
    } finally { editor.remove(); guard.remove(); }
  });

  it('continues resizing with storage disabled', () => {
    spyOn(Storage.prototype,'getItem').and.throwError('Disabled');
    spyOn(Storage.prototype,'setItem').and.throwError('Disabled');
    const workspace = subject();
    workspace.resize(330);
    expect(workspace.width).toBe(330);
  });
});
