import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DbContext, DbSet, IFieldInfo } from 'jriapp-lib';
import { DynamicRecord, formatDynamicValue, getEditableFields, getErrorText, parseDynamicInput, toControlValue } from '../../services/dynamic.service';

class ArchiveContext extends DbContext {}
type Row = DynamicRecord;
interface Section {
  set: string;
  typeId?: number;
  label: string;
  icon: string;
  link?: Row;
}
interface Related {
  section: Section;
  label: string;
  ids: Set<number>;
}
interface Level {
  section: Section;
  label: string;
  search: string;
  ids?: Set<number>;
}
interface FieldDefinition {
  fieldName: string;
  dataType: string;
  isNullable: boolean;
  maxLength?: number;
  range?: string;
  regex?: string;
}

@Component({
  selector: 'app-archive',
  standalone: false,
  templateUrl: './archive.component.html',
  styleUrls: ['./archive.component.scss']
})
export class ArchiveComponent implements OnInit, OnDestroy {
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;
  readonly schema: Section[] = [
    { set: 'Entity', label: 'Entities', icon: 'table' },
    { set: 'EntityType', label: 'Entity types', icon: 'list' },
    { set: 'Navigation', label: 'Navigation', icon: 'sitemap' },
    { set: 'EntityLink', label: 'Entity links', icon: 'share-alt' }
  ];
  readonly types = ['String', 'Integer', 'Decimal', 'Bool', 'Date', 'DateTime'];
  readonly inputTypes: Record<string, string> = { Integer: 'number', Decimal: 'number', Date: 'date', DateTime: 'datetime-local' };
  private catalog = new ArchiveContext();
  private data = new ArchiveContext();
  private sets = new Map<string, DbSet>();
  records: Section[] = [];
  links: Section[] = [];
  active = this.schema[0];
  navigationId?: number;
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
  private readonly relations = new Map<string, Related[]>();
  private destroyed = false;

  constructor(private http: HttpClient) {}

  ngOnInit() { void this.reload(); }
  ngOnDestroy() {
    this.destroyed = true;
    this.catalog.dispose();
    this.data.dispose();
  }

  items(name: string): Row[] {
    return (this.sets.get(name)?.items ?? []) as Row[];
  }

  private async load(ctx: ArchiveContext, sections: Section[]) {
    for (const section of sections) {
      if (this.destroyed) return;
      const set = ctx.dbSets.getDbSet(section.set);
      const query = set.createQuery('ReadRows');
      query.isPagingEnabled = false;
      await query.load();
      this.sets.set(section.set, set);
    }
  }

  async reload(preferred?: string) {
    this.busy = true;
    this.error = '';
    this.sets.clear();
    this.relations.clear();
    this.trail = [];
    this.rows = [];
    this.records = [];
    this.links = [];
    this.catalog.dispose();
    this.data.dispose();
    this.catalog = new ArchiveContext();
    this.data = new ArchiveContext();
    try {
      await this.catalog.initialize({ serviceUrl: '/api/archive-schema', http: this.http });
      await this.load(this.catalog, this.schema);
      if (this.destroyed) return;
      this.select(this.schema[0]);
      const contexts = this.items('Navigation');
      const context = contexts.find(n => n['Id'] === this.navigationId) ?? contexts[0];
      this.navigationId = context?.['Id'];
      if (context) {
        const links = this.items('EntityLink').filter(l => l['NavigationId'] === context['Id']);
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
        await this.data.initialize({ serviceUrl: '/api/archive/' + context['Id'], http: this.http });
        await this.load(this.data, [...this.records, ...this.links]);
        this.indexRelations();
      }
      this.select([...this.records, ...this.links, ...this.schema].find(s => s.set === preferred)
        ?? this.records[0] ?? this.schema[0]);
    } catch (e) {
      this.error = getErrorText(e);
    } finally {
      this.busy = false;
    }
  }

  entity(id: number) {
    return this.items('Entity').find(e => e['Id'] === id)?.['Name'] ?? '#' + id;
  }

