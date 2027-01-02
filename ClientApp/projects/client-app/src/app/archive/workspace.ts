export type View = 'table' | 'tree' | 'graph';
export interface Step { parent: string; key: string }
export interface Selection { navigation: number; entity: number; id: string; path: Step[] }

/** Coordinates views without sharing tracked rows or leases between them. */
export class Workspace {
  private readonly preferenceKey = 'archive.layout.v1';
  selection?: Selection;
  view: View = 'table';
  details = false;
  width = 270;
  query = '';
  anchor?: string;

  select(navigation: number, entity: number, id: string, path: Step[]) {
    this.selection = { navigation, entity, id, path: path.map(step => ({...step})) };
    this.anchor = id;
    this.details = true;
  }
  switchView(view: View) { this.view = view; }
  constructor() {
    try {
      const value = Number(localStorage.getItem(this.preferenceKey));
      if (value >= 180 && value <= 430) this.width = value;
    } catch { /* Storage is optional. */ }
  }
  resize(width: number) {
    this.width = Math.max(180, Math.min(430, width));
    try { localStorage.setItem(this.preferenceKey, String(this.width)); }
    catch { /* Keep this tab usable when storage is disabled. */ }
  }
  reset() {
    this.selection = undefined;
    this.anchor = undefined;
    this.query = '';
    this.details = false;
    this.view = 'table';
  }
}
