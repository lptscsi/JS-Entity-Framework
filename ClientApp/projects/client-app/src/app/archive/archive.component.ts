import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Job } from './archive.service';
import { IFieldInfo } from 'jriapp-lib';
import { formatDynamicValue, getEditableFields, getErrorText, toControlValue } from '../../services/dynamic.service';
import { ArchiveService, EventRow, Row, Section, Related, Level, FieldDefinition,
  Draft, Inspection, Mutation, Preview, Version } from './archive.service';

@Component({
  selector: 'app-archive',
  standalone: false,
  providers: [ArchiveService],
  templateUrl: './archive.component.html',
  styleUrls: ['./archive.component.scss']
})
export class ArchiveComponent implements OnInit, OnDestroy {
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;
  @ViewChild('panel') panel!: ElementRef<HTMLDialogElement>;
  get schema() { return this.store.schema; }
  get records() { return this.store.records; }
  get links() { return this.store.links; }
  get navigationId() { return this.store.navigationId; }
  set navigationId(id: number | undefined) { this.store.navigationId = id; }
  get sets() { return this.store.sets; }
  items(name: string) { return this.store.items(name); }
  related(row: Row) { return this.store.related(this.active.set, row['Id']); }
  get entityId() { return this.active.typeId!; }
  get inspections() { return this.store.inspections.get(this.entityId) ?? []; }
  get unresolved() {
    const ids = this.trail.at(-1)?.ids;
    return this.inspections.filter(i => i.issues.length && (!ids || ids.has(i.id)));
  }
  get available() { return this.inspections.filter(i => !i.issues.length && this.rows.some(r => r['Id'] === i.id)); }
  get currentDefinition() { return this.store.definitions.find(d => d.Id === this.entityId); }
  get definitionsForType(): FieldDefinition[] { return JSON.parse(this.currentDefinition?.Fields ?? '[]'); }
  readonly types = ['String', 'Integer', 'Decimal', 'Bool', 'Date', 'DateTime'];
  readonly inputTypes: Record<string, string> = { Integer: 'number', Decimal: 'number', Date: 'date', DateTime: 'datetime-local' };
  active: Section;

  busy = false;
  error = '';
  search = '';
  editing?: Row;
  deleting = false;
  draft: Record<string, any> = {};
  definitions: FieldDefinition[] = [];
  fields: IFieldInfo[] = [];
  choices: Record<string, { id: number, label: string }[]> = {};
  rows: Row[] = [];
  trail: Level[] = [];

  private generation = 0;
  conflict = false;
  recovery?: Record<string, unknown>;
  comparison?: Record<string,unknown>;
  selected = new Set<number>();
  constructor(public store: ArchiveService) { this.active = store.schema[0]; }
  ngOnInit() { void this.reload(); }
  @ViewChild('grid') grid?: ElementRef<HTMLDivElement>;
  get level() { return this.trail.at(-1); }
  get paged() { return !!(this.active.typeId || this.active.link); }
  private searchTimer?: ReturnType<typeof setTimeout>;
  private pageRun = 0;
  ngOnDestroy() { this.generation++; this.pageRun++; clearTimeout(this.searchTimer); this.stopPolling(); }

  private message(e: any) { return e?.error?.message ?? getErrorText(e); }

  async reload(preferred?: string) {
    const generation = ++this.generation;
    clearTimeout(this.searchTimer);
    ++this.pageRun;
    this.busy = true;
    this.error = '';
    this.trail = [];
    this.rows = [];
    try {
      await this.store.reload();
      if (generation !== this.generation) return;
      await this.select([...this.records, ...this.links, ...this.schema].find(s => s.set === preferred)
        ?? this.records[0] ?? this.schema[0]);
    } catch (e) {
      if (generation === this.generation) this.error = this.message(e);
    } finally {
      if (generation === this.generation) this.busy = false;
    }
  }

  private async refresh() {
    if (this.schema.includes(this.active)) return this.reload(this.active.set);
    await this.store.refresh(this.active);
    if (!this.trail.length) return;
    if (this.level?.parent && !this.items(this.active.set).length && !this.search && !this.level.info?.unresolved && !this.level.cursor)
      return this.goUp(this.trail.length-2);
    this.selected.clear();
    this.showLevel();
  }

