import { Injectable, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ArchiveInspector } from './archive-inspector';
import { relationshipLabel, inverseError } from './relationships/names';
import { DbContext, DbSet, QueryResult, IEntityItem, DataQuery, ServiceFailure } from 'jriapp-lib';
import { DynamicRecord, getEditableFields, parseDynamicInput } from '../../services/dynamic.service';

export interface Condition {
  mode?: 'all'|'any';
  children?: Condition[];
  fieldId?: string;
  op?: string;
  value?: string;
  through?: string;
}
export interface Advanced {
  version: 1;
  root?: Condition;
  order?: {fieldId:string;descending:boolean}[];
}

class ArchiveContext extends DbContext {
  constructor() {
    super();
    this.addOnSubmitError(args => args.isHandled = true, 'archive');
  }
}

interface ArchiveInput {
  advanced?: Advanced;
  counts?:boolean; anchor?:string;
  last?: boolean; match?: string; through?: string;
  link?: number; parent?: string; incoming?: boolean; search: string;
  generation?: number; schema?: number; field?: string;
}
type Summary = Pick<PageInfo,'generation'|'unresolved'|'related'>;
export type ArchivePage = QueryResult<IEntityItem,Summary>;
/** A tracked record whose field names come from runtime metadata. */
export type Row = DynamicRecord;
/** Identifies a catalog, record or relationship list independently of its translated label. */
export interface Section {
  set: string;
  /**
   * Identifies the dynamic entity definition. Several definitions can share a folder or document
   * category.
   */
  typeId?: number;
  label: string;
  icon: string;
  link?: LinkRow;
}
/** Groups a bounded sample of related IDs by link definition and traversal direction. */
export interface Related {
  section: Section;
  label: string;
  ids: Set<string>;
  total?: number|null;
  key?: string;
  creator?: boolean;
}
/**
 * Stores one breadcrumb's query and view state. Its object identity distinguishes repeated visits to
 * the same set.
 */
export interface Level {
  parentLabel?:string;
  anchor?:string;
  focusId?: string;
  advanced?: Advanced;
  last?: boolean; match?: string; through?: string;
  section: Section;
  label: string;
  search: string;
  ids?: Set<string>;
  parent?: string;
  /** Opaque boundary for sequential paging. A numbered jump uses the offset instead. */
  cursor?: string;
  back?: boolean;
  offset?: number;
  size?: number;
  sort?: string;
  descending?: boolean;
  scroll?: number;
  /** Record IDs checked for upgrade on this page before drilling down. */
  selected?: string[];
  field?: string;
  page?: number;
  info?: PageInfo;
  key?: string;
}
/** Describes one sampled link relative to a visible row, optionally carrying a creator label. */
interface EdgeSummary { parent: string; link: number; incoming: boolean; child?: string; label?: string; total?: number|null }
/**
 * Carries the server's continuation boundaries and relationship summaries for one projection
 * generation.
 */
export interface PageInfo { next?: string; previous?: string; generation: number; unresolved: boolean; related: EdgeSummary[];
  revision?: number; visibleTotal?: number|null }
/** Reports durable projection progress that can outlive the preview dialog. */
export interface Job { stage: string; processed: number; total: number; error?: string; started: string }
/** Combines scalar JRIAPP metadata with the field's identity, conversion and indexing policy. */
export interface FieldDefinition {
  index?: string;
  /** Stable across renames and reordering. The server assigns an ID to a new business field on draft save. */
  fieldId?: string;
  display?: boolean;
  defaultValue?: any;
  rule?: string;
  fieldName: string;
  dataType: string;
  isNullable: boolean;
  maxLength?: number;
  range?: string;
  regex?: string;
}


/** Describes a relationship between entity definitions, shared by many individual record links. */
export type LinkRow = Row & { Id: number, NavigationId: number, SourceId: number, TargetId: number, Relation: string, InverseRelation?:string|null };
/** Represents a published catalog row with its ordered fields encoded as JSON. */
export type DefinitionRow = Row & { Id: number, Name: string, Fields: string, EntityTypeId: number, SchemaRevision: number };
/** Preserves field names and order as they appeared at publication. */
export interface Version { revision: number; name: string; fields: FieldDefinition[] }
/** Ties unsaved schema changes to a base revision and a server-issued edit token. */
export interface Draft { entity: number; kind: number; name: string; fields: FieldDefinition[]; baseRevision: number; token: string }
/** Identifies a value that the target form cannot accept without a correction. */
export interface Issue { fieldId: string; name: string; original: unknown; reason: string }
/** Binds sampled conversion failures and affected record counts to the publication watermark. */
export interface Preview {
  draft: Draft; preview: number; affected: number; total: number;
  groups: { reason: string; count: number; samples: { record: string; issue: { Name:string; Original:unknown } }[] }[];
}
/** Pairs a stored revision with its projected values and any corrections required before writing it. */
export interface Inspection {
  id: string; revision: number; schema: number; published: number; label: string; deleted: boolean;
  values: Record<string, unknown>; issues: Issue[];
}
/** Combines a timeline entry with a page of relationships as they existed at that change. */
export interface EventRow {
  deferred?:boolean;
  entry: { change: number; revision: number; schema: number; operation: string; actor: string;
    at: string; restoredFrom?: number; values: Record<string, unknown> };
  edgeStarts?: number[];
  edges: { edge: number; label: string; entity: string; outgoing: boolean; relation: string; id: string }[];
}
/** Carries expected revisions and corrections keyed by stable field ID for an upgrade or restore. */
export interface Mutation {
  id: string; revision: number; schema: number; values: Record<string, unknown>; operation: string; restoreFrom?: number;
}
/** Owns one live context, its page results, the catalog and pinned historical metadata. */
@Injectable()
export class ArchiveService implements OnDestroy {
  /** Lists the static designer sets that can load before a dynamic form has been published. */
  readonly schema: Section[] = [
    { set: 'Entity', label: 'Entities', icon: 'table' },
    { set: 'EntityType', label: 'Entity types', icon: 'list' },
    { set: 'Navigation', label: 'Navigation', icon: 'sitemap' },
    { set: 'EntityLink', label: 'Entity links', icon: 'share-alt' }
  ];

  private catalog = new ArchiveContext();
  private live = new ArchiveContext();
  private loading?: ArchivePage;
  private pages = new Map<Level,ArchivePage>();
  private current?: Level;
  trigram = false;
  /** Invalidates page requests superseded by navigation or a more recent load. */
  private sequence = 0;
  /** Keeps up to five recently visited pages outside the active breadcrumb chain. */
  private readonly recent = new Map<string,{ctx:ArchivePage;info:PageInfo}>();
  private readonly pageKeys = new Map<Level,string>();
  /** Disposes cached page contexts and their tracked rows after a write or navigation reset. */
  private forgetRecent() {
    this.recent.forEach(page=>page.ctx.dispose());
    this.recent.clear();
  }
  /** Sends a worker command with the expected draft token, or reads the latest job status. */
  job(entity: number, command: string, expected = '00000000-0000-0000-0000-000000000000') {
    return this.post<Job>('/api/archive-schema/jobs/'+entity+'/'+command+'?expected='+expected,{});
  }
  /** Caches read-only contexts by navigation, entity and schema revision across live metadata reloads. */
  private readonly historical = new Map<string, ArchiveContext>();
  /** Maps each set name to its currently exposed page or catalog set. */
  readonly sets = new Map<string, DbSet>();
  records: Section[] = [];
  links: Section[] = [];
  get supportsInverse(){
    return !!this.sets.get('EntityLink')?.getFieldInfos().some(f=>f.fieldName==='InverseRelation');
  }
  inverseError=inverseError;
  navigationId?: number;
  drafts: Draft[] = [];
  /** Tracks compatible upgrade candidates on the last loaded page of each entity. */
  inspections = new Map<number, Inspection[]>();
  private readonly relations = new Map<string, Related[]>();
  /** Invalidates unfinished metadata and catalog loads when the workspace changes. */
  private epoch = 0;
  readonly roles = ['Reader','Editor','Archivist','Administrator'];
  persona = 'Administrator';
  features = {personas:false,inspector:false,diagnostics:false};
  readonly inspector = new ArchiveInspector();
  private http: HttpClient;
  constructor(private transport: HttpClient) { this.http = transport; }

  async configure() {
    try {
      const flags = await this.transport.get<typeof this.features>('/api/archive-scenarios/features').toPromise();
      if (flags) this.features = flags;
    } catch { return; }
    if(this.features.inspector)this.http=this.inspector.wrap(this.transport);
    if (this.features.personas) {
      let role = 'Reader';
      try { role = sessionStorage.getItem('archive.persona') || role; } catch { /* Tab storage disabled. */ }
      this.usePersona(this.roles.includes(role) ? role : 'Reader');
    }
  }
  usePersona(role:string) {
    if(!this.features.personas || !this.roles.includes(role))return;
    this.persona=role;
    try {sessionStorage.setItem('archive.persona',role);} catch { /* In-memory only. */ }
    this.inspector.clear();
    this.http=this.inspector.wrap(this.transport,role);
  }
  get canEdit(){return this.persona!=='Reader';}
  get canRestore(){return this.persona==='Administrator'||this.persona==='Archivist';}
  get canDesign(){return this.persona==='Administrator';}