  // One context owns all levels. Index the two directions of each junction once per load.
  private indexRelations() {
    const types = new Map(this.records.map(section => [section.typeId, section]));
    for (const { set, link } of this.links) {
      if (!link) continue;
      const source = types.get(link['SourceId'])!;
      const target = types.get(link['TargetId'])!;
      const add = (from: Section, id: number, to: Section, other: number, incoming: boolean) => {
        const key = from.set + '/' + id;
        const groups = this.relations.get(key) ?? [];
        const creator = link['Relation'] === 'created-by';
        const label = creator ? (incoming ? 'Created ' + to.label : 'Created by')
          : incoming ? to.label + ' (' + link['Relation'] + ')' : link['Relation'] + ' ' + to.label;
        let group = groups.find(g => g.label === label && g.section === to);
        if (!group) {
          group = { section: to, label, ids: new Set() };
          groups.push(group);
          this.relations.set(key, groups);
        }
        group.ids.add(other);
      };
      for (const edge of this.items(set)) {
        add(source, edge['SourceId'], target, edge['TargetId'], false);
        add(target, edge['TargetId'], source, edge['SourceId'], true);
      }
    }
    for (const groups of this.relations.values()) {
      for (const group of groups) {
        if (group.label !== 'Created by') continue;
        const name = getEditableFields(this.sets.get(group.section.set)!.getFieldInfos())[0].fieldName;
        const creators = this.items(group.section.set).filter(r => group.ids.has(r['Id']));
        group.label += ' ' + creators.map(r => r[name]).join(', ');
      }
    }
  }

  related(row: Row) {
    return this.relations.get(this.active.set + '/' + row['Id']) ?? [];
  }

  drill(row: Row, group: Related) {
    this.trail[this.trail.length - 1].search = this.search;
    const name = this.display(row, this.fields[0]) || '#' + row['Id'];
    this.trail.push({ section: group.section, label: name + ' / ' + group.section.label, ids: group.ids, search: '' });
    this.showLevel();
  }

  goUp(index: number) {
    this.trail.length = index + 1;
    this.showLevel();
  }

  select(section: Section) {
    this.trail = [{ section, label: section.label, search: '' }];
    this.showLevel();
  }

  private showLevel() {
    const { section, search } = this.trail[this.trail.length - 1];
    this.active = section;
    this.search = search;
    this.error = '';
    this.fields = getEditableFields(this.sets.get(section.set)?.getFieldInfos() ?? []);
    this.choices = {};
    const options = (set: string) => {
      const first = getEditableFields(this.sets.get(set)?.getFieldInfos() ?? [])[0]?.fieldName;
      return this.items(set).map(r => ({ id: r['Id'], label: (r[first] ?? '') + ' (#' + r['Id'] + ')' }));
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
    const term = this.search.trim().toLowerCase();
    const ids = this.trail[this.trail.length - 1]?.ids;
    this.rows = this.items(this.active.set).filter(r => (!ids || ids.has(r['Id'])) &&
      (!term || this.fields.some(f => this.display(r, f).toLowerCase().includes(term))));
  }

  open(row?: Row, deleting = false) {
    this.editing = row;
    this.deleting = deleting;
    this.error = '';
    this.draft = {};
    for (const f of this.fields) {
      const value = row?.[f.fieldName];
      this.draft[f.fieldName] = value == null ? null : toControlValue(value, f.dataType);
    }
    if (this.active.set === 'Entity') {
      this.definitions = row ? JSON.parse(row['Fields']) : [
        { fieldName: 'Id', dataType: 'Integer', isNullable: false, isPrimaryKey: 1, isAutoGenerated: true, isReadOnly: true },
        { fieldName: 'Name', dataType: 'String', isNullable: false, maxLength: 120 }
      ] as FieldDefinition[];
    }
    if (!row && this.active.set === 'EntityLink') this.draft['NavigationId'] = this.navigationId;
    this.editor.nativeElement.showModal();
  }

  addField() { this.definitions.push({ fieldName: '', dataType: 'String', isNullable: true }); }

  async save() {
    const name = this.active.set;
    const ctx = this.schema.includes(this.active) ? this.catalog : this.data;
    this.busy = true;
    this.error = '';
    try {
      if (this.deleting) {
        if (!this.editing!._aspect.deleteItem()) throw new Error('Cannot delete this row.');
      } else {
        if (name === 'Entity') {
          for (const f of this.definitions) if (f.maxLength == null) delete f.maxLength;
          this.draft['Fields'] = JSON.stringify(this.definitions);
        }
        const item = this.editing ?? this.sets.get(name)!.addNew() as Row;
        item._aspect.beginEdit();
        for (const f of this.fields) item[f.fieldName] = parseDynamicInput(this.draft[f.fieldName], f.dataType);
        if (!item._aspect.endEdit()) throw new Error('Check required values, lengths, ranges and patterns.');
      }
      await ctx.submitChanges();
      this.editor.nativeElement.close();
      await this.reload(name);
    } catch (e) {
      ctx.rejectChanges();
      this.error = getErrorText(e);
    } finally {
      this.busy = false;
    }
  }
}
