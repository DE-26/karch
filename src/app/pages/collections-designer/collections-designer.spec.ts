import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ToastService } from '../../../service/ToastService/toast-service';
import { CollectionAdminService } from '../../../service/CollectionService/collection-admin.service';

import { CollectionsDesigner } from './collections-designer';

describe('CollectionsDesigner', () => {
  let component: CollectionsDesigner;
  let fixture: ComponentFixture<CollectionsDesigner>;
  let api: jasmine.SpyObj<CollectionAdminService>;
  let toast: jasmine.SpyObj<ToastService>;

  const fields = [
    { fieldName: 'category', fieldLabel: 'Category', fieldType: 'string', facetable: true }
  ];

  beforeEach(async () => {
    api = jasmine.createSpyObj<CollectionAdminService>(
      'CollectionAdminService',
      ['list', 'get', 'metadataFields', 'create', 'update', 'delete']
    );
    api.list.and.returnValue(of([]));
    api.metadataFields.and.returnValue(of(fields));
    api.create.and.returnValue(of({ id: 1 }));
    api.update.and.returnValue(of({}));
    api.delete.and.returnValue(of(undefined));
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);

    await TestBed.configureTestingModule({
      imports: [CollectionsDesigner],
      providers: [
        { provide: CollectionAdminService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CollectionsDesigner);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('requires a collection name and a valid Solr query', () => {
    component.newCollection();
    component.name.set('Invoices');
    component.solrQuery.set('*:*');

    component.save();

    expect(api.create).not.toHaveBeenCalled();
    expect(component.errors()['solrQuery']).toBeTruthy();
  });

  it('accepts and submits Y_METADATA_FORM:"Invoices" as a valid Solr query', () => {
    const query = 'Y_METADATA_FORM:"Any form value here"';
    component.newCollection();
    component.name.set('Invoices');
    component.solrQuery.set(query);

    component.onSolrBlur();
    component.save();

    expect(api.metadataFields).toHaveBeenCalledWith('Any form value here');
    expect(api.create).toHaveBeenCalled();
    expect(api.create.calls.mostRecent().args[0].solrQuery).toBe(query);
    expect(component.errors()['solrQuery']).toBeUndefined();
  });

  it('sends one terminal DOCUMENTS node after GROUP nodes', () => {
    component.newCollection();
    component.name.set('Invoices');
    component.solrQuery.set('Y_METADATA_FORM:"Invoices"');

    component.save();

    const payload = api.create.calls.mostRecent().args[0];
    expect(payload.nodes.length).toBe(1);
    expect(payload.nodes[0].nodeType).toBe('DOCUMENTS');
    expect(payload.nodes[0].solrQuery).toBe('*:*');
    expect(payload.nodes[0].sortOrder).toBe(1);
  });

  it('blocks blank grouping levels', () => {
    component.newCollection();
    component.name.set('Invoices');
    component.solrQuery.set('Y_METADATA_FORM:"Invoices"');
    component.addGroup();

    component.save();

    expect(api.create).not.toHaveBeenCalled();
    expect(component.errors()['g0.name']).toBeTruthy();
    expect(component.errors()['g0.field']).toBeTruthy();
  });

  it('blocks duplicate grouping fields', () => {
    component.newCollection();
    component.name.set('Invoices');
    component.solrQuery.set('Y_METADATA_FORM:"Invoices"');
    component.addGroup();
    component.updateGroup(0, { name: 'By category', groupField: 'category' });
    component.addGroup();
    component.updateGroup(1, { name: 'Another category level', groupField: 'category' });

    component.save();

    expect(api.create).not.toHaveBeenCalled();
    expect(component.errors()['g1.field']).toContain('already used');
  });

  it('clears stale grouping errors when a row is removed and a new group is added', () => {
    component.newCollection();
    component.name.set('Invoices');
    component.solrQuery.set('Y_METADATA_FORM:"Invoices"');
    component.addGroup();
    component.addGroup();
    component.updateGroup(0, { name: 'By category', groupField: 'category' });

    component.save();
    expect(component.errors()['g1.name']).toBeTruthy();
    expect(component.errors()['g1.field']).toBeTruthy();

    component.removeGroup(0);
    component.addGroup();

    expect(component.errors()['g1.name']).toBeUndefined();
    expect(component.errors()['g1.field']).toBeUndefined();
  });

  it('shows API validation errors beside fields and retains unsaved values', () => {
    api.create.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400,
      error: {
        errors: {
          name: 'Name is already in use.',
          'nodes[0].groupField': 'Group field rejected.'
        }
      }
    })));
    component.newCollection();
    component.name.set('My invoices');
    component.solrQuery.set('Y_METADATA_FORM:"Invoices"');

    component.save();

    expect(component.name()).toBe('My invoices');
    expect(component.solrQuery()).toBe('Y_METADATA_FORM:"Invoices"');
    expect(component.errors()['name']).toBe('Name is already in use.');
    expect(component.formError()).toContain('Group field rejected.');
    expect(component.saving()).toBeFalse();
  });
});