  /** Resolves dynamic requests against the selected navigation. */
  get url() { return '/api/archive/' + this.navigationId; }
  /** Exposes the published catalog rows used to interpret dynamic field names. */
  get definitions() { return this.items('Entity') as DefinitionRow[]; }
  /** Reads a typed response from an archive endpoint outside the JRIAPP query pipeline. */
  get<T>(path: string) { return this.http.get<T>(path).toPromise(); }
  /** Submits a typed archive command and propagates HTTP failures to the owning dialog. */
  post<T>(path: string, body: unknown) { return this.http.post<T>(path, body).toPromise(); }
  /** Loads the ordered form history used by the designer and record comparison. */
  versions(id: number) { return this.get<Version[]>('/api/archive-schema/versions/' + id); }
  /** Reads a queue page or projects a particular snapshot for correction. */
  inspect(entity: number, suffix = '') { return this.get<Inspection[]>(this.url + '/inspect/' + entity + suffix); }
  /** Shows catalog counts only. The number of loaded records would understate a paged list. */
  count(set: string) { return this.schema.some(s=>s.set===set) ? this.items(set).length : ''; }

  /** Resolves the fields of the stored schema without changing the editable context. */
  async original(entity: number, schema: number) {
    const epoch = this.epoch;
    const key = this.url + '/original/' + entity + '/' + schema;
    let ctx = this.historical.get(key);
    if (!ctx) {
      ctx = new ArchiveContext();
      await ctx.initialize({ serviceUrl: key, http: this.http });
      if (epoch !== this.epoch) { ctx.dispose(); throw new Error('Context changed.'); }
      this.historical.set(key, ctx);
    }
    return getEditableFields(ctx.dbSets.getDbSet('Entity' + entity).getFieldInfos());
  }
  /** Removes a draft from the local list only after the server accepts its edit token. */
  async discard(draft: Draft) {
    await this.http.delete('/api/archive-schema/drafts/' + draft.entity + '/' + draft.token).toPromise();
    this.drafts = this.drafts.filter(d => d.entity !== draft.entity);
  }

  /** Invalidates outstanding work and releases live, cached and historical contexts. */
  ngOnDestroy() {
    this.inspector.active=false;
    this.inspector.clear();
    this.epoch++;
    this.catalog.dispose();
    this.release([]);
    this.live.dispose();
    for (const ctx of this.historical.values()) ctx.dispose();
  }
  /** Returns the tracked rows currently exposed for a set, or an empty list while loading. */
  items(name: string): Row[] {
    return (this.sets.get(name)?.items ?? []) as Row[];
  }

  /** Loads the small catalog sets sequentially and stops when the navigation changes. */
  private async load(ctx: ArchiveContext, sections: Section[], epoch = this.epoch) {
    for (const section of sections) {
      if (epoch !== this.epoch) return;
      const set = ctx.dbSets.getDbSet(section.set);
      const query = set.createQuery('ReadRows');
      query.isPagingEnabled = false;
      await query.load();
      if (epoch !== this.epoch) return;
      this.sets.set(section.set, set);

    }
  }

