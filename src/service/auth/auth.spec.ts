import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from './auth';

describe('AuthService', () => {
  let service: AuthService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(AuthService);
    httpTestingController = TestBed.inject(HttpTestingController);
    document.cookie = 'ms-auth-token-cookie=stale; path=/';
  });

  afterEach(() => {
    httpTestingController.verify();
    document.cookie = 'ms-auth-token-cookie=; Max-Age=0; path=/';
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('removes an existing auth cookie before sending a login request', () => {
    service.login('user', 'password').subscribe();

    expect(document.cookie).not.toContain('ms-auth-token-cookie=stale');
    const request = httpTestingController.expectOne(`${service['tokenUrl']}`);
    expect(request.request.method).toBe('POST');
    request.flush({ access_token: 'new-token' });
  });
});