  drill(row: Row, group: Related) {
    if (this.trail.length>=20) {
      if (confirm('Open this list as a new root?')) return this.select(group.section);
      return;
    }
    const current=this.level!;
    current.search=this.search;
    current.scroll=this.grid?.nativeElement.scrollTop ?? 0;
    current.selected=[...this.selected];
    const name=this.store.label(this.active.set,row);
    this.trail.push({ section:group.section,label:name+' / '+group.section.label,key:group.key,parent:row['Id'],search:'' });
    return this.fetchPage();
  }

  goUp(index: number) {
    this.trail.length=index+1;
    this.store.release(this.trail);
    return this.fetchPage();
  }

  select(section: Section) {
    this.store.release([]);
    this.trail=[{section,label:section.label,search:''}];
    return this.fetchPage();
  }

  async fetchPage(force=false) {
    clearTimeout(this.searchTimer);
    const level=this.level!;
    const run=++this.pageRun;
    this.busy=true;
    this.error='';
    try {
      if (!this.schema.includes(level.section) && !await this.store.page(level,force)) return;
      if (run!==this.pageRun) return;
      this.showLevel();
      this.selected=new Set(level.selected);
      setTimeout(()=>{if(this.grid && this.level===level)this.grid.nativeElement.scrollTop=level.scroll??0;});
    } catch (e) {
      if (run===this.pageRun) { this.rows=[]; this.error=this.message(e); }
    } finally { if (run===this.pageRun) this.busy=false; }
  }

  movePage(direction: number, number=1) {
    const level=this.level!;
    clearTimeout(this.searchTimer);
    const page=direction ? (level.page??1)+direction : number;
    if (!Number.isInteger(page) || page<1 || (!direction && (page-1)*(level.size??50)>10000)) {
      this.error='Enter a positive page within the first 10,000 rows, then use Next.';
      return;
    }
    level.cursor=direction<0?level.info?.previous:direction>0?level.info?.next:undefined;
    level.offset=direction?undefined:(page-1)*(level.size??50);
    level.back=direction<0;
    level.page=page;
    level.selected=[];
    level.scroll=0;
    level.search=this.search;
    return this.fetchPage(true);
  }

  searchChanged() {
    if (!this.paged) return this.filter();
    clearTimeout(this.searchTimer);
    this.searchTimer=setTimeout(()=>void this.movePage(0),this.level?.field?100:300);
  }

  private showLevel() {
    const {section,search}=this.level!;
    this.active = section;
    this.selected.clear();
    this.search = search;
    this.error = '';
    this.fields = getEditableFields(this.sets.get(section.set)?.getFieldInfos() ?? []);
    this.choices = {};
    const options = (set: string) => {
      return this.items(set).map(r => ({ id: r['Id'], label: this.store.label(set,r) + ' (#' + r['Id'] + ')' }));
    };
    if (section.link) {
      this.choices = { SourceId: options('Entity' + section.link['SourceId']), TargetId: options('Entity' + section.link['TargetId']) };
    } else if (section.set === 'Entity') {
      this.choices = { EntityTypeId: options('EntityType') };
    } else if (section.set === 'EntityLink') {
      this.choices = { SourceId: options('Entity'), TargetId: options('Entity'), NavigationId: options('Navigation') };
    } else if (section.set === 'Navigation') {
      this.choices = { RootId: options('Entity') };
    }
    this.filter();
  }

  display(row: Row, field: IFieldInfo): string {
    const key = field.fieldName;
    if (key === 'Fields' && this.active.set === 'Entity')
      return JSON.parse(row['Fields']).map((f: FieldDefinition) => f.fieldName + ' (' + f.dataType + ')').join(', ');
    return this.choices[key]?.find(o => o.id === row[key])?.label ?? formatDynamicValue(row[key], field.dataType);
  }

  fieldLabel(key: string) {
    return this.active.set === 'Entity' && key === 'EntityTypeId' ? 'Entity type' : key;
  }

  filter() {
    if(this.paged) { this.rows=this.items(this.active.set); return; }
    const term = this.search.trim().toLowerCase();
    const ids = this.trail[this.trail.length - 1]?.ids;
    this.rows = this.items(this.active.set).filter(r => (!ids || ids.has(r['Id'])) &&
      (!term || this.fields.some(f => this.display(r, f).toLowerCase().includes(term))));
  }

