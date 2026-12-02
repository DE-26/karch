import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Login } from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should open the forgot password modal', () => {
    component.openForgotPassword();

    expect(component.isForgotPasswordOpen()).toBeTrue();
  });

  it('should show a reset confirmation for a valid email', () => {
    component.resetEmail.set('user@example.com');
    component.submitForgotPassword();

    expect(component.resetMessage()).toContain('sent');
    expect(component.isForgotPasswordOpen()).toBeTrue();
  });
});
