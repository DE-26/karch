import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';


export interface ApiUser {
  id: number;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  roles: string[];
  status: string;
  isExternalUser: boolean;
  bpShowTrans: boolean;
  lastSuccess: number;
  mobile?: string | null;
  twoFANotify?: boolean | null;
}

interface UserListResponse {
  data: ApiUser[];
  totalRecords: number;
}

export interface UserListResult {
  users: ApiUser[];
  totalRecords: number;
}

export interface UserListRequest {
  start: number;
  limit: number;
  firstName?: string;
  lastName?: string;
  userId?: string;
  status?: string;
}

export interface UpdateAuthPermissionRequest {
  userId: string | string[];
  groupId: string | null;
  permissions: {
    [permissionType: string]: string[];
  };
}

export interface AuthPermissionTypeResponse {
  content: string[];
  total_elements: number;
  message: string;
}

export interface UpdateAuthPermissionResponse {
  permissions?: Array<{
    id: number | string;
    permission_type: string;
    permission_value: string;
    user_id: string | null;
    group_id: string | null;
  }>;
  total_elements?: number;
  message?: string;
}

export interface UpdateUserRequest {
  id: number | null;
  userId: string;
  firstName: string;
  lastName: string;
  password: string | null;
  mobile: string | null;
  twoFANotify: boolean | null;
  email: string;
  status: string;
  isExternalUser: boolean;
  bpShowTrans: boolean;
  roles: string[];
}

export interface AuthGroup {
  id: string;
  group_name: string;
  description?: string | null;
}

export interface AddAuthGroupRequest {
  groupName: string;
  description?: string;
}

export interface UpdateAuthGroupRequest {
  id: number;
  groupName: string;
  description: string;
}
export interface AddAuthGroupResponse {
  id: string;
  group_name: string;
  description: string | null;
  message: string;
}

interface AuthGroupListResponse {
  content: Array<{
    id: string;
    group_name: string;
    FIELD_DESCRIPTION?: string | null;
  }>;
  total_elements: number;
  message: string;
}

export interface AddAuthGroupUserRequest {
  userId: string;
  groupIds: string[];
}

export interface AddAuthGroupUserResponse {
  content?: Array<{
    id: number;
    user_id: string;
    group_id: string;
    group_name: string;
  }>;
  message?: string;
}

export interface AuthGroupUserItem {
  group_id: string;
  group_name: string;
}

export interface AuthGroupUserResponse {
  user_id: string;
  content: AuthGroupUserItem[];
}

export interface ChangePasswordRequest {
  userId: string;
  oldPassword: string;
  newPassword: string;
}

export interface GetAllPermissionsResponse {
  userId: string[];
  groupId: string | null;
  permissions: {
    [permissionType: string]: string[];
  };
  total_elements: number;
  message: string;
}

export interface UpdateAuthPermissionResponse {
  permissions?: Array<{
    id: number | string;
    permission_type: string;
    permission_value: string;
    user_id: string | null;
    group_id: string | null;
  }>;
  total_elements?: number;
  message?: string;
}

const ENDPOINTS = {
  searchUser: `${environment.baseUrl}/security-services/security/secure/searchUser`,
  updateUser: `${environment.baseUrl}/security-services/security/secure/updateUser`,
  getUserRoles: `${environment.baseUrl}/im-services/secure/user/external/getRoles`,
  validatePassword: `${environment.baseUrl}/security-services/secure/security/validatePassword`,
  getAuthGroup: `${environment.baseUrl}/im-services/secure/user/external/getAuthGroup`,
  addAuthGroupUser: `${environment.baseUrl}/im-services/secure/user/external/addAuthGroupUser`,
  updateAuthPermissions: `${environment.baseUrl}/im-services/secure/user/external/updateAuthPermissions`,
  getAllPermissions: `${environment.baseUrl}/im-services/secure/user/external/getAllPermissions`,
  getAuthPermissionTypes: `${environment.baseUrl}/im-services/secure/user/external/getAuthPermissionTypes`,
  addAuthGroupUrl: `${environment.baseUrl}/im-services/secure/user/external/addAuthGroup`,
  getAuthGroupUser: (userId: string) =>
    `${environment.baseUrl}/im-services/secure/user/external/getAuthGroupUser/${userId}`,
  deleteAuthGroupUrl: `${environment.baseUrl}/im-services/secure/user/external/deleteAuthGroup`,
  updateAuthGroupUrl: `${environment.baseUrl}/im-services/secure/user/external/updateAuthGroup`
};