  open(row?: Row, deleting = false) {
    this.conflict = false;
    this.recovery = undefined;
    this.comparison = undefined;
    this.schemaDraft = undefined;
    this.editing = row;
    this.deleting = deleting;
    this.error = '';
    this.draft = {};
    for (const f of this.fields) {
      const value = row?.[f.fieldName];
      this.draft[f.fieldName] = value == null ? null : toControlValue(value, f.dataType);
    }
    if (this.active.set === 'Entity') {
      this.definitions = row ? (JSON.parse(row['Fields']) as FieldDefinition[]).map(f=>({ ...f, isNullable:f.isNullable!==false })) : [
        { fieldName: 'Id', dataType: 'Integer', isNullable: false, isPrimaryKey: 1, isAutoGenerated: true, isReadOnly: true },
        { fieldName: 'Name', dataType: 'String', isNullable: false, maxLength: 120 }
      ] as FieldDefinition[];
    }
    if (!row && this.active.typeId) {
      for (const f of this.definitionsForType.slice(1)) this.draft[f.fieldName] = f.defaultValue ?? null;
    }
    if (!row && this.active.set === 'EntityLink') this.draft['NavigationId'] = this.navigationId;
    this.editor.nativeElement.showModal();
    if (this.active.link) {
      this.pickerSearch={};
      void this.pick('SourceId');
      void this.pick('TargetId');
    }
  }

  pickerSearch: Record<string,string>={};
  pickerNext: Record<string,string|undefined>={};
  private pickerRun: Record<string,number>={};
  async pick(name:string,next=false) {
    const link=this.active.link!;
    const type=name==='SourceId'?link.SourceId:link.TargetId;
    const run=this.pickerRun[name]=(this.pickerRun[name]??0)+1;
    try {
      const result=await this.store.pick(this.records.find(r=>r.typeId===type)!,this.pickerSearch[name]??'',next?this.pickerNext[name]:undefined);
      if (this.pickerRun[name]!==run) return;
      const selected=this.draft[name];
      if(selected && !result.choices.some(c=>c.id===selected))result.choices.unshift({id:selected,label:'#'+selected});
      this.choices[name]=result.choices;
      this.pickerNext[name]=result.next;
    } catch(e) { this.error=this.message(e); }
  }

  addField() { this.definitions.push({ fieldName: '', dataType: 'String', isNullable: true }); }


  async save() {
    if (this.active.set === 'Entity' && !this.deleting) return this.saveDraft();
    this.busy = true;
    this.error = '';
    try {
      await this.store.save(this.active,this.editing,this.deleting,this.draft);
      this.editor.nativeElement.close();
      await this.refresh();
    } catch (e) {
      this.error = this.message(e);
      this.conflict = this.error.includes('Conflict') && !this.deleting;
    } finally {
      this.busy = false;
    }
  }

  async compareLatest() {
    this.busy = true;
    try {
      await this.mergeLatest();
    } catch (e) {
      this.error = this.message(e);
    } finally {
      this.busy = false;
    }
  }

  private async mergeLatest() {
    const id = this.editing?.['Id'];
    const before = this.definitionsForType;
    const values = this.draft;
    const previous: Record<string,unknown> = this.editing ? Object.fromEntries(this.fields.map(f=>[f.fieldName,this.editing![f.fieldName]])) : {};
    this.recovery = {...values};
    if (this.error.includes('SchemaConflict')) await this.reload(this.active.set);
    else await this.refresh();
    const latest = this.items(this.active.set).find(r=>r['Id']===id);
    if (id && !latest) {
      this.error = 'Copy Original draft values, then cancel. Find #' + id + ' in Needs upgrade or Deleted records. Correct or restore it before reopening Edit.';
      return;
    }
    this.editing = latest;
    this.comparison = {};
    const revised: Record<string,unknown> = {};
    for (const field of this.fields) {
      const name = field.fieldName;
      const key = this.definitionsForType.find(f=>f.fieldName===name)?.fieldId;
      const old = key ? before.find(f=>f.fieldId===key)?.fieldName : name;
      this.comparison[name] = toControlValue(latest?.[name],field.dataType);
      revised[name] = old && values[old] !== toControlValue(previous[old],field.dataType)
        ? values[old] : this.comparison[name];
    }
    this.draft = revised;
    this.error = 'Review the current values before reapplying your changes.';
    this.conflict = false;
  }