  /** Rebuilds the catalog and navigation metadata. Record pages load separately on demand. */
  async reload() {
    const epoch = ++this.epoch;
    this.inspections.clear();
    this.sets.clear();
    this.relations.clear();
    this.records = [];
    this.links = [];
    this.catalog.dispose();
    this.release([]);
    this.catalog = new ArchiveContext();
    this.live.dispose();
    this.live = new ArchiveContext();
    this.historical.forEach(ctx => ctx.dispose());
    this.historical.clear();
    await this.catalog.initialize({ serviceUrl: '/api/archive-schema', http: this.http });
    if (epoch !== this.epoch) return;
    await this.load(this.catalog, this.schema, epoch);
    const drafts = await this.get<Draft[]>('/api/archive-schema/drafts');
    if (epoch !== this.epoch) return;
    this.drafts = drafts;
    const contexts = this.items('Navigation');
    const context = contexts.find(n => n['Id'] === this.navigationId) ?? contexts[0];
    this.navigationId = context?.['Id'];
    if (context) {
      const links = (this.items('EntityLink') as LinkRow[]).filter(l => l['NavigationId'] === context['Id']);
      const ids = new Set([context['RootId'], ...links.flatMap(l => [l['SourceId'], l['TargetId']])]);
      const icons: Record<string, string> = { folder: 'folder', document: 'file', user: 'user' };
      for (const id of ids) {
        const label = this.entity(id);
        const definition = this.items('Entity').find(e => e['Id'] === id);
        const type = this.items('EntityType').find(t => t['Id'] === definition?.['EntityTypeId']);
        this.records.push({ set: 'Entity' + id, typeId: id, label, icon: icons[type?.['Name']] ?? 'box' });
      }
      this.links = links.map(link => ({
        set: 'Link' + link['Id'], icon: 'link', link,
        label: this.entity(link['SourceId']) + ' ' + link['Relation'] + ' ' + this.entity(link['TargetId'])
      }));
      const [,trigram] = await Promise.all([
        this.live.initialize({serviceUrl:this.url,http:this.http}),
        this.get<boolean>('/api/archive-schema/trigram')
      ]);
      if (epoch!==this.epoch) return;

      this.trigram = trigram;
    }
  }

  /** Disposes levels outside the retained breadcrumb path. An empty path also clears recent pages. */
  release(keep: Level[]) {
    ++this.sequence;
    this.loading?.dispose();
    this.loading = undefined;
    for (const [level,ctx] of this.pages) {
      if (keep.includes(level)) continue;
      ctx.dispose();
      this.pages.delete(level);
      this.pageKeys.delete(level);
      this.sets.delete(level.section.set);
    }
    if (!keep.length) { this.current = undefined; this.forgetRecent(); this.pageKeys.clear(); }
  }

  /** Converts the breadcrumb's relationship key into the server's link, parent and direction parameters. */
  scope(level: Level) {
    const [set,direction] = level.key?.split('/') ?? [];
    return set ? {link:Number(set.slice(4)),parent:level.parent,incoming:direction==='true'} : {};
  }

  /** Browsing and endpoint pickers share a transport but never a change journal. */
  get workspaceKey(){return [this.epoch,this.navigationId,this.live.metadata?.metadataVersion];}
  get collections(){return this.live.metadata?.capabilities?.includes('collections') &&
    new URLSearchParams(location.search).get('collections')!=='off';}
  get optimizedHistory(){return this.collections && new URLSearchParams(location.search).get('history')!=='legacy';}
  get aggregateGraph(){return this.collections && new URLSearchParams(location.search).get('groups')!=='off';}

  async request(level: Level, browsing = false, ownerRow?: Row, signal?: AbortSignal,
      equal: Record<string,string> = {}) {
    const meta = this.live.metadata!;
    const input: ArchiveInput = {...this.scope(level),search:level.search.trim(),
      counts:this.collections?true:undefined,anchor:level.anchor,advanced:level.advanced,
      last:level.last,match:level.match,through:level.through,
      schema:this.definitions.find(d=>d.Id===level.section.typeId)?.SchemaRevision,
      generation:level.info?.generation,field:level.field};
    const association = level.key ? meta.associations.find(a => a.childDbSetName === level.key!.split('/')[0] &&
      a.direction === (input.incoming ? 'incoming' : 'outgoing')) : undefined;
    const configure = (query: DataQuery<IEntityItem,ArchiveInput,Summary>) => {
      query.isPagingEnabled = true;
      query.isIncludeTotalCount = false;
      query.pageSize = level.size ?? 50;
      query.loadPageCount = 1;
      if (meta.capabilities?.includes('queryPage')) {
        query.page = level.cursor ? {cursor:level.cursor,direction:level.back?'backward':'forward'} : {offset:level.offset};
        query.extensions = input;
      } else {
        query.params = {scope:JSON.stringify({...input,cursor:level.cursor,back:!!level.back,offset:level.offset})};
      }
      for (const [field,value] of Object.entries(equal)) query.where(field,'Equals',value);
      query.orderBy(level.sort || 'Id',level.descending?'DESC':'ASC');
    };
    let ctx: ArchivePage;
    if (association?.childQuery) {
      const owner = [...this.pages].find(([parent,page]) => parent.section.set === association.parentDbSetName &&
        page.rows.some(row => (row as Row)['Id'] === level.parent));
      const parent = ownerRow ?? owner?.[1].rows.find(row => (row as Row)['Id'] === level.parent);
      const child = this.live.openChildren(association.name,parent,configure);
      if (!child) throw new Error('Parent changed. Refresh the archive.');
      ctx = child;
    } else {
      const query = this.live.dbSets.getDbSet(level.section.set).createQuery<ArchiveInput,Summary>('ReadRows');
      configure(query);
      ctx = query.openResult();
    }
    if (browsing) this.loading = ctx;
    const abort=()=>ctx.dispose();
    signal?.addEventListener('abort',abort,{once:true});
    try {
      const result = await ctx.ready;
      const info: PageInfo = result.extensions ? {...result.extensions,...result.page} : result.outOfBandData;
      return {ctx,info,set:ctx.set};
    } catch (e) { ctx.dispose(); throw e; }
    finally {
      signal?.removeEventListener('abort',abort);
      if (this.loading === ctx) this.loading = undefined;
    }
  }

