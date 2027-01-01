import { Injectable, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DbContext, DbSet } from 'jriapp-lib';
import { DynamicRecord, getEditableFields, parseDynamicInput } from '../../services/dynamic.service';

class ArchiveContext extends DbContext {
  private failure?: unknown;

  constructor() {
    super();
    this.addOnSubmitError(args => {
      args.isHandled = true;
      this.failure = args.error;
    }, 'archive');
  }

  async submit() {
    this.failure = undefined;
    try {
      await this.submitChanges();
    } catch (e) {
      throw this.failure ?? e ?? new Error('Save failed. Refresh and try again.');
    }
  }
}
export type Row = DynamicRecord;
export interface Section {
  set: string;
  typeId?: number;
  label: string;
  icon: string;
  link?: LinkRow;
}
export interface Related {
  section: Section;
  label: string;
  ids: Set<number>;
  key?: string;
  creator?: boolean;
}
export interface Level {
  section: Section;
  label: string;
  search: string;
  ids?: Set<number>;
  parent?: number;
  cursor?: string;
  back?: boolean;
  offset?: number;
  size?: number;
  sort?: string;
  descending?: boolean;
  scroll?: number;
  selected?: number[];
  field?: string;
  page?: number;
  info?: PageInfo;
  key?: string;
}
interface EdgeSummary { parent: number; link: number; incoming: boolean; child: number; label?: string }
interface PageInfo { next?: string; previous?: string; generation: number; unresolved: boolean; related: EdgeSummary[] }
export interface Job { stage: string; processed: number; total: number; error?: string; started: string }
export interface FieldDefinition {
  index?: string;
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


export type LinkRow = Row & { Id: number, NavigationId: number, SourceId: number, TargetId: number, Relation: string };
export type DefinitionRow = Row & { Id: number, Name: string, Fields: string, EntityTypeId: number, SchemaRevision: number };
export interface Version { revision: number; name: string; fields: FieldDefinition[] }
export interface Draft { entity: number; kind: number; name: string; fields: FieldDefinition[]; baseRevision: number; token: string }
export interface Issue { fieldId: string; name: string; original: unknown; reason: string }
export interface Preview {
  draft: Draft; preview: number; affected: number; total: number;
  groups: { reason: string; count: number; samples: { record: number; issue: Issue }[] }[];
}
export interface Inspection {
  id: number; revision: number; schema: number; published: number; label: string; deleted: boolean;
  values: Record<string, unknown>; issues: Issue[];
}
export interface EventRow {
  entry: { change: number; revision: number; schema: number; operation: string; actor: string;
    at: string; restoredFrom?: number; values: Record<string, unknown> };
  edgeStarts?: number[];
  edges: { edge: number; label: string; entity: string; outgoing: boolean; relation: string; id: number }[];
}
export interface Mutation {
  id: number; revision: number; schema: number; values: Record<string, unknown>; operation: string; restoreFrom?: number;
}
@Injectable()
export class ArchiveService implements OnDestroy {
  readonly schema: Section[] = [
    { set: 'Entity', label: 'Entities', icon: 'table' },
    { set: 'EntityType', label: 'Entity types', icon: 'list' },
    { set: 'Navigation', label: 'Navigation', icon: 'sitemap' },
    { set: 'EntityLink', label: 'Entity links', icon: 'share-alt' }
  ];

  private catalog = new ArchiveContext();
  private metadata?: Parameters<ArchiveContext['initialize']>[1];
  private pages = new Map<Level,ArchiveContext>();
  private current?: Level;
  trigram = false;
  private sequence = 0;
  private readonly recent = new Map<string,{ctx:ArchiveContext;info:PageInfo}>();
  private readonly pageKeys = new Map<Level,string>();
  private forgetRecent() {
    this.recent.forEach(page=>page.ctx.dispose());
    this.recent.clear();
  }
  job(entity: number, command: string, expected = '00000000-0000-0000-0000-000000000000') {
    return this.post<Job>('/api/archive-schema/jobs/'+entity+'/'+command+'?expected='+expected,{});
  }
  private readonly historical = new Map<string, ArchiveContext>();
  readonly sets = new Map<string, DbSet>();
  records: Section[] = [];
  links: Section[] = [];
  navigationId?: number;
  drafts: Draft[] = [];
  inspections = new Map<number, Inspection[]>();
  private readonly relations = new Map<string, Related[]>();
  private epoch = 0;
  constructor(private http: HttpClient) {}

  get url() { return '/api/archive/' + this.navigationId; }
  get definitions() { return this.items('Entity') as DefinitionRow[]; }
  get<T>(path: string) { return this.http.get<T>(path).toPromise(); }
  post<T>(path: string, body: unknown) { return this.http.post<T>(path, body).toPromise(); }
  versions(id: number) { return this.get<Version[]>('/api/archive-schema/versions/' + id); }
  inspect(entity: number, suffix = '') { return this.get<Inspection[]>(this.url + '/inspect/' + entity + suffix); }
  count(set: string) { return this.schema.some(s=>s.set===set) ? this.items(set).length : ''; }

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
  async discard(draft: Draft) {
    await this.http.delete('/api/archive-schema/drafts/' + draft.entity + '/' + draft.token).toPromise();
    this.drafts = this.drafts.filter(d => d.entity !== draft.entity);
  }