  schemaDraft?: Draft;
  versions: Version[] = [];
  preview?: Preview;
  confirmed = false;
  mode = '';
  panelError = '';
  private panelRun = 0;
  panelSearch = '';
  private async present(mode: string, work: () => Promise<void>) {
    const run = ++this.panelRun;
    this.mode = mode;
    this.panelError = '';
    this.panelSearch = '';
    this.busy = true;
    if (!this.panel.nativeElement.open) this.panel.nativeElement.showModal();
    try { await work(); }
    catch (e) { this.panelError = this.message(e); }
    finally { if (this.panelRun===run) this.busy = false; }
  }

  editDraft(d: Draft) {
    this.panel.nativeElement.close();
    this.open(this.store.definitions.find(r => r.Id === d.entity));
    this.schemaDraft = d;
    this.draft = { Name: d.name, EntityTypeId: d.kind };
    this.definitions = structuredClone(d.fields).map(f=>({...f,isNullable:f.isNullable!==false}));
  }

  async saveDraft() {
    this.busy = true;
    try {
      const row = this.editing;
      const fields = this.definitions.map(f => {
        const field = {...f};
        if (field.maxLength == null || field.dataType!=='String') delete field.maxLength;
        if (field.dataType!=='String') delete field.regex;
        if (['String','Bool'].includes(field.dataType)) delete field.range;
        if (field.defaultValue === '' || field.defaultValue == null) delete field.defaultValue;
        else if (['Integer','Decimal'].includes(field.dataType)) {
          const number = Number(field.defaultValue);
          if (!Number.isFinite(number) || (field.dataType === 'Integer' && !Number.isSafeInteger(number)))
            throw new Error('Invalid default for ' + field.fieldName);
          field.defaultValue = number;
        }
        return field;
      });
      const draft = await this.store.post<Draft>('/api/archive-schema/drafts', {
        entity: this.schemaDraft?.entity ?? row?.['Id'] ?? 0, name: this.draft['Name'], kind: this.draft['EntityTypeId'],
        baseRevision: this.schemaDraft?.baseRevision ?? row?.['SchemaRevision'] ?? 0,
        token: this.schemaDraft?.token ?? '00000000-0000-0000-0000-000000000000', fields
      });
      this.store.drafts = [...this.store.drafts.filter(d=>d.entity!==draft.entity),draft];
      this.editor.nativeElement.close();
      await this.previewDraft(draft);
    } catch (e) { this.error = this.message(e); }
    finally { this.busy = false; }
  }

  job?: Job;
  private poll?: ReturnType<typeof setTimeout>;
  private polling=0;
  stopPolling() { clearTimeout(this.poll); this.polling++; }

  previewDraft(draft: Draft) {
    this.schemaDraft=draft;
    this.preview=undefined;
    this.job=undefined;
    this.confirmed=false;
    this.versions=[];
    return this.present('Preview',async()=>{
      this.versions=await this.store.versions(draft.entity);
      await this.checkJob('start');
    });
  }

  async checkJob(command:string) {
    this.stopPolling();
    const run=this.polling;
    const draft=this.schemaDraft!;
    this.panelError='';
    try {
      const job=await this.store.job(draft.entity,command,draft.token);
      if(run!==this.polling)return;
      this.job=job;
      if(job.stage==='Ready') {
        const preview=await this.store.get<Preview>('/api/archive-schema/preview/'+draft.entity);
        if(preview.draft.token!==draft.token)throw new Error('Refresh the changed draft.');
        if(run===this.polling)this.preview=preview;
      } else if(['Scanning','Indexing'].includes(job.stage)) {
        this.poll=setTimeout(()=>void this.checkJob('status'),900);
      } else this.panelError=job.error??'';
    } catch(e) {this.panelError=this.message(e);}
  }

  async publish() {
    const p = this.preview!;
    await this.present('Preview',async () => {
      await this.store.post('/api/archive-schema/publish/' + p.draft.entity, {
        token: p.draft.token, baseRevision: p.draft.baseRevision, preview: p.preview, acknowledged: p.affected
      });
      this.panel.nativeElement.close();
      await this.reload('Entity');
    });
  }

  showVersions(row: Row) {
    this.editing = row;
    this.versions = [];
    return this.present('Versions',async () => { this.versions = await this.store.versions(row['Id']); });
  }

  fromVersion(version: Version) {
    this.panel.nativeElement.close();
    this.open(this.editing);
    this.definitions = structuredClone(version.fields);
    this.draft['Name'] = version.name;
  }