  /** Copies endpoint choices and their continuation cursor before disposing the temporary page. */
  async pick(section: Section, search: string, cursor?: string) {
    const {ctx,set,info} = await this.request({section,label:'',search,cursor,size:25});
    try {
      return {choices:(set.items as Row[]).map(r=>({id:r['Id'],label:this.label(section.set,r)+' (#'+r['Id']+')'})),next:info.next};
    } finally {ctx.dispose();}
  }

  /**
   * Activates a breadcrumb's context and relation summaries. A forced load bypasses the pinned context
   * but can reuse a recent page. Returns false if a newer request wins.
   */
  async page(level: Level, force=false) {
    const seq = ++this.sequence;
    let ctx = this.pages.get(level);
    if (!ctx || force) {
      const cacheKey = (generation?: number) => JSON.stringify([this.url,this.live.metadata?.metadataVersion,
        generation,level.section.set,level.parent,level.key,level.search,level.field,level.sort,level.descending,level.size,level.page??1,level.focusId,level.advanced]);
      const key = cacheKey(level.info?.generation);
      const prev=this.pageKeys.get(level);
      const cached=this.recent.get(key);
      this.recent.delete(key);
      this.loading?.dispose();
      const loaded = cached ?? await this.request(level,true,undefined,undefined,level.focusId ? {Id:level.focusId} : {});
      if (seq!==this.sequence) { loaded.ctx.dispose(); return false; }
      if (ctx && level.info && prev && prev!==key) {
        this.recent.get(prev)?.ctx.dispose();
        this.recent.set(prev,{ctx,info:level.info});
        if(this.recent.size>5) {
          const first=this.recent.keys().next().value!;
          this.recent.get(first)!.ctx.dispose();
          this.recent.delete(first);
        }
      } else ctx?.dispose();
      this.pageKeys.set(level,cacheKey(loaded.info.generation));
      ctx = loaded.ctx;
      this.pages.set(level,ctx);
      level.info = loaded.info;
    }
    this.current = level;
    const section = level.section;
    this.sets.set(section.set,ctx.set);
    this.indexRelations(level.info!.related);
    if (section.typeId) {
      this.inspections.set(section.typeId,this.items(section.set).filter(row=>row['UpgradeStatus']==='Available')
        .map(row=>({id:row['Id'],revision:row['Revision'],schema:row['StoredSchema'],published:row['SchemaRevision'],
          deleted:false,label:this.label(section.set,row),issues:[],values:{}})));
    }
    return true;
  }

  /** Invalidates affected cached pages after a mutation and reloads the active level. */
  async refresh(section: Section) {
    if (!this.current) return;
    this.forgetRecent();
    this.pageKeys.delete(this.current);
    for (const [level,ctx] of this.pages) {
      if (level!==this.current && (level.section.set===section.set || section.link ||
          level.info?.related.some(edge=>this.links.some(l=>l.link?.Id===edge.link && l.link.TargetId===section.typeId && l.link.Relation==='created-by')))) {
        ctx.dispose();
        this.pages.delete(level);
      }
    }
    await this.page(this.current,true);
  }

  /** Uses the designated display field, falling back to the record ID when its value is missing. */
  label(set: string, row: Row) {
    const entity = this.definitions.find(d => 'Entity' + d.Id === set);
    const key = entity ? (JSON.parse(entity.Fields) as FieldDefinition[]).find(f => f.display)?.fieldName : 'Name';
    return String((key && row[key]) ?? '#' + row['Id']);
  }

  /** Resolves an entity ID to its published name for relationship labels. */
  entity(id: number) {
    return this.items('Entity').find(e => e['Id'] === id)?.['Name'] ?? '#' + id;
  }