  ngOnDestroy() {
    this.epoch++;
    this.catalog.dispose();
    this.release([]);
    for (const ctx of this.historical.values()) ctx.dispose();
  }
  items(name: string): Row[] {
    return (this.sets.get(name)?.items ?? []) as Row[];
  }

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
    this.metadata = undefined;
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
      const [metadata,trigram] = await Promise.all([
        this.get<NonNullable<typeof this.metadata>>(this.url+'/metadata/'),
        this.get<boolean>('/api/archive-schema/trigram')
      ]);
      if (epoch!==this.epoch) return;
      this.metadata = metadata;
      this.trigram = trigram;
    }
  }

  release(keep: Level[]) {
    ++this.sequence;
    for (const [level,ctx] of this.pages) {
      if (keep.includes(level)) continue;
      ctx.dispose();
      this.pages.delete(level);
      this.pageKeys.delete(level);
      this.sets.delete(level.section.set);
    }
    if (!keep.length) { this.current = undefined; this.forgetRecent(); this.pageKeys.clear(); }
  }

  scope(level: Level) {
    const [set,direction] = level.key?.split('/') ?? [];
    return set ? {link:Number(set.slice(4)),parent:level.parent,incoming:direction==='true'} : {};
  }

  private async request(level: Level) {
    const ctx = new ArchiveContext();
    try {
      await ctx.initialize({serviceUrl:this.url,http:this.http},structuredClone(this.metadata));
      const set = ctx.dbSets.getDbSet(level.section.set);
      const query = set.createQuery('ReadRows');
      query.isPagingEnabled = true;
      query.isIncludeTotalCount = false;
      query.pageSize = level.size ?? 50;
      query.loadPageCount = 1;
      query.params = {scope: JSON.stringify({...this.scope(level), search:level.search.trim(),
        schema:this.definitions.find(d=>d.Id===level.section.typeId)?.SchemaRevision,
        generation:level.info?.generation, cursor:level.cursor, back:!!level.back, offset:level.offset,field:level.field})};
      query.orderBy(level.sort || 'Id',level.descending?'DESC':'ASC');
      const info = (await query.load()).outOfBandData as PageInfo;
      return {ctx,info,set};
    } catch (e) { ctx.dispose(); throw e; }
  }

  async pick(section: Section, search: string, cursor?: string) {
    const {ctx,set,info} = await this.request({section,label:'',search,cursor,size:25});
    try {
      return {choices:(set.items as Row[]).map(r=>({id:r['Id'],label:this.label(section.set,r)+' (#'+r['Id']+')'})),next:info.next};
    } finally {ctx.dispose();}
  }

  async page(level: Level, force=false) {
    const seq = ++this.sequence;
    let ctx = this.pages.get(level);
    if (!ctx || force) {
      const key=JSON.stringify([this.url,level.section.set,level.parent,level.key,level.search,level.field,level.sort,level.descending,level.size,level.page??1]);
      const prev=this.pageKeys.get(level);
      const cached=this.recent.get(key);
      this.recent.delete(key);
      const loaded = cached ?? await this.request(level);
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
      this.pageKeys.set(level,key);
      ctx = loaded.ctx;
      this.pages.set(level,ctx);
      level.info = loaded.info;
    }
    this.current = level;
    const section = level.section;
    this.sets.set(section.set,ctx.dbSets.getDbSet(section.set));
    this.indexRelations(level.info!.related);
    if (section.typeId) {
      this.inspections.set(section.typeId,this.items(section.set).filter(row=>row['UpgradeStatus']==='Available')
        .map(row=>({id:row['Id'],revision:row['Revision'],schema:row['StoredSchema'],published:row['SchemaRevision'],
          deleted:false,label:this.label(section.set,row),issues:[],values:{}})));
    }
    return true;
  }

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

  label(set: string, row: Row) {
    const entity = this.definitions.find(d => 'Entity' + d.Id === set);
    const key = entity ? (JSON.parse(entity.Fields) as FieldDefinition[]).find(f => f.display)?.fieldName : 'Name';
    return String((key && row[key]) ?? '#' + row['Id']);
  }

  entity(id: number) {
    return this.items('Entity').find(e => e['Id'] === id)?.['Name'] ?? '#' + id;
  }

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
        const label = creator ? (edge.incoming?'Created '+section.label:'Created by')
          : edge.incoming ? section.label+' ('+link.Relation+')' : link.Relation+' '+section.label;
        group = {section,label,ids:new Set(),key:relationKey,creator:creator && !edge.incoming};
        groups.push(group);
        this.relations.set(key,groups);
      }
      if (group.creator && group.ids.size<3) group.label += (group.ids.size?', ':' ')+(edge.label || '#'+edge.child);
      group.ids.add(edge.child);
    }
  }

  related(set: string, id: number) { return this.relations.get(set + '/' + id) ?? []; }

  async save(section: Section, row: Row | undefined, deleting: boolean, draft: Record<string, unknown>) {
    const ctx = this.schema.includes(section) ? this.catalog : this.pages.get(this.current!)!;
    const set = this.sets.get(section.set)!;
    try {
      if (deleting) {
        if (!row?._aspect.deleteItem()) throw new Error('Cannot delete this row.');
      } else {
        const item = row ?? set.addNew() as Row;
        item._aspect.beginEdit();
        if (!row && section.typeId) {
          const schema = this.definitions.find(d => d.Id === section.typeId)!;
          item._aspect._setFieldVal('SchemaRevision', schema.SchemaRevision);
        }
        for (const field of getEditableFields(set.getFieldInfos())) {
          item[field.fieldName] = parseDynamicInput(draft[field.fieldName], field.dataType);
        }
        if (!item._aspect.endEdit()) throw new Error('Check required values, lengths, ranges and patterns.');
      }
      await ctx.submit();
    } catch (error) {
      ctx.rejectChanges();
      throw error;
    }
  }
}