  changes(before: FieldDefinition[], after: FieldDefinition[]) {
    const describe = (fields: FieldDefinition[], id: string | undefined) => {
      const index = fields.findIndex(f=>f.fieldId===id);
      if (index<0) return 'Absent';
      const f=fields[index];
      return [index + '. ' + f.fieldName, f.dataType, f.isNullable===false?'required':'optional', f.maxLength,
        f.regex, f.range, f.defaultValue==null?'':'default '+ f.defaultValue, f.display?'display':'',f.rule,f.index].filter(Boolean).join(' · ');
    };
    return [...new Set([...before,...after].map(f=>f.fieldId).filter(Boolean))]
      .map(id=>({id,before:describe(before,id),after:describe(after,id)})).filter(c=>c.before!==c.after);
  }

  events: EventRow[] = [];
  historyId = 0;
  currentRevision = 0;
  more = false;
  focus?: EventRow;
  other?: EventRow;
  originalNames: string[] = [];
  history(id: number, current: number, append = false) {
    this.historyId = id;
    this.currentRevision = current;
    if (!append) { this.events=[]; this.other=undefined; this.focus=undefined; }
    return this.present('History', async () => {
      this.versions = await this.store.versions(this.entityId);
      const page = await this.store.get<{page: EventRow[],more:boolean}>(
        this.store.url + '/history/' + this.entityId + '/' + id + '?offset=' + this.events.length);
      this.events.push(...page.page);
      this.more = page.more;
      if (page.page.length) await this.viewOriginal(page.page[0]);
    });
  }

  async viewOriginal(event: EventRow) {
    this.focus = event;
    this.originalNames = [];
    try {
      const fields = await this.store.original(this.entityId,event.entry.schema);
      if (this.focus===event) this.originalNames = fields.map(f=>f.fieldName);
    } catch (e) { this.panelError = this.message(e); }
  }

  async edgePage(event: EventRow,step:number) {
    const starts=event.edgeStarts??[0];
    const next=step>0?[...starts,event.edges.at(-1)!.edge]:starts.slice(0,-1);
    this.busy=true;
    try {
      event.edges=await this.store.get<EventRow['edges']>(this.store.url+'/edges/'+this.entityId+'/'+this.historyId+'/'+event.entry.change+'?after='+next.at(-1));
      event.edgeStarts=next;
    } catch(e) {this.panelError=this.message(e);}
    finally {this.busy=false;}
  }

  compareValues() {
    const columns = (event?: EventRow) => this.versions.find(v=>v.revision===event?.entry.schema)?.fields.slice(1) ?? [];
    const value = (event: EventRow | undefined,id: string) => {
      const f = columns(event).find(c=>c.fieldId===id);
      if (!event || !f) return 'Absent';
      const values = event.entry.values;
      return f.fieldName+' · '+(id in values ? JSON.stringify(values[id]) : 'Absent');
    };
    return [...new Set([...columns(this.focus),...columns(this.other)].map(f=>f.fieldId!))]
      .map(id=>({id,left:value(this.focus,id),right:value(this.other,id)}));
  }

