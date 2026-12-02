import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MyReportsQueue } from './my-reports-queue';

describe('MyReportsQueue', () => {
  let component: MyReportsQueue;
  let fixture: ComponentFixture<MyReportsQueue>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MyReportsQueue]
    })
    .compileComponents();

    fixture = TestBed.createComponent(MyReportsQueue);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