  /** Groups the visible page's links by definition and direction and limits the creator names shown. */
  private indexRelations(edges: EdgeSummary[]) {
    this.relations.clear();
    for (const edge of edges) {
      const link = this.links.find(s=>s.link?.Id===edge.link)?.link;
      if (!link) continue;
      const section = this.records.find(s=>s.typeId===(edge.incoming?link.SourceId:link.TargetId))!;
      const key = 'Entity'+(edge.incoming?link.TargetId:link.SourceId)+'/'+edge.parent;
      const groups = this.relations.get(key) ?? [];
      const relationKey = 'Link'+edge.link+'/'+edge.incoming;
      let group = groups.find(g=>g.key===relationKey);
      if (!group) {
        const creator = link.Relation==='created-by';
        const label=relationshipLabel(link,edge.incoming,section.label,this.links,true);
        group = {section,label,ids:new Set(),key:relationKey,creator:creator && !edge.incoming,total:edge.total};
        groups.push(group);
        this.relations.set(key,groups);
      }
      if (!edge.child) continue;
      if (group.creator && group.ids.size<3) group.label += (group.ids.size?', ':' ')+(edge.label || '#'+edge.child);
      group.ids.add(edge.child);
    }
  }

  /** Returns summaries for a single record without fetching its children. */
  related(set: string, id: string) { return this.relations.get(set + '/' + id) ?? []; }

  /**
   * Submits the editor values through the owning context. On failure it rejects tracked changes while the
   * component retains the form draft.
   */
  async submitRows(section:Section, entries:{row?:Row,values:Record<string,unknown>}[]) {
    const ctx=this.pages.get(this.current!)!;
    if(!entries.length || entries.length>20 || this.current?.section.set!==section.set)
      throw Error('Review the current page and select up to 20 changes.');
    const set=ctx.set;
    try {
      for(const {row,values} of entries){
        this.inspector.capture(section.set,row??{},values);
        const item=row??set.createWithDefaults({
          SchemaRevision:this.definitions.find(d=>d.Id===section.typeId)!.SchemaRevision
        }) as Row;
        if(row)set.beginRow(item);
        for(const [name,value] of Object.entries(values))item[name]=value;
        if(!set.commitRow(item))throw Error('Check values for '+(row?.['Id']??'new record'));
      }
      await ctx.submit();
      this.inspector.record({kind:'Committed',set:section.set,rows:entries.length});
    } finally {set.rejectChanges();}
  }

  async save(section: Section, row: Row | undefined, deleting: boolean, draft: Record<string, unknown>, owner?:ArchivePage) {
    this.inspector.capture(section.set,row??{},draft);
    if(section.set==='EntityLink' && !deleting && this.supportsInverse){
      const value=draft['InverseRelation'] as string|null;
      const error=inverseError(value);
      if(error)throw new Error(error);
      draft={...draft,InverseRelation:value?.trim()||null};
    }
    const ctx = owner ?? (this.schema.includes(section) ? undefined : this.pages.get(this.current!)!);
    const set = ctx?.set ?? this.sets.get(section.set)!;
    let saved=row;
    try {
      if (deleting) {
        if (!row || !set.deleteRow(row)) throw new Error('Cannot delete this row.');
      } else {
        const item = row ?? set.createWithDefaults(section.typeId ? {
          SchemaRevision:this.definitions.find(d=>d.Id===section.typeId)!.SchemaRevision
        } : {}) as Row;
        saved=item as Row;
        if (row) set.beginRow(row);
        for (const field of getEditableFields(set.getFieldInfos())) {
          item[field.fieldName] = parseDynamicInput(draft[field.fieldName], field.dataType);
        }
        if (!set.commitRow(item)) {
          for (const field of getEditableFields(set.getFieldInfos())) {
            const errors = set.fieldErrors(item,field.fieldName);
            if (errors.length) throw new ServiceFailure({code:'Validation',fieldPath:field.fieldName,message:errors.join(' ')});
          }
          throw new Error('Check required values, lengths, ranges and patterns.');
        }
      }
      await (ctx ? ctx.submit() : this.catalog.submitResult(set));
      this.inspector.record({kind:'Committed',set:section.set});
      return saved;
    } catch (error) {
      this.inspector.record({kind:error instanceof ServiceFailure ? error.code??'Validation' : 'Rejected',set:section.set});
      set.rejectChanges();
      throw error;
    }
  }
}
