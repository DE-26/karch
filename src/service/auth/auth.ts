import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment.development';

@Injectable({ providedIn: 'root' })
export class AuthService {

  private readonly baseURL = environment.baseUrl;
  private readonly tokenUrl = `${this.baseURL}/security-services/oauth/token`;
  private readonly basicAuth = 'es-client';

  constructor(private readonly http: HttpClient) {}

  login(username: string, password: string): Observable<any> {
    ['/', '/security-services', '/security-services/oauth'].forEach(path => {
      document.cookie = `ms-auth-token-cookie=; Max-Age=0; path=${path}`;
    });

    const headers = new HttpHeaders({
      'Content-Type': 'application/x-www-form-urlencoded',
      'MS-CLIENT': `es-client`, 
    });
    const body = new HttpParams()
      .set('grant_type', 'password')
      .set('username', username)
      .set('password', password);

    return this.http.post(this.tokenUrl, body.toString(), { headers });
  }

  saveToken(token: string): void {
    localStorage.setItem('authToken', token);
  }

  getToken(): string | null {
    return localStorage.getItem('authToken');
  }

  logout(): void {
    localStorage.removeItem('authToken');
  }
}