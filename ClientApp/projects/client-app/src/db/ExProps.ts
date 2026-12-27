import * as RIAPP from "jriapp-lib";
import * as FOLDERBROWSER_SVC from "./folderDB";

export const infoType = "BASE_ROOT";

/**
 * Per-item extra properties kept for folderDB/metadata compatibility.
 * The tree view (tree-sample component) uses its own node model instead.
 */
export class ExProps extends RIAPP.BaseObject {
  private _item: FOLDERBROWSER_SVC.FileSystemObject | null;

  constructor(item: FOLDERBROWSER_SVC.FileSystemObject, _dbContext?: FOLDERBROWSER_SVC.DbContext) {
    super();
    this._item = item;
  }

  get item() { return this._item; }

  override dispose() {
    if (this.getIsDisposed())
      return;
    this.setDisposing();
    this._item = null;
    super.dispose();
  }
}
