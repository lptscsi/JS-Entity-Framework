import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, Observable } from 'rxjs';
import { Utils } from 'jriapp-lib';
import { AdwService } from '../../../services/adw.service';

type EntityKind = 'categories' | 'models';

@Component({
  standalone: false,
  selector: 'app-readonly-entity',
  templateUrl: './readonly-entity.component.html',
  styleUrls: ['./readonly-entity.component.scss']
})
export class ReadOnlyEntityComponent implements OnInit, OnDestroy {
  initialized$: Observable<boolean> = new BehaviorSubject<boolean>(false);
  entity: EntityKind = 'categories';
  title = '';
  dbSet: any = null;
  count = 0;
  isLoading = false;

  private uniqueID = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly adwService: AdwService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  async ngOnInit(): Promise<void> {
    const initialized = new BehaviorSubject<boolean>(false);
    this.initialized$ = initialized;
    this.uniqueID = Utils.core.getNewID('readonly-entity');
    this.entity = (this.route.snapshot.data['entity'] as EntityKind) ?? 'categories';
    this.title = this.entity === 'models' ? 'Product Models' : 'Product Categories';

    await this.adwService.initPromise;
    await this.adwService.loadStaticData();

    this.dbSet = this.entity === 'models'
      ? this.adwService.dbContext.dbSets.ProductModel
      : this.adwService.dbContext.dbSets.ProductCategory;

    const sync = () => {
      this.count = this.dbSet?.count ?? 0;
      this.isLoading = !!this.dbSet?.isLoading;
      this.cdr.detectChanges();
    };
    this.dbSet.addOnCollChanged(() => sync(), this.uniqueID);
    this.dbSet.addOnLoaded(() => sync(), this.uniqueID);
    this.dbSet.objEvents.onProp('isLoading', () => sync(), this.uniqueID);

    const query = this.entity === 'models'
      ? this.dbSet.createReadProductModelQuery()
      : this.dbSet.createReadProductCategoryQuery();
    query.isClearPrevData = true;
    try {
      await query.load();
    }
    catch {
      // the context reports service failures through the global error toast
    }
    sync();
    initialized.next(true);
  }

  ngOnDestroy(): void {
    if (this.dbSet) {
      this.dbSet.objEvents.offNS(this.uniqueID);
    }
  }
}
