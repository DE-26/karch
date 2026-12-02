import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ClassificationView } from './classification-view';

describe('ClassificationView', () => {
  let component: ClassificationView;
  let fixture: ComponentFixture<ClassificationView>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClassificationView]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ClassificationView);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
