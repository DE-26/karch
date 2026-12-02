import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BaseReport } from './base-report';

describe('BaseReport', () => {
  let component: BaseReport;
  let fixture: ComponentFixture<BaseReport>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BaseReport]
    })
    .compileComponents();

    fixture = TestBed.createComponent(BaseReport);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