  queue: Inspection[] = [];
  pending: Mutation[] = [];
  report: string[] = [];
  corrections: Record<string,any> = {};
  target?: Inspection;
  restoreFrom = 0;
  list(deleted: boolean) {
    this.queue = [];
    return this.present(deleted?'Deleted records':'Needs upgrade',async () => {
      await this.queuePage();
    });
  }
  queueAfter=[0];
  async queuePage(direction=0) {
    if(!direction)this.queueAfter=[0];
    else if(direction>0)this.queueAfter.push(this.queue.at(-1)!.id);
    else this.queueAfter.pop();
    const args=new URLSearchParams({deleted:String(this.mode==='Deleted records'),after:String(this.queueAfter.at(-1)),search:this.panelSearch});
    if(this.level && this.mode!=='Deleted records')for(const [k,v] of Object.entries(this.store.scope(this.level)))args.set(k,String(v));
    try { this.queue=await this.store.inspect(this.entityId,'?'+args); }
    catch(e) {this.panelError=this.message(e);}
  }
  correct(row: Inspection, restoreFrom=0) {
    this.target = row;
    this.restoreFrom = restoreFrom;
    this.mode = restoreFrom ? 'Restore' : 'Upgrade';
    this.panelError = '';
    this.corrections = {};
    if (!this.panel.nativeElement.open) this.panel.nativeElement.showModal();
  }
  async restore() {
    const rev = this.focus!.entry.revision;
    try {
      const [row] = await this.store.inspect(this.entityId,'?id='+this.historyId+'&revision='+rev);
      this.correct({...row,revision:this.currentRevision},rev);
    } catch (e) { this.panelError = this.message(e); }
  }
  plan(rows = this.available.filter(i=>this.selected.has(i.id))) {
    this.pending = rows.map(r=>({id:r.id,revision:r.revision,schema:r.published,values:{},operation:'Upgrade'}));
    this.report=[];
    this.panelError='';
    this.mode='Upgrade selected';
    if (!this.panel.nativeElement.open) this.panel.nativeElement.showModal();
  }
  existingDraft(row?: Row) { return this.store.drafts.find(d=>d.entity===row?.['Id']); }
  async discard(draft: Draft) {
    if (!confirm('Discard the draft for '+draft.name+'?')) return;
    try { await this.store.discard(draft); } catch (e) { this.error=this.message(e); }
  }
  setDisplay(field: FieldDefinition) { this.definitions.slice(1).forEach(f=>f.display=f===field); }
  moveUp(index: number) {
    this.definitions.splice(index-1,0,...this.definitions.splice(index,1));
  }
  resetType(field: FieldDefinition) {
    delete field.index;
    delete field.defaultValue;
    delete field.rule;
    delete field.regex;
    delete field.range;
    delete field.maxLength;
  }
  selectAvailable() { this.selected=new Set(this.available.map(r=>r.id)); }
  single(row: Row) { this.correct(this.available.find(i=>i.id===row['Id'])!); }
  async retry() {
    this.busy = true;
    try {
      const target = this.pending[0].schema;
      const versions = await this.store.versions(this.entityId);
      if (versions.at(-1)?.revision !== target) {
        this.panelError = 'Schema changed. Close this window, refresh the archive and review the new version.';
        return;
      }
      await this.refresh();
      this.pending = this.pending.flatMap(item => {
        const row = this.inspections.find(r => r.id === item.id);
        if (row && !row.issues.length && row.published === target) return [{...item, revision: row.revision}];
        this.report.push('Skipped #' + item.id + (row ? ' · review Needs upgrade' : ' · already current or deleted'));
        return [];
      });
      this.panelError = '';
      if (!this.pending.length) this.mode = 'Results';
    } catch (e) { this.panelError = this.message(e); }
    finally { this.busy = false; }
  }
  correctionType(id: string) {
    return this.definitionsForType.find(f=>f.fieldId===id)?.dataType ?? 'String';
  }
  async apply() {
    if (this.mode!=='Upgrade selected') {
      const t=this.target!;
      const values: Record<string,unknown> = {};
      for (const issue of t.issues) {
        const field = this.definitionsForType.find(f=>f.fieldId===issue.fieldId)!;
        const raw = this.corrections[issue.fieldId];
        values[issue.fieldId] = raw==null || raw==='' ? null : ['Decimal','Integer'].includes(field.dataType)
          ? Number(raw) : field.dataType==='Bool' ? raw==='true' : raw;
      }
      this.report=[];
      this.pending=[{id:t.id,revision:t.revision,schema:t.published,values,
        operation:this.restoreFrom?'Restore':'Upgrade',restoreFrom:this.restoreFrom}];
    }
    this.busy=true;
    this.panelError='';
    try {
      while (this.pending.length) {
        const batch=this.pending.slice(0,20);
        const saved=await this.store.post<{id:number;changed:boolean}[]>(this.store.url+'/upgrade/'+this.entityId,batch);
        for (const r of saved) {
          this.report.push((r.changed?'Committed #':'Skipped #')+r.id);
          this.selected.delete(r.id);
        }
        this.pending.splice(0,batch.length);
      }
      this.mode='Results';
    } catch (e) {
      this.panelError=this.message(e);
      this.report.push((this.panelError.includes('Conflict')?'Conflicted batch ':'Failed batch ')+this.pending.slice(0,20).map(p=>p.id).join(', '));
    } finally {
      try { await this.refresh(); } catch (e) { this.panelError=this.message(e); }
      this.busy=false;
    }
  }
}
