import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule, Plus } from 'lucide-angular';
import { ToastService } from '../../../service/ToastService/toast-service';
import {
  CollectionAdminService,
  DEFAULT_NODE_SOLR_QUERY,
  MetadataFieldOption,
  VirtualCollectionSaveRequest
} from '../../../service/CollectionService/collection-admin.service';
import {
  CollectionGroupDraft,
  CollectionGroupDraftStore,
  isCollectionGroupDraft
} from './collection-group-draft';

interface GroupRow {
  key: number;
  name: string;
  groupField: string;
  isNew: boolean;
}

@Component({
  selector: 'app-collection-group-management',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, TranslateModule],
  templateUrl: './collection-group-management.html',
  styleUrl: './collection-group-management.scss'
})
export class CollectionGroupManagement implements OnInit {
  readonly Plus = Plus;

  private readonly api = inject(CollectionAdminService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly groupDraftStore = inject(CollectionGroupDraftStore);

  private draft: CollectionGroupDraft | null = null;
  private keySeq = 0;

  groups = signal<GroupRow[]>([]);
  fields = signal<MetadataFieldOption[]>([]);
  loadingFields = signal(false);

  fieldOptions = computed<MetadataFieldOption[]>(() => {
    const options = this.fields().filter(field =>
      typeof field.facetable === 'boolean'
        ? field.facetable
        : field.fieldType?.toLowerCase() === 'string'
    );
    const selectedFields = [...new Set(this.groups().map(group => group.groupField))]
      .filter(field => field && !options.some(option => option.fieldName === field));
    return [
      ...options,
      ...selectedFields.map(field => ({ fieldName: field, fieldLabel: field, fieldType: 'string' }))
    ];
  });

  ngOnInit(): void {
    const navigationState = this.router.getCurrentNavigation()?.extras.state;
    const stateDraft = navigationState?.['collectionDraft']
      ?? window.history.state?.collectionDraft
      ?? this.groupDraftStore.take();
    if (!isCollectionGroupDraft(stateDraft)) {
      this.toast.error(this.translate.instant('COLLECTION_GROUP.ERRORS.NO_DRAFT'));
      this.router.navigate(['/collections-designer']);
      return;
    }

    this.draft = stateDraft;
    this.groupDraftStore.set(stateDraft);
    this.groups.set(
      stateDraft.body.nodes
        .filter(node => node.nodeType === 'GROUP')
        .map(node => ({
          key: ++this.keySeq,
          name: node.name,
          groupField: node.groupField ?? '',
          isNew: false
        }))
    );
    this.loadFields(this.formFromQuery(stateDraft.body.solrQuery));
  }

  addGroup(): void {
    this.groups.update(groups => [...groups, {
      key: ++this.keySeq,
      name: '',
      groupField: '',
      isNew: true
    }]);
  }

  move(index: number, direction: -1 | 1): void {
    const target = index + direction;
    this.groups.update(groups => {
      if (target < 0 || target >= groups.length) return groups;
      const reordered = [...groups];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  }

  removeGroup(index: number): void {
    this.groups.update(groups => groups.filter((_, groupIndex) => groupIndex !== index));
  }

  onGroupFieldChanged(index: number, fieldName: string): void {
    const field = this.fieldOptions().find(option => option.fieldName === fieldName);
    this.groups.update(groups => groups.map((group, groupIndex) => {
      if (groupIndex !== index) return group;
      return {
        ...group,
        groupField: fieldName,
        name: group.name.trim() ? group.name : (field?.fieldLabel ?? '')
      };
    }));
  }

  applyChanges(): void {
    if (!this.draft) return;
    const body: VirtualCollectionSaveRequest = {
      ...this.draft.body,
      nodes: [
        ...this.groups().map((group, index) => ({
          name: group.name.trim() || group.groupField.trim(),
          nodeType: 'GROUP' as const,
          solrQuery: DEFAULT_NODE_SOLR_QUERY,
          groupField: group.groupField,
          sortOrder: index + 1,
          active: true
        })),
        ...this.draft.body.nodes
          .filter(node => node.nodeType !== 'GROUP')
          .map((node, index) => ({ ...node, sortOrder: this.groups().length + index + 1 }))
      ]
    };

    this.returnToDesigner({ ...this.draft, body });
  }

  goSettings(): void {
    this.groupDraftStore.clear();
    this.router.navigate(['/settings']);
  }

  private returnToDesigner(draft: CollectionGroupDraft): void {
    this.groupDraftStore.set(draft);
    this.router.navigate(['/collections-designer'], {
      state: { collectionDraft: draft }
    });
  }

  private loadFields(formName?: string): void {
    this.loadingFields.set(true);
    this.api.metadataFields(formName).subscribe({
      next: fields => {
        this.fields.set(fields ?? []);
        this.loadingFields.set(false);
      },
      error: () => {
        this.loadingFields.set(false);
        this.toast.error(this.translate.instant('COLLECTION_GROUP.ERRORS.FIELDS_LOAD_FAILED'));
      }
    });
  }

  private formFromQuery(query: string): string | undefined {
    return /Y_METADATA_FORM\s*:\s*"([^"]+)"/.exec(query ?? '')?.[1];
  }
}