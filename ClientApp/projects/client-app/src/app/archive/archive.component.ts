import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Job } from './archive.service';
import { Workspace } from './workspace';
import { HostListener } from '@angular/core';
import { Fixture, Scenario, scenarios } from './scenarios';
import { IFieldInfo, ServiceFailure } from 'jriapp-lib';
import { formatDynamicValue, getEditableFields, getErrorText, toControlValue } from '../../services/dynamic.service';
import { ArchiveService, EventRow, Row, Section, Related, Level, FieldDefinition,
  Draft, Inspection, Mutation, Preview, Version } from './archive.service';

/** Coordinates archive navigation, editing and version review for a component-scoped archive service. */
@Component({
  selector: 'app-archive',
  standalone: false,
  providers: [ArchiveService],
  templateUrl: './archive.component.html',
  styleUrls: ['./archive.component.scss']
})
export class ArchiveComponent implements OnInit, OnDestroy {
  readonly tableOnly=new URLSearchParams(location.search).get('relationships')==='off';
  designer?: import('@angular/core').Type<unknown>;
  browser?: import('@angular/core').Type<unknown>;
  branchEdit?: {ctx:import('./archive.service').ArchivePage;done:(row:Row)=>void};
  readonly workspace = new Workspace();
  navigationOpen = false;
  private transition = 0;
  private origin?: HTMLElement;
  get detailRow() {
    return this.rows.find(row => row['Id'] === this.workspace.selection?.id);
  }
  inspect(row: Row, origin?: HTMLElement) {
    this.origin = origin;
    this.workspace.select(this.navigationId!, this.entityId, row['Id'],
      this.trail.filter(level => level.key && level.parent)
        .map(level => ({parent:level.parent!, key:level.key!})));
    this.workspace.query = this.search;
    setTimeout(() => document.getElementById('record-details')?.focus());
  }
  async closeDetails() {
    if (this.dirty && !await this.canLeave()) return;
    this.workspace.details = false;
    const origin = this.origin?.isConnected ? this.origin :
      this.grid?.nativeElement.querySelector<HTMLElement>('[aria-pressed="true"]');
    origin?.focus();
  }
  resizeNavigation(event: PointerEvent) {
    const handle = event.currentTarget as HTMLElement;
    const width = this.workspace.width;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = move => this.workspace.resize(width + move.clientX - event.clientX);
    handle.onlostpointercapture = () => handle.onpointermove = null;
  }
  async browse(view: 'tree'|'graph' = 'tree'){
    const ticket = ++this.transition;
    try {
      const browser = (await import('./relationships/browser.component')).BrowserComponent;
      if (ticket !== this.transition) return;
      this.workspace.switchView(view);
      history.pushState({...history.state, archiveView:view}, '');
      this.browser=browser;
    }
    catch {this.error='Unable to open the tree. The table is still available.';}
  }
  @HostListener('window:popstate')
  async backToTable() {
    if (this.browser && this.dirty && !await this.canLeave()) return;
    ++this.transition;
    if (!this.browser) return;
    this.browser = undefined;
    this.workspace.switchView('table');
    const selection = this.workspace.selection;
    if (!selection) return this.reload(this.active.set);
    if (this.level?.section.typeId !== selection.entity || !this.detailRow) {
      const section = this.records.find(s => s.typeId === selection.entity);
      if (!section) return this.reload();
      this.store.release([]);
      this.trail = [{section, label: section.label, search:'', focusId:selection.id}];
    }
    await this.fetchPage(true);
    if (selection !== this.workspace.selection) return;
    if (!this.detailRow) {
      this.workspace.reset();
      this.error ||= 'The selected record is no longer available.';
    } else {
      setTimeout(() => document.getElementById('record-details')?.focus());
    }
  }
  editBranch(section:Section,ctx:import('./archive.service').ArchivePage,row:Row|undefined,done:(saved:Row)=>void){
    this.active=section;
    this.fields=getEditableFields(ctx.set.getFieldInfos());
    this.branchEdit={ctx,done};
    this.open(row);
  }
  async design() {
    if(this.level && !this.designer){
      this.level.scroll=this.grid?.nativeElement.scrollTop??0;
      this.level.selected=[...this.selected];
      this.level.search=this.search;
    }
    try { this.designer=(await import('./relationships/designer.component')).DesignerComponent; }
    catch { this.error='Unable to load the diagram. The table is still available.'; }
  }
  async returnFromDesigner(){
    this.designer=undefined;
    if(!this.level || !this.active.typeId)return this.reload(this.active.set);
    // Saving a definition replaces the live metadata context. Rebind the path by stable IDs.
    for(const level of this.trail){
      const section=this.records.find(s=>s.set===level.section.set);
      const edge=level.key && this.links.find(s=>s.set===level.key!.split('/')[0]);
      if(!section || (level.key && !edge))return this.reload(this.active.set);
      if(edge && level.parentLabel){
        const inverse=level.key!.endsWith('/true') && edge.link?.InverseRelation;
        level.label=level.parentLabel+' / '+(inverse?inverse+' · ':'')+section.label;
      }
      level.section=section;
    }
    this.busy=true;
    try {
      for(const parent of this.trail.slice(0,-1)){
        if(!await this.store.page(parent))return;
      }
    } catch {
      return this.reload(this.active.set);
    } finally { this.busy=false; }
    await this.fetchPage();
  }
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;
  @ViewChild('guard') guard!: ElementRef<HTMLDialogElement>;
  private initialDraft = '';
  private decide?: (value:boolean) => void;
  private snapshot() {
    return JSON.stringify([this.draft, this.active.set === 'Entity' ? this.definitions : null]);
  }
  get dirty() {
    return !!this.editor?.nativeElement.open && !this.deleting && this.snapshot() !== this.initialDraft;
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty) {
      event.preventDefault();
      event.returnValue = true;
    }
  }
  async canLeave(): Promise<boolean> {
    if (!this.dirty) return true;
    if (this.busy || this.decide) return false;
    return new Promise(resolve => {
      this.decide = resolve;
      this.guard.nativeElement.showModal();
    });
  }
  async resolveEdit(action: 'save'|'discard'|'stay') {
    const resolve = this.decide;
    this.decide = undefined;
    this.guard.nativeElement.close();
    const editor = this.editor.nativeElement;
    if (action === 'discard') editor.close();
    if (action === 'save' && !this.conflict && editor.querySelector('form')?.reportValidity()) {
      await this.save();
    }
    resolve?.(!editor.open);
  }
  async cancelEdit() {
    if (!this.busy && await this.canLeave()) this.editor.nativeElement.close();
  }
  async changeContext(id: number) {
    if (!await this.canLeave()) return;
    this.store.inspector.clear();
    this.navigationId = id;
    await this.reload();
  }
  @ViewChild('panel') panel!: ElementRef<HTMLDialogElement>;
  /** Designer sections backed by the static catalog. */
  get schema() { return this.store.schema; }
  /** Published record lists reachable from the selected navigation. */
  get records() { return this.store.records; }
  /** Editable junction sets for the selected navigation. */
  get links() { return this.store.links; }
  /** Identifies the navigation whose metadata and records the workspace displays. */
  get navigationId() { return this.store.navigationId; }
  set navigationId(id: number | undefined) { this.store.navigationId = id; }
  /** Provides the active JRIAPP sets used to derive editor fields. */
  get sets() { return this.store.sets; }
  /** Reads the currently loaded rows for display and local catalog lookups. */
  items(name: string) { return this.store.items(name); }
  /** Resolves the active row's relationship summaries without loading the target page. */
  related(row: Row) { return this.store.related(this.active.set, row['Id']); }
  /** Identifies the current record definition. Only record sections supply this ID. */
  get entityId() { return this.active.typeId!; }
  /** Reads upgrade candidates cached for the active entity. */
  get inspections() { return this.store.inspections.get(this.entityId) ?? []; }
  /** Filters cached inspection issues to the current branch when local IDs are available. */
  get unresolved() {
    const ids = this.trail.at(-1)?.ids;
    return this.inspections.filter(i => i.issues.length && (!ids || ids.has(i.id)));
  }
  /** Restricts bulk upgrades to compatible records visible on this page. */
  get available() { return this.inspections.filter(i => !i.issues.length && this.rows.some(r => r['Id'] === i.id)); }
  /** Finds the published catalog entry for the selected dynamic record set. */
  get currentDefinition() { return this.store.definitions.find(d => d.Id === this.entityId); }
  /** Decodes the ordered form descriptors used for defaults and field identity matching. */
  get definitionsForType(): FieldDefinition[] { return JSON.parse(this.currentDefinition?.Fields ?? '[]'); }
  readonly types = ['String', 'Integer', 'Decimal', 'Bool', 'Date', 'DateTime'];
  readonly inputTypes: Record<string, string> = { Integer: 'number', Decimal: 'number', Date: 'date', DateTime: 'datetime-local' };
  active: Section;

  busy = false;
  error = '';
  search = '';
  editing?: Row;
  deleting = false;
  /** Holds unsubmitted control values independently of JRIAPP change tracking. */
  draft: Record<string, any> = {};
  /** Editable copy of the form descriptors, including the generated key at position zero. */
  definitions: FieldDefinition[] = [];
  fields: IFieldInfo[] = [];
  choices: Record<string, { id: number | string, label: string }[]> = {};
  rows: Row[] = [];
  /** Keeps each visited branch's paging and selection state for breadcrumb return. */
  trail: Level[] = [];

  /** Identifies the latest workspace reload so an older completion cannot replace it. */
  private generation = 0;
  conflict = false;
  fieldError?: string;
  private schemaConflict = false;
  expired = false;
  /** Retains the original controls when a schema change removes or renames a field. */
  recovery?: Record<string, unknown>;
  incompatible: string[] = [];
  /** Holds the server values shown beside the proposed edits before reapplication. */
  comparison?: Record<string,unknown>;
  /** Contains record IDs selected for an upgrade on the current page. */
  selected = new Set<string>();
  dashboard=false;
  batchRows?:Row[];
  get eligible(){return this.available.filter(i=>this.selected.has(i.id));}
  async finishBatch(changed:boolean){
    this.batchRows=undefined;
    if(changed)try{await this.refresh();}catch(e){this.error=this.message(e);}
  }
  constructor(public store: ArchiveService) { this.active = store.schema[0]; }
  /** Loads the catalog and opens the first available section. */
  readonly scenarios = scenarios;
  get inspector(){return this.store.inspector;}
  get traceRows(){
    return this.inspector.events.filter(e=>{
      switch(this.inspector.tab){
        case 'Changes':return e.kind!=='Query' && e.ms===undefined || e.kind==='Submit';
        case 'Queries':return e.kind==='Query';
        case 'Timing':return e.ms!==undefined;
        default:return true;
      }
    });
  }
  invalidField(event:Event){
    const field=event.target as HTMLInputElement;
    this.inspector.record({kind:'Validation',set:this.active.set,fields:[field.name||field.type]});
  }
  fixture?: Fixture;
  guideOpen = true;
  guideMessage = '';
  async ngOnInit() {
    await this.store.configure();
    void this.reload();
    if (!this.tableOnly) {
      this.store.get<Fixture>('/api/archive-scenarios').then(value => this.fixture = value ?? undefined)
        .catch(() => this.fixture = undefined);
    }
  }
  async switchPersona(select: HTMLSelectElement) {
    const role=select.value;
    select.value=this.store.persona;
    if(!await this.canLeave())return;
    this.store.usePersona(role);
    this.panel.nativeElement.close();
    this.browser=this.designer=undefined;
    await this.reload(this.active?.set);
  }

  async launch(scenario: Scenario) {
    this.guideMessage = '';
    const fixture = await this.store.get<Fixture>('/api/archive-scenarios').catch(() => undefined);
    if (!fixture || fixture.runId !== this.fixture?.runId) {
      this.guideMessage = 'The dataset changed. Reload this tab to restart.';
      return;
    }
    if(scenario.start==='worker'){
      this.dashboard=this.store.features.diagnostics&&this.store.canDesign;
      this.guideMessage=this.dashboard?scenario.steps:'Use Administrator in Development.';
      return;
    }
    if (scenario.start === 'schema') {
      const catalog = this.schema.find(s => s.set === 'Entity');
      if (catalog) await this.select(catalog);
      return;
    }
    const section = this.records.find(s => s.typeId === (scenario.start === 'firstCase' ? 2 : 3));
    if (!section) {
      this.guideMessage = 'Choose Document archive to start this exercise.';
      return;
    }
    const key = fixture[scenario.start];
    this.store.release([]);
    this.trail = [{section, label: section.label, search: key, field: 'Reference'}];
    await this.fetchPage();
    if (this.rows.length !== 1 || this.rows[0]['Reference'] !== key) {
      this.guideMessage = 'Cannot identify ' + key + '. Check the sample data or reset the fixture.';
    } else {
      this.guideMessage = scenario.steps;
      this.focusExercise(scenario.start === 'firstCase' ? '[data-link="Link2/false"]' : '[aria-label="Edit"]');
    }
  }

  private focusExercise(selector: string) {
    setTimeout(() => this.grid?.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
  @ViewChild('grid') grid?: ElementRef<HTMLDivElement>;
  /** Resolves the current breadcrumb, including its search and cursor boundaries. */
  get level() { return this.trail.at(-1); }
  /** Enables server browsing for record and relationship sets. */
  get paged() { return !!(this.active.typeId || this.active.link); }
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** Identifies the page request that can still update the visible list. */
  private pageRun = 0;
  /** Invalidates outstanding loads and stops local timers while server jobs continue. */
  ngOnDestroy() {
    this.decide?.(false);
    ++this.transition;
    this.generation++; this.pageRun++; clearTimeout(this.searchTimer); this.stopPolling();
  }

  /** Prefers the archive API's actionable error text when available. */
  private message(e: any) { return e?.error?.message ?? getErrorText(e); }

  /** Rebuilds the workspace after a navigation or schema change and reopens the preferred set if present. */
  async reload(preferred?: string, comparing = false) {
    if (!comparing && this.dirty && !await this.canLeave()) return;
    ++this.transition;
    this.workspace.reset();
    const designing=!!this.designer;
    const browsing=!!this.browser;
    this.browser=undefined;
    this.branchEdit=undefined;
    this.designer=undefined;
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
      if (designing) return await this.design();
      if (browsing) return await this.browse();
      await this.select([...this.records, ...this.links, ...this.schema].find(s => s.set === preferred)
        ?? this.records[0] ?? this.schema[0]);
    } catch (e) {
      if (generation === this.generation) this.error = this.message(e);
    } finally {
      if (generation === this.generation) this.busy = false;
    }
  }

  /** Reloads affected data after a write and backs out of an empty, unfiltered child branch. */
  async refresh() {
    if (this.schema.includes(this.active)) return this.reload(this.active.set);
    await this.store.refresh(this.active);
    if (!this.trail.length) return;
    if (this.level?.parent && !this.items(this.active.set).length && !this.search && !this.level.info?.unresolved && !this.level.cursor)
      return this.goUp(this.trail.length-2);
    this.selected.clear();
    this.showLevel();
    if (this.workspace.selection && !this.detailRow) this.workspace.reset();
  }

  /** Saves the parent's selection and scroll position before opening a scoped relationship page. */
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
    const inverse=group.key?.endsWith('/true') && this.store.links.find(l=>l.set===group.key!.split('/')[0])?.link?.InverseRelation;
    this.trail.push({ section:group.section,parentLabel:name,label:name+' / '+(inverse?group.label:group.section.label),key:group.key,parent:row['Id'],search:'' });
    if (this.guideMessage && group.section.typeId === 3 && row['Reference'] === this.fixture?.firstCase) {
      this.level!.field = 'Reference';
      this.level!.search = this.fixture!.contract;
      return this.fetchPage().then(() => this.focusExercise('[aria-label="Edit"]'));
    }
    return this.fetchPage();
  }

  /** Releases deeper levels and reactivates the retained ancestor page. */
  goUp(index: number) {
    this.trail.length=index+1;
    this.store.release(this.trail);
    return this.fetchPage();
  }

  /** Starts a new breadcrumb path and clears page contexts from the previous root. */
  select(section: Section) {
    this.navigationOpen = false;
    ++this.transition;
    this.workspace.reset();
    this.guideMessage = '';
    this.store.release([]);
    this.trail=[{section,label:section.label,search:''}];
    return this.fetchPage();
  }

  /** Applies the latest page response and restores the level's selection and scroll position. */
  async fetchPage(force=false) {
    clearTimeout(this.searchTimer);
    const level=this.level!;
    const run=++this.pageRun;
    this.expired=false;
    this.busy=true;
    this.error='';
    try {
      if (!this.schema.includes(level.section) && !await this.store.page(level,force)) return;
      if (run!==this.pageRun) return;
      this.showLevel();
      this.selected=new Set(level.selected);
      setTimeout(()=>{if(this.grid && this.level===level)this.grid.nativeElement.scrollTop=level.scroll??0;});
    } catch (e) {
      if (run===this.pageRun) {
        this.rows=[];
        this.expired=e instanceof ServiceFailure && e.code==='StaleCursor';
        this.error=this.message(e);
      }
    } finally { if (run===this.pageRun) this.busy=false; }
  }

  /** Uses signed boundaries for adjacent pages and a bounded offset when direction is zero. */
  movePage(direction: number, number=1) {
    const level=this.level!;
    if (this.expired && direction === 0) level.info = undefined;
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

  /** Filters the catalog immediately and debounces server searches before restarting at page one. */
  searchChanged() {
    if (!this.paged) return this.filter();
    clearTimeout(this.searchTimer);
    this.searchTimer=setTimeout(()=>void this.movePage(0),this.level?.field?100:300);
  }

  applyAdvanced(query?: import('./archive.service').Advanced) {
    const level=this.level!;
    level.focusId=undefined;
    level.advanced=query;
    level.sort='Id';
    level.descending=false;
    this.search='';
    level.field=undefined;
    return this.movePage(0);
  }

  async openFound({section,id}:{section:Section;id:string}) {
    this.store.release([]);
    this.workspace.reset();
    const level:Level={section,label:section.label,search:'',focusId:id};
    this.trail=[level];
    await this.fetchPage();
    if(level!==this.level)return;
    const row=this.rows.find(r=>r['Id']===id);
    if(row)this.inspect(row);
    else this.error ||= 'This record is no longer available.';
  }

  /** Rebinds columns and editor choices to the active level after its context becomes available. */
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

  /** Formats field descriptors, foreign key labels and scalar values for the active list. */
  display(row: Row, field: IFieldInfo): string {
    const key = field.fieldName;
    if (key === 'Fields' && this.active.set === 'Entity')
      return JSON.parse(row['Fields']).map((f: FieldDefinition) => f.fieldName + ' (' + f.dataType + ')').join(', ');
    return this.choices[key]?.find(o => o.id === row[key])?.label ?? formatDynamicValue(row[key], field.dataType);
  }

  /** Provides a readable catalog caption without changing the submitted field name. */
  fieldLabel(key: string) {
    if(this.active.set==='EntityLink' && key==='InverseRelation')return 'Inverse name (optional)';
    return this.active.set === 'Entity' && key === 'EntityTypeId' ? 'Entity type' : key;
  }
  get linkSaveLabel(){
    if(this.active.set!=='EntityLink' || !this.editing || !this.store.supportsInverse)return 'Save';
    return ['SourceId','TargetId','NavigationId','Relation'].every(key=>this.draft[key]===this.editing![key])
      ? 'Save label':'Replace relationship';
  }

  /** Searches static rows locally and uses server-filtered pages directly for dynamic lists. */
  filter() {
    if(this.paged) { this.rows=this.items(this.active.set); return; }
    const term = this.search.trim().toLowerCase();
    const ids = this.trail[this.trail.length - 1]?.ids;
    this.rows = this.items(this.active.set).filter(r => (!ids || ids.has(r['Id'])) &&
      (!term || this.fields.some(f => this.display(r, f).toLowerCase().includes(term))));
  }

  /** Copies a tracked row into independent controls or initializes a new row from published defaults. */
  open(row?: Row, deleting = false) {
    this.fieldError = undefined;
    this.schemaConflict = false;
    this.conflict = false;
    this.recovery = undefined;
    this.incompatible = [];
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
        { fieldName: 'Id', dataType: 'Guid', isNullable: false, isPrimaryKey: 1, isAutoGenerated: true, isReadOnly: true },
        { fieldName: 'Name', dataType: 'String', isNullable: false, maxLength: 120 }
      ] as FieldDefinition[];
    }
    if (!row && this.active.typeId) {
      for (const f of this.definitionsForType.slice(1)) this.draft[f.fieldName] = f.defaultValue ?? null;
    }
    if (!row && this.active.set === 'EntityLink') this.draft['NavigationId'] = this.navigationId;
    this.initialDraft = this.snapshot();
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
  /** Pages one relationship endpoint's choices, retaining the selected ID across searches. */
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

  /** Adds an optional business field whose stable ID will be assigned on draft save. */
  addField() { this.definitions.push({ fieldName: '', dataType: 'String', isNullable: true }); }


  /**
   * Routes form definitions through draft review and keeps rejected record edits available for
   * comparison.
   */
  async save() {
    if (this.active.set === 'Entity' && !this.deleting) return this.saveDraft();
    this.busy = true;
    this.error = '';
    try {
      const branch=this.branchEdit;
      const saved=await this.store.save(this.active,this.editing,this.deleting,this.draft,branch?.ctx);
      this.editor.nativeElement.close();
      if(branch){branch.done(saved!);return;}
      await this.refresh();
    } catch (e) {
      this.error = this.message(e);
      const code = e instanceof ServiceFailure ? e.code : undefined;
      this.fieldError = e instanceof ServiceFailure ? e.details.fieldPath : undefined;
      this.schemaConflict = code ? code === 'SchemaConflict' : this.error.includes('SchemaConflict');
      this.conflict = !this.deleting && (code ? this.schemaConflict || code==='RecordConflict' : this.error.includes('Conflict'));
    } finally {
      this.busy = false;
    }
  }

  /** Prepares a conflict comparison without resubmitting the user's changes. */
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

  /** Matches edits by field ID across renames and retains the original draft if the row leaves the page. */
  private async mergeLatest() {
    const id = this.editing?.['Id'];
    const before = this.definitionsForType;
    const values = this.draft;
    const previous: Record<string,unknown> = this.editing ? Object.fromEntries(this.fields.map(f=>[f.fieldName,this.editing![f.fieldName]])) : {};
    this.recovery = {...values};
    if(this.branchEdit){
      this.browser=undefined;
      this.branchEdit=undefined;
      this.schemaConflict=true;
    }
    if (this.schemaConflict) await this.reload(this.active.set, true);
    else await this.refresh();
    const latest = this.items(this.active.set).find(r=>r['Id']===id);
    if (id && !latest) {
      this.error = 'Copy Original draft values, then cancel. Find #' + id + ' in Needs upgrade or Deleted records. Correct or restore it before reopening Edit.';
      return;
    }
    this.editing = latest;
    this.comparison = {};
    const current = this.definitionsForType;
    this.incompatible = before.filter(f => f.fieldId && Object.hasOwn(values,f.fieldName) &&
      current.find(next => next.fieldId === f.fieldId)?.dataType !== f.dataType).map(f => f.fieldName);
    const revised: Record<string,unknown> = {};
    for (const field of this.fields) {
      const name = field.fieldName;
      const key = current.find(f=>f.fieldName===name)?.fieldId;
      const old = key ? before.find(f=>f.fieldId===key)?.fieldName : name;
      this.comparison[name] = toControlValue(latest?.[name],field.dataType);
      revised[name] = old && !this.incompatible.includes(old) && Object.hasOwn(values,old) &&
        values[old] !== toControlValue(previous[old],field.dataType)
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
  /** Opens the shared review dialog and keeps its busy state tied to the latest operation. */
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

  /** Clones the saved draft and retains its token for the next conditional save. */
  editDraft(d: Draft) {
    this.panel.nativeElement.close();
    this.open(this.store.definitions.find(r => r.Id === d.entity));
    this.schemaDraft = d;
    this.draft = { Name: d.name, EntityTypeId: d.kind };
    this.definitions = structuredClone(d.fields).map(f=>({...f,isNullable:f.isNullable!==false}));
    this.initialDraft = this.snapshot();
  }

  /** Normalizes typed defaults and constraints, saves the draft and starts its preview. */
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
  /** Cancels local status checks without cancelling server-side projection work. */
  checkingJob=false;
  stopPolling() { clearTimeout(this.poll); this.polling++; this.checkingJob=false; }

  /** Clears the previous approval and starts or reconnects to the draft's background job. */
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

  /** Polls active stages and accepts a completed preview only for the current draft token. */
  async checkJob(command:string) {
    if(this.checkingJob&&command!=='start')return;
    if(['cancel','resume'].includes(command)&&!confirm(command==='cancel'?'Pause after the current batch?':'Resume from the checkpoint and repeat indexing?'))return;
    this.stopPolling();
    const run=this.polling;
    const draft=this.schemaDraft!;
    if(command==='status'&&document.hidden){
      this.poll=setTimeout(()=>void this.checkJob('status'),2000);
      return;
    }
    this.panelError='';
    this.checkingJob=true;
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
    } catch(e) {
      if(run!==this.polling)return;
      this.panelError=this.message(e);
      if(command!=='start')this.poll=setTimeout(()=>void this.checkJob('status'),5000);
    }finally{if(run===this.polling)this.checkingJob=false;}
  }

  /** Sends the reviewed watermark and affected count before refreshing the published catalog. */
  async publish() {
    const p = this.preview!;
    await this.present('Preview',async () => {
      await this.store.post('/api/archive-schema/publish/' + p.draft.entity, {
        token: p.draft.token, baseRevision: p.draft.baseRevision, preview: p.preview, acknowledged: p.affected
      });
      this.panel.nativeElement.close();
      await this.reload('Entity');
      const section=this.records.find(s=>s.typeId===p.draft.entity);
      if(p.affected && section){
        await this.select(section);
        await this.list(false);
      }
    });
  }

  /** Lists published forms for the selected entity, including retired revisions. */
  showVersions(row: Row) {
    this.editing = row;
    this.versions = [];
    return this.present('Versions',async () => { this.versions = await this.store.versions(row['Id']); });
  }

  /** Copies a historical form into a new draft based on the current publication. */
  fromVersion(version: Version) {
    this.panel.nativeElement.close();
    this.open(this.editing);
    this.definitions = structuredClone(version.fields);
    this.draft['Name'] = version.name;
  }

  /** Compares ordered descriptors by stable ID so a rename remains one field change. */
  changes(before: FieldDefinition[], after: FieldDefinition[]) {
    const describe = (fields: FieldDefinition[], id: string | undefined) => {
      const index = fields.findIndex(f=>f.fieldId===id);
      if (index<0) return 'Absent';
      const f=fields[index];
      return [index + '. ' + f.fieldName, f.dataType, f.isNullable===false?'required':'optional', f.maxLength,
        f.regex, f.range, f.defaultValue==null?'':'default '+ f.defaultValue, f.display?'display':'',f.rule,f.index].filter(Boolean).join(' · ');
    };
    return [...new Set([...before,...after].map(f=>f.fieldId).filter(Boolean))]
      .map(id=>{
        const old=before.find(f=>f.fieldId===id);
        const next=after.find(f=>f.fieldId===id);
        const kind=!old?'Added':!next?'Removed':[
          old.fieldName!==next.fieldName?'Renamed':'',
          old.dataType!==next.dataType?'Type':'',
          old.isNullable!==next.isNullable?'Optionality':'',
          old.defaultValue!==next.defaultValue?'Default':'',
          old.index!==next.index?'Index':''
        ].filter(Boolean).join(', ')||'Definition';
        return {id,kind,before:describe(before,id),after:describe(after,id)};
      }).filter(c=>c.before!==c.after);
  }

  events: EventRow[] = [];
  historyId = '';
  documentUrl(id:string) {return this.store.url+'/documents/'+this.entityId+'/'+id;}
  get isDocument() {return this.currentDefinition?.EntityTypeId===3;}
  currentRevision = 0;
  more = false;
  focus?: EventRow;
  other?: EventRow;
  originalNames: string[] = [];
  /** Loads a timeline page and opens its first entry using the original definition. */
  history(id: string, current: number, append = false) {
    this.historyId = id;
    this.currentRevision = current;
    if (!append) { this.events=[]; this.other=undefined; this.focus=undefined; }
    return this.present('History', async () => {
      this.versions = await this.store.versions(this.entityId);
      const cursor=this.events.at(-1)?.entry.change;
      const query=this.store.optimizedHistory?'?lazy=true'+(cursor?'&before='+cursor:''):'?offset='+this.events.length;
      const page = await this.store.get<{page: EventRow[],more:boolean}>(
        this.store.url + '/history/' + this.entityId + '/' + id + query);
      this.events.push(...page.page);
      this.more = page.more;
      if (page.page.length) await this.viewOriginal(page.page[0]);
    });
  }

  /** Resolves historical field names only if the selected entry has not changed during loading. */
  async viewOriginal(event: EventRow) {
    this.focus = event;
    this.originalNames = [];
    try {
      const fields = await this.store.original(this.entityId,event.entry.schema);
      if (this.focus===event) this.originalNames = fields.map(f=>f.fieldName);
    } catch (e) { this.panelError = this.message(e); }
  }

  /** Pages a single change's relationships independently of the timeline. */
  async edgePage(event: EventRow,step:number) {
    const starts=event.edgeStarts??[0];
    const next=step===0?[0]:step>0?[...starts,event.edges.at(-1)!.edge]:starts.slice(0,-1);
    this.busy=true;
    try {
      event.edges=await this.store.get<EventRow['edges']>(this.store.url+'/edges/'+this.entityId+'/'+this.historyId+'/'+event.entry.change+'?after='+next.at(-1));
      event.edgeStarts=next;
      event.deferred=false;
    } catch(e) {this.panelError=this.message(e);}
    finally {this.busy=false;}
  }

  /** Aligns historical values by field ID and distinguishes missing fields from explicit nulls. */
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
  /** Opens the deleted-record or correction queue with a fresh search. */
  list(deleted: boolean) {
    this.queue = [];
    return this.present(deleted?'Deleted records':'Needs upgrade',async () => {
      await this.queuePage();
    });
  }
  queueAfter: (string | null)[]=[null];
  /** Uses record ID boundaries to browse the queue and scopes corrections to the active branch. */
  async queuePage(direction=0) {
    if(!direction)this.queueAfter=[null];
    else if(direction>0)this.queueAfter.push(this.queue.at(-1)!.id);
    else this.queueAfter.pop();
    const args=new URLSearchParams({deleted:String(this.mode==='Deleted records'),search:this.panelSearch});
    const after=this.queueAfter.at(-1);
    if(after) args.set('after',after);
    if(this.level && this.mode!=='Deleted records')for(const [k,v] of Object.entries(this.store.scope(this.level)))args.set(k,String(v));
    try { this.queue=await this.store.inspect(this.entityId,'?'+args); }
    catch(e) {this.panelError=this.message(e);}
  }
  /** Opens the correction form for an upgrade or a restore from a specified revision. */
  correct(row: Inspection, restoreFrom=0) {
    this.target = row;
    this.restoreFrom = restoreFrom;
    this.mode = restoreFrom ? 'Restore' : 'Upgrade';
    this.panelError = '';
    this.corrections = {};
    if (!this.panel.nativeElement.open) this.panel.nativeElement.showModal();
  }
  /** Evaluates the selected snapshot against today's form while retaining the current write revision. */
  async restore() {
    const rev = this.focus!.entry.revision;
    try {
      const [row] = await this.store.inspect(this.entityId,'?id='+this.historyId+'&revision='+rev);
      this.correct({...row,revision:this.currentRevision},rev);
    } catch (e) { this.panelError = this.message(e); }
  }
  /** Captures expected revisions and the target schema for explicit bulk confirmation. */
  plan(rows = this.available.filter(i=>this.selected.has(i.id))) {
    this.pending = rows.map(r=>({id:r.id,revision:r.revision,schema:r.published,values:{},operation:'Upgrade'}));
    this.report=[];
    this.panelError='';
    this.mode='Upgrade selected';
    if (!this.panel.nativeElement.open) this.panel.nativeElement.showModal();
  }
  /** Finds the single editable draft associated with a published catalog row. */
  existingDraft(row?: Row) { return this.store.drafts.find(d=>d.entity===row?.['Id']); }
  /** Confirms removal of the saved draft before releasing its preview. */
  async discard(draft: Draft) {
    if (!confirm('Discard the draft for '+draft.name+'?')) return;
    try { await this.store.discard(draft); } catch (e) { this.error=this.message(e); }
  }
  /** Chooses exactly one business field to label records in relationship views. */
  setDisplay(field: FieldDefinition) { this.definitions.slice(1).forEach(f=>f.display=f===field); }
  /** Reorders a field without replacing its stable identity. */
  moveUp(index: number) {
    this.definitions.splice(index-1,0,...this.definitions.splice(index,1));
  }
  /** Clears conversion rules, constraints and index settings inherited from the previous type. */
  resetType(field: FieldDefinition) {
    delete field.index;
    delete field.defaultValue;
    delete field.rule;
    delete field.regex;
    delete field.range;
    delete field.maxLength;
  }
  /** Selects compatible records on the visible page only. */
  selectAvailable() { this.selected=new Set(this.available.map(r=>r.id)); }
  /** Opens the upgrade confirmation for one compatible record. */
  single(row: Row) { this.correct(this.available.find(i=>i.id===row['Id'])!); }
  /** Refreshes outstanding revisions for review and stops if the published target changed. */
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
  /** Resolves a correction's input type from the destination field ID. */
  correctionType(id: string) {
    return this.definitionsForType.find(f=>f.fieldId===id)?.dataType ?? 'String';
  }
  /**
   * Submits corrections or restores in atomic groups of up to twenty. Completed groups stay committed if
   * a later group fails.
   */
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
        const saved=await this.store.post<{id:string;changed:boolean}[]>(this.store.url+'/upgrade/'+this.entityId,batch);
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