@Injectable({
  providedIn: 'root'
})
export class UserService {
  private readonly changePasswordUrl = `${environment.baseUrl}/security-services/secure/security/changePassword`;

  getToken(): string | null { return localStorage.getItem('authToken'); }

  private authHeaders(): HttpHeaders {
    return new HttpHeaders({ 'Authorization': `Bearer ${this.getToken()}` });
  }

  constructor(private http: HttpClient) {}

  getUsers(request: UserListRequest): Observable<UserListResult> {
    return this.http
      .request<UserListResponse>('POST', ENDPOINTS.searchUser, { body: request, headers: this.authHeaders() })
      .pipe(
        map(response => ({
          users: response.data ?? [],
          totalRecords: response.totalRecords ?? 0
        }))
      );
  }

  updateUser(request: UpdateUserRequest): Observable<any> {
    return this.http.post(ENDPOINTS.updateUser, request, { headers: this.authHeaders() });
  }

  getUserRoles(): Observable<string[]> {
    return this.http.get<string[]>(ENDPOINTS.getUserRoles, { headers: this.authHeaders() });
  }

  validatePassword(userId: string, password: string): Observable<string[]> {
    const payload = { userId, password };
    return this.http.post<string[]>(ENDPOINTS.validatePassword, payload, { headers: this.authHeaders() });
  }

getAuthGroups(): Observable<AuthGroup[]> {
  return this.http
    .get<AuthGroupListResponse>(
      ENDPOINTS.getAuthGroup,
      { headers: this.authHeaders() }
    )
    .pipe(
      map(response =>
        (response.content ?? []).map(group => ({
          id: group.id,
          group_name: group.group_name,
          description: group.FIELD_DESCRIPTION ?? ''
        }))
      )
    );
}

  addAuthGroupUser(request: AddAuthGroupUserRequest): Observable<AddAuthGroupUserResponse> {
    return this.http.post<AddAuthGroupUserResponse>(ENDPOINTS.addAuthGroupUser, request, { headers: this.authHeaders() });
  }

  getAuthGroupUser(userId: string): Observable<AuthGroupUserResponse> {
    return this.http.get<AuthGroupUserResponse>(ENDPOINTS.getAuthGroupUser(userId), { headers: this.authHeaders() });
  }

updateAuthPermissions(
  request: UpdateAuthPermissionRequest
): Observable<UpdateAuthPermissionResponse> {

  return this.http.post<UpdateAuthPermissionResponse>(
    ENDPOINTS.updateAuthPermissions,
    request,
    {
      headers: this.authHeaders()
    }
  );
}
 
changePassword(request: ChangePasswordRequest): Observable<any> {
    return this.http.post(
      this.changePasswordUrl,
      request,
      { headers: this.authHeaders() }
    );
  }
 
getAuthPermissionTypes(): Observable<string[]> {
  return this.http
    .get<AuthPermissionTypeResponse>(
      ENDPOINTS.getAuthPermissionTypes,
      { headers: this.authHeaders() }
    )
    .pipe(
      map(response => response.content ?? [])
    );
}

getAllPermissions(
  groupId?: string,
  userId?: string
): Observable<GetAllPermissionsResponse> {

  const params: string[] = [];

  if (groupId) {
    params.push(
      `groupId=${encodeURIComponent(groupId)}`
    );
  }

  if (userId) {
    params.push(
      `userId=${encodeURIComponent(userId)}`
    );
  }

  let url =
    ENDPOINTS.getAllPermissions;

  if (params.length > 0) {
    url += `?${params.join('&')}`;
  }

  return this.http.get<GetAllPermissionsResponse>(
    url,
    {
      headers: this.authHeaders()
    }
  );
}
addAuthGroup(
  request: AddAuthGroupRequest
): Observable<AddAuthGroupResponse> {

  return this.http.post<AddAuthGroupResponse>(
    ENDPOINTS.addAuthGroupUrl,
    request,
    {
      headers: this.authHeaders()
    }
  );
}
updateAuthGroup(
  request: UpdateAuthGroupRequest
): Observable<any> {

  return this.http.post(
    ENDPOINTS.updateAuthGroupUrl,
    request,
    {
      headers: this.authHeaders()
    }
  );
}

deleteAuthGroup(
  groupId: string
): Observable<any> {

  return this.http.delete(
    ENDPOINTS.deleteAuthGroupUrl,
    {
      params: {
        groupId
      },
      headers: this.authHeaders()
    }
  );
}

}
