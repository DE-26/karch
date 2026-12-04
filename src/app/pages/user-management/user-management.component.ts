import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { FormsModule, FormBuilder, FormGroup, Validators, ReactiveFormsModule,  AbstractControl, ValidationErrors } from '@angular/forms';
import { ChevronLeft, ChevronRight, LucideAngularModule, Pencil, Lock, Unlock, Eye, EyeOff, ArrowLeft, ChevronDown, Check, X ,Trash2,Info, SlidersHorizontal} from 'lucide-angular';
import { DocumentType } from '../../../service/CoreApiService/core-api-service';
import { DocumentService } from '../../../service/DocumentService/document-service';
import { UserService, UserListResult, UpdateUserRequest, UserListRequest, AuthGroup, AuthGroupUserResponse,GetAllPermissionsResponse ,UpdateAuthPermissionRequest, AddAuthGroupRequest,UpdateAuthGroupRequest} from '../../../service/UserService/user.service';
import { RecordRow } from '../records/records';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
type UserPopupTab = 'personal' | 'access' | 'advanced';
type GroupPopupTab = 'details' | 'advanced';
type ManagementView = 'users' | 'groups';

interface User {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  userId: string;
  password: string;
  groupIds: string[];
  userRole: string;
  status: string;
  roles: string[];
  mobile: string | null;
  twoFANotify: boolean | null;
  readAccess: string[];
  filingAccess: string[];
  addNoteAccess: string[];
  updateMetadataAccess: string[];
  startWorkflowAccess: string[];
}
interface GroupPermissionSummary {
  documentType: string;
  permissions: string[];
}
@Component({
  selector: 'app-user-management',
  standalone: true,
  imports: [FormsModule, CommonModule, ReactiveFormsModule, LucideAngularModule, TranslateModule],
  templateUrl: './user-management.component.html',
  styleUrl: './user-management.component.scss'
})
export class UserManagementComponent implements OnInit {
  private readonly STORAGE_KEY = 'app_users';
  private originalUserSnapshot: User | null = null;

  //records = signal<RecordRow[]>([]);
  totalRecords = signal(0);

  currentPage = signal(1);
  readonly pageSize = 10;
  updatePasswordToggle = false;

  groupCurrentPage = signal(1);
readonly groupPageSize = 10;
  filterFirstName = '';
  filterLastName = '';
  filterUserId = '';
  filterStatus = '';

  readonly statusOptions = [
    { value: '', label: 'USER_MANAGEMENT.STATUS.ALL' },
    { value: 'A', label: 'USER_MANAGEMENT.STATUS.ACTIVE' },
    { value: 'L', label: 'USER_MANAGEMENT.STATUS.LOCKED' }
  ];

  successMsg = signal('');

  isPopupOpen = false;
  editingUserId: string | null = null;
  userPendingDeletion: User | null = null;
  activeTab: UserPopupTab = 'personal';
managementView: ManagementView = 'users';

isGroupPopupOpen = false;
editingGroupId: string | null = null;
activeGroupTab: GroupPopupTab = 'details';
groupForm: FormGroup;

groupUsersModalOpen = false;
selectedGroupForUsers: AuthGroup | null = null;
groupUsers: User[] = [];
groupUsersLoading = false;
groupUsersError = '';

deleteGroupPopupOpen = false;
groupToDelete: AuthGroup | null = null;

onPasswordInput(): void {

  const password =
    this.userForm.controls['password']?.value ?? '';

  this.passwordStrengthChecks = {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password)
  };

  const passed =
    Object.values(this.passwordStrengthChecks)
      .filter(Boolean)
      .length;

  this.passwordStrength = passed;

  if (!password) {
    this.passwordStrengthLabel = '';
  } else if (passed <= 2) {
    this.passwordStrengthLabel = 'Weak';
  } else if (passed === 3 || passed === 4) {
    this.passwordStrengthLabel = 'Medium';
  } else {
    this.passwordStrengthLabel = 'Strong';
  }

  this.userForm.updateValueAndValidity();
}

onConfirmPasswordInput(): void {
  const confirmPasswordControl =
    this.userForm.controls['confirmPassword'];

  // Make sure the password match validator runs immediately
  this.userForm.updateValueAndValidity();

  // Mark the field as touched so the mismatch message
  // appears while the user is typing
  if (confirmPasswordControl.value) {
    confirmPasswordControl.markAsTouched();
  }
}
isPasswordMismatch(): boolean {

  const password =
    this.userForm.controls['password']?.value ?? '';

  const confirmPassword =
    this.userForm.controls['confirmPassword']?.value ?? '';

  return !!confirmPassword &&
         password !== confirmPassword;
}

isPasswordMatched(): boolean {

  const password =
    this.userForm.controls['password']?.value ?? '';

  const confirmPassword =
    this.userForm.controls['confirmPassword']?.value ?? '';

  return !!password &&
         !!confirmPassword &&
         password === confirmPassword;
}
hardcodedUser1: User = {
  id: 1,
  firstName: 'John',
  lastName: 'Smith',
  email: 'john.smith@example.com',
  userId: 'john.smith',
  password: '',
  groupIds: [],
  userRole: '',
  status: 'A',
  roles: [],
  mobile: null,
  twoFANotify: null,
  readAccess: [],
  filingAccess: [],
  addNoteAccess: [],
  updateMetadataAccess: [],
  startWorkflowAccess: []
};

hardcodedUser2: User = {
  id: 2,
  firstName: 'David',
  lastName: 'Perera',
  email: 'david.perera@example.com',
  userId: 'david.perera',
  password: '',
  groupIds: [],
  userRole: '',
  status: 'A',
  roles: [],
  mobile: null,
  twoFANotify: null,
  readAccess: [],
  filingAccess: [],
  addNoteAccess: [],
  updateMetadataAccess: [],
  startWorkflowAccess: []
};
groupUserSearchText = '';
  readonly accessFields = [
    { key: 'readAccess', label: 'USER_MANAGEMENT.ACCESS.READ' },
    { key: 'filingAccess', label: 'USER_MANAGEMENT.ACCESS.FILING' },
    { key: 'addNoteAccess', label: 'USER_MANAGEMENT.ACCESS.ADD_NOTE' },
    { key: 'updateMetadataAccess', label: 'USER_MANAGEMENT.ACCESS.UPDATE_METADATA' },
    { key: 'startWorkflowAccess', label: 'USER_MANAGEMENT.ACCESS.START_WORKFLOW' }
  ] as const;
  documentTypes: DocumentType[] = [];
  openAccessDropdown: string | null = null;
  accessSearchText: { [key: string]: string } = {
  readAccess: '',
  filingAccess: '',
  addNoteAccess: '',
  updateMetadataAccess: '',
  startWorkflowAccess: '',
};
  groupDropdownOpen = false;
  roleSearchText = '';
  roleDropdownOpen = false;
  userForm: FormGroup;
  users: User[] = [];
  filteredGroupUsers: User[] = [];
  allUsersForGroups: User[] = [];
  allUsersForGroupsLoaded = false;
  allUsersForGroupsLoading = false;
  selectedUserIds: string[] = [];
  errorMsg = '';
  groupErrorMsg = '';
  authGroups = signal<AuthGroup[]>([]);
  groupPermissionCache: {
  [groupId: string]: GroupPermissionSummary[];
} = {};
  showPassword = false;
  tooltipGroup: AuthGroup | null = null;

  tooltipPosition = {
    left: 0,
    top: 0
  };
  groupsTouched = false;
  readonly Pencil = Pencil;
  readonly SlidersHorizontal = SlidersHorizontal;

  // phone: the filter fields open as a bottom-sheet popup
  filtersOpen = false;
  readonly lock = Lock;
  readonly ChevronRight = ChevronRight;
  readonly ChevronLeft = ChevronLeft;
  readonly unlock = Unlock;
  readonly eye = Eye;
  readonly eyeOff = EyeOff;
  readonly ChevronDown = ChevronDown;
  readonly Check = Check;
  readonly Trash2 = Trash2;
  readonly Info = Info;

  readonly advancedTabDisabled = false;
  readonly ArrowLeft = ArrowLeft;
  readonly X = X;

  groupSearchText = '';
groupFilterText = '';
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  /** Shortcut for translate.instant — used for messages and labels built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  passwordValidationErrors: string[] = [];
  passwordStrength = 0;

  passwordStrengthLabel = '';
  showAllPasswordConditions = false;
  passwordStrengthChecks = {
    minLength: false,
    uppercase: false,
    lowercase: false,
    number: false,
    special: false
  };
permissionLoading = false;
dashboardSelected = false;

inheritedReadAccess: string[] = [];
inheritedFilingAccess: string[] = [];
inheritedAddNoteAccess: string[] = [];
inheritedUpdateMetadataAccess: string[] = [];
inheritedStartWorkflowAccess: string[] = [];
inheritedDashboardSelected = false;

groupPermissionLoading = false;
groupDashboardSelected = false;

hasSelectedGroups(): boolean {
  return (this.userForm.value.groupIds?.length ?? 0) > 0;
}

selectedGroupsList() {
  const selectedIds = this.userForm.value.groupIds ?? [];
  return this.authGroups().filter(g => selectedIds.includes(g.id));
}

  filteredAuthGroups() {
    const term = this.groupSearchText.trim().toLowerCase();
    if (!term) {
      return this.authGroups();
    }
    return this.authGroups().filter(g =>
      g.group_name.toLowerCase().includes(term)
    );
  }

filteredGroups(): AuthGroup[] {

  const groupTerm =
    this.groupFilterText.trim().toLowerCase();

  const userTerm =
    this.groupUserSearchText.trim().toLowerCase();

  return this.authGroups().filter(group => {

    const matchesGroup =
      !groupTerm ||
      group.group_name.toLowerCase().includes(groupTerm) ||
      group.id.toLowerCase().includes(groupTerm);

    const matchesUser =
      !userTerm ||
      this.getUsersForGroup(group.id).some(user => {

        const fullName =
          `${user.firstName} ${user.lastName}`
            .toLowerCase();

        return (
          fullName.includes(userTerm) ||
          user.firstName.toLowerCase().includes(userTerm) ||
          user.lastName.toLowerCase().includes(userTerm) ||
          user.userId.toLowerCase().includes(userTerm)
        );

      });

    return matchesGroup && matchesUser;

  });
}
togglePasswordConditions(event: Event): void {
  event.stopPropagation();

  this.showAllPasswordConditions =
    !this.showAllPasswordConditions;
}
get groupTotalPages(): number {
  return Math.ceil(
    this.filteredGroups().length / this.groupPageSize
  ) || 1;
}

pagedGroups(): AuthGroup[] {
  const groups = this.filteredGroups();

  const start =
    (this.groupCurrentPage() - 1) * this.groupPageSize;

  return groups.slice(
    start,
    start + this.groupPageSize
  );
}

prevGroupPage(): void {
  if (this.groupCurrentPage() > 1) {
    this.groupCurrentPage.update(page => page - 1);
  }
}

nextGroupPage(): void {
  if (this.groupCurrentPage() < this.groupTotalPages) {
    this.groupCurrentPage.update(page => page + 1);
  }
}

searchGroups(): void {
  this.groupCurrentPage.set(1);
}
clearGroupSearch(): void {

  this.groupFilterText = '';
  this.groupUserSearchText = '';

  this.groupCurrentPage.set(1);
}
  onGroupSearchInput(): void {
    this.groupDropdownOpen = true;
  }

  openGroupDropdown(): void {
    this.groupDropdownOpen = true;
  }

  onGroupFocusOut(): void {
    setTimeout(() => {
      this.groupDropdownOpen = false;
      this.groupsTouched = true;
      this.groupSearchText = '';
    }, 150);
  }

  toggleGroupDropdown(): void {
    this.groupDropdownOpen = !this.groupDropdownOpen;
    if (!this.groupDropdownOpen) {
      this.groupsTouched = true;
    }
  }



  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

toggleUpdatePassword(): void {

  this.updatePasswordToggle = !this.updatePasswordToggle;

  const passwordControl = this.userForm.controls['password'];
  const confirmPasswordControl = this.userForm.controls['confirmPassword'];

  if (this.updatePasswordToggle) {

    passwordControl.setValidators([
      Validators.required
    ]);

    confirmPasswordControl.setValidators([
      Validators.required
    ]);

  } else {

    passwordControl.clearValidators();
    confirmPasswordControl.clearValidators();

    passwordControl.setValue('');
    confirmPasswordControl.setValue('');

    passwordControl.setErrors(null);
    confirmPasswordControl.setErrors(null);
  }

  passwordControl.updateValueAndValidity();
  confirmPasswordControl.updateValueAndValidity();

  this.userForm.updateValueAndValidity();
}

   get totalPages(): number {
    return Math.ceil(this.totalRecords() / this.pageSize) || 1;
  }

  constructor(private fb: FormBuilder, private documentService: DocumentService, private userService: UserService) {
   this.userForm = this.fb.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    status: [''],
    email: ['', [Validators.required, Validators.email]],
    userId: ['', Validators.required],

    password: [''],
    confirmPassword: [''],

    groupIds: [[]],
    userRole: [''],
    readAccess: [[]],
    filingAccess: [[]],
    addNoteAccess: [[]],
    updateMetadataAccess: [[]],
    startWorkflowAccess: [[]],

  }, {
    validators: this.passwordMatchValidator.bind(this)
  });
    this.groupForm = this.fb.group({
      groupName: ['', Validators.required],
      description: [''],
      readAccess: [[]],
      filingAccess: [[]],
      addNoteAccess: [[]],
      updateMetadataAccess: [[]],
      startWorkflowAccess: [[]]
    });
  }

ngOnInit(): void {

  // Normal Users table - remains paginated
  this.loadUsers(1);

  // Separate complete user list for Groups
  this.loadAllUsersForGroups();

  this.documentService.loadDocumentTypes().subscribe({
    next: types => this.documentTypes = types ?? [],
    error: () => this.documentTypes = []
  });

  this.userService.getAuthGroups().subscribe({

    next: (groups) => {

      this.authGroups.set(groups);
      this.groupCurrentPage.set(1);

      // Load permissions for hover tooltips
      this.loadAllGroupPermissions();

    },

    error: (err) => {

      console.error(
        'Failed to reload groups',
        err
      );

    }

  });
}

  prevPage(): void {
    if (this.currentPage() > 1) this.loadUsers(this.currentPage() - 1);
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages) this.loadUsers(this.currentPage() + 1);
  }

  private searchActive = false;

 private loadUsers(page: number): void {
  this.currentPage.set(page);
  const start = (page - 1) * this.pageSize;

  const request: UserListRequest = this.searchActive
    ? {
        start,
        limit: this.pageSize,
        firstName: this.filterFirstName,
        lastName: this.filterLastName,
        userId: this.filterUserId,
        status: this.filterStatus
      }
    : { start, limit: this.pageSize };

  this.userService.getUsers(request).subscribe({
    next: (result: UserListResult) => {

      this.users = result.users.map(u => ({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        status: u.status,
        email: u.email,
        userId: u.userId,
        password: '',
        groupIds: [],
        userRole: '',
        roles: u.roles ?? [],
        mobile: u.mobile ?? null,
        twoFANotify: u.twoFANotify ?? null,
        readAccess: [],
        filingAccess: [],
        addNoteAccess: [],
        updateMetadataAccess: [],
        startWorkflowAccess: []
      }));

      this.totalRecords.set(result.totalRecords);

      this.loadUserGroups();
    },
    error: () => {
      this.errorMsg = this.t('USER_MANAGEMENT.ERRORS.LOAD_USERS');
      this.users = [];
      this.filteredGroupUsers = [];
      this.totalRecords.set(0);
    }
  });
}
private loadUserGroups(): void {
  if (!this.users.length) {
    this.filteredGroupUsers = [];
    return;
  }

  let completed = 0;

  this.users.forEach(user => {
    this.userService.getAuthGroupUser(user.userId).subscribe({
      next: (res: AuthGroupUserResponse) => {
        user.groupIds = (res?.content ?? []).map(group => group.group_id);

        completed++;

        if (completed === this.users.length) {
          this.filterUsersBySelectedGroups();
        }
      },
      error: () => {
        user.groupIds = [];

        completed++;

        if (completed === this.users.length) {
          this.filterUsersBySelectedGroups();
        }
      }
    });
  });
}

private filterUsersBySelectedGroups(): void {
  const selectedGroupIds =
    (this.userForm.controls['groupIds'].value ?? []) as string[];

  if (!selectedGroupIds.length) {
    this.filteredGroupUsers = [];
    return;
  }

  this.filteredGroupUsers = this.users.filter(user =>
    user.groupIds.some(groupId =>
      selectedGroupIds.includes(groupId)
    )
  );
}

private buildUserPermissionPayload(
  userId: string
): UpdateAuthPermissionRequest {

  const selectedReadAccess =
    (this.userForm.controls['readAccess'].value ?? []) as string[];

  const selectedFilingAccess =
    (this.userForm.controls['filingAccess'].value ?? []) as string[];

  const selectedAddNoteAccess =
    (this.userForm.controls['addNoteAccess'].value ?? []) as string[];

  const selectedStartWorkflowAccess =
    (this.userForm.controls['startWorkflowAccess'].value ?? []) as string[];
  
  const selectedUpdateMetadataAccess =
    (this.userForm.controls['updateMetadataAccess'].value ?? []) as string[];

  const permissions: {
    [permissionType: string]: string[];
  } = {

    CREATE_DOC: selectedFilingAccess.map(value =>
      this.getPermissionValue(value)
    ),

    READ_DOC: selectedReadAccess.map(value =>
      this.getPermissionValue(value)
    ),

    UPDATE_DOC_NOTE: selectedAddNoteAccess.map(value =>
      this.getPermissionValue(value)
    ),

    UPDATE_DOC_MD: selectedUpdateMetadataAccess.map(value =>
      this.getPermissionValue(value)
    ),

    START_WORKFLOW: selectedStartWorkflowAccess.map(value =>
      this.getPermissionValue(value)
    ),

    // API accepts only "true" or "false"
    DASHBOARD: [
      this.dashboardSelected ? 'true' : 'false'
    ]
  };

  return {
    userId: userId,
    groupId: '',
    permissions
  };
}

private saveUserPermissions(userId: string): void {
  const payload = this.buildUserPermissionPayload(userId);

  this.userService.updateAuthPermissions(payload).subscribe({
    next: () => {
      console.log('User permissions updated successfully');
    },
    error: (err) => {
      console.error('Failed to update user permissions:', err);
      this.errorMsg = this.t('USER_MANAGEMENT.ERRORS.USER_PERMISSIONS');
    }
  });
}

private loadUserPermissions(userId: string): void {

  this.permissionLoading = true;

  this.userService.getAuthGroupUser(userId).subscribe({

    next: (groupResponse: AuthGroupUserResponse) => {

      const groupIds = (groupResponse?.content ?? [])
        .map(group => group.group_id);

      const groupRequests = groupIds.map(groupId =>
        this.userService.getAllPermissions(groupId)
      );

      const userRequest =
        this.userService.getAllPermissions(undefined, userId);

      forkJoin([
        ...groupRequests,
        userRequest
      ]).subscribe({

        next: (responses: GetAllPermissionsResponse[]) => {

          this.permissionLoading = false;

          const userResponse =
            responses[responses.length - 1];

          const groupResponses =
            responses.slice(0, responses.length - 1);

          this.applyCombinedUserPermissions(
            groupResponses,
            userResponse
          );

        },

        error: (err) => {

          this.permissionLoading = false;

          console.error(
            'Failed to load user/group permissions:',
            err
          );

          this.clearPermissions();

        }

      });

    },

    error: (err) => {

      this.permissionLoading = false;

      console.error(
        'Failed to load user groups:',
        userId,
        err
      );

      // Still load direct user permissions
      this.userService
        .getAllPermissions(undefined, userId)
        .subscribe({

          next: (response: GetAllPermissionsResponse) => {
            this.applyUserPermissions(response);
          },

          error: () => {
            this.clearPermissions();
          }

        });

    }

  });
}

private loadGroupPermissions(groupId: string): void {

  this.groupPermissionLoading = true;

  this.userService.getAllPermissions(groupId).subscribe({

    next: (response: GetAllPermissionsResponse) => {

      this.groupPermissionLoading = false;

      this.applyGroupPermissions(response);

    },

    error: (err) => {

      this.groupPermissionLoading = false;

      console.error(
        'Failed to load group permissions:',
        groupId,
        err
      );

      this.clearGroupPermissions();

    }

  });
}

private applyGroupPermissions(
  response: GetAllPermissionsResponse
): void {

  const permissions = response?.permissions ?? {};

  const readAccess =
    Array.isArray(permissions['READ_DOC'])
      ? permissions['READ_DOC']
      : [];

  const filingAccess =
    Array.isArray(permissions['CREATE_DOC'])
      ? permissions['CREATE_DOC']
      : [];

  const addNoteAccess =
    Array.isArray(permissions['UPDATE_DOC_NOTE'])
      ? permissions['UPDATE_DOC_NOTE']
      : [];

  const updateMetadataAccess =
    Array.isArray(permissions['UPDATE_DOC_MD'])
      ? permissions['UPDATE_DOC_MD']
      : [];

  const startWorkflowAccess =
    Array.isArray(permissions['START_WORKFLOW'])
      ? permissions['START_WORKFLOW']
      : [];    

  this.groupForm.controls['readAccess']
    .setValue(readAccess);

  this.groupForm.controls['filingAccess']
    .setValue(filingAccess);

  this.groupForm.controls['addNoteAccess']
    .setValue(addNoteAccess);

  this.groupForm.controls['updateMetadataAccess']
    .setValue(updateMetadataAccess);

  this.groupForm.controls['startWorkflowAccess']
    .setValue(startWorkflowAccess);  

  this.groupDashboardSelected =
    this.getDashboardPermission(response);
}

private clearGroupPermissions(): void {

  this.groupForm.controls['readAccess']
    .setValue([]);

  this.groupForm.controls['filingAccess']
    .setValue([]);

  this.groupForm.controls['addNoteAccess']
    .setValue([]);

  this.groupForm.controls['updateMetadataAccess']
    .setValue([]);

  this.groupForm.controls['startWorkflowAccess']
    .setValue([]);  

  this.groupDashboardSelected = false;
}
private applyCombinedUserPermissions(
  groupResponses: GetAllPermissionsResponse[],
  userResponse: GetAllPermissionsResponse
): void {

  const inheritedReadAccess = new Set<string>();
  const inheritedFilingAccess = new Set<string>();
  const inheritedAddNoteAccess = new Set<string>();
  const inheritedUpdateMetadataAccess = new Set<string>();
  const inheritedStartWorkflowAccess = new Set<string>();

  this.inheritedDashboardSelected = false;

  groupResponses.forEach(response => {

    const permissions = response?.permissions ?? {};

    const readAccess =
      Array.isArray(permissions['READ_DOC'])
        ? permissions['READ_DOC']
        : [];

    const filingAccess =
      Array.isArray(permissions['CREATE_DOC'])
        ? permissions['CREATE_DOC']
        : [];

    const addNoteAccess =
      Array.isArray(permissions['UPDATE_DOC_NOTE'])
        ? permissions['UPDATE_DOC_NOTE']
        : [];

    const updateMetadataAccess =
      Array.isArray(permissions['UPDATE_DOC_MD'])
        ? permissions['UPDATE_DOC_MD']
        : [];

    const startWorkflowAccess =
      Array.isArray(permissions['START_WORKFLOW'])
        ? permissions['START_WORKFLOW']
        : [];
    
    readAccess.forEach(value =>
      inheritedReadAccess.add(value)
    );

    filingAccess.forEach(value =>
      inheritedFilingAccess.add(value)
    );

    addNoteAccess.forEach(value =>
      inheritedAddNoteAccess.add(value)
    );

    updateMetadataAccess.forEach(value =>
      inheritedUpdateMetadataAccess.add(value)
    );

    startWorkflowAccess.forEach(value =>
      inheritedStartWorkflowAccess.add(value)
    );

    if (this.getDashboardPermission(response)) {
      this.inheritedDashboardSelected = true;
    }

  });

  this.inheritedReadAccess =
    [...inheritedReadAccess];

  this.inheritedFilingAccess =
    [...inheritedFilingAccess];

  this.inheritedAddNoteAccess =
    [...inheritedAddNoteAccess];

  this.inheritedUpdateMetadataAccess =
    [...inheritedUpdateMetadataAccess];

  this.inheritedStartWorkflowAccess =
    [...inheritedStartWorkflowAccess];  

  // Direct user permissions only
  this.applyUserPermissions(userResponse);

  // Direct dashboard permission
  this.dashboardSelected =
    this.getDashboardPermission(userResponse);
}

private getDashboardPermission(
  response: GetAllPermissionsResponse
): boolean {

  const permissions = response?.permissions ?? {};

  const dashboardValue =
    permissions['DASHBOARD'];

  if (Array.isArray(dashboardValue)) {
    return dashboardValue[0] === 'true';
  }

  return false;
}

private clearPermissions(): void {

  this.userForm.controls['readAccess']
    .setValue([]);

  this.userForm.controls['filingAccess']
    .setValue([]);

  this.userForm.controls['addNoteAccess']
    .setValue([]);

  this.userForm.controls['updateMetadataAccess']
    .setValue([]);

  this.userForm.controls['startWorkflowAccess']
    .setValue([]);  

  this.dashboardSelected = false;

  this.inheritedReadAccess = [];
  this.inheritedFilingAccess = [];
  this.inheritedAddNoteAccess = [];
  this.inheritedUpdateMetadataAccess = [];
  this.inheritedStartWorkflowAccess = [];

  this.inheritedDashboardSelected = false;
}

toggleDashboardPermission(): void {
  this.dashboardSelected = !this.dashboardSelected;
}

private applyUserPermissions(
  response: GetAllPermissionsResponse
): void {

  const permissions = response?.permissions ?? {};

  const readAccess =
    Array.isArray(permissions['READ_DOC'])
      ? permissions['READ_DOC']
      : [];

  const filingAccess =
    Array.isArray(permissions['CREATE_DOC'])
      ? permissions['CREATE_DOC']
      : [];

  const addNoteAccess =
    Array.isArray(permissions['UPDATE_DOC_NOTE'])
      ? permissions['UPDATE_DOC_NOTE']
      : [];

  const updateMetadataAccess =
    Array.isArray(permissions['UPDATE_DOC_MD'])
      ? permissions['UPDATE_DOC_MD']
      : [];

  const startWorkflowAccess =
    Array.isArray(permissions['START_WORKFLOW'])
      ? permissions['START_WORKFLOW']
      : [];    

  this.userForm.controls['readAccess']
    .setValue(readAccess);

  this.userForm.controls['filingAccess']
    .setValue(filingAccess);

  this.userForm.controls['addNoteAccess']
    .setValue(addNoteAccess);

  this.userForm.controls['updateMetadataAccess']
    .setValue(updateMetadataAccess);

  this.userForm.controls['startWorkflowAccess']
    .setValue(startWorkflowAccess);

  this.dashboardSelected =
    this.getDashboardPermission(response);
}
  private saveUsers(): void {
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.users));
  }

  // ---- popup controls ----
  openPopup(): void {
    this.errorMsg = '';
    this.activeTab = 'personal';
    this.editingUserId = null;
    this.originalUserSnapshot = null;
    this.updatePasswordToggle = false;
    this.userForm.reset({ groupIds: [], readAccess: [], filingAccess: [], addNoteAccess: [], updateMetadataAccess: [], startWorkflowAccess: [] });
    this.accessSearchText = {
      readAccess: '',
      filingAccess: '',
      addNoteAccess: '',
      updateMetadataAccess: '',
      startWorkflowAccess: '',
    };

    this.openAccessDropdown = null;
    this.isPopupOpen = true;

    this.userForm.controls['password'].setValidators([
      Validators.required
    ]);

    this.userForm.controls['confirmPassword'].setValidators([
      Validators.required
    ]);

    this.userForm.controls['password'].updateValueAndValidity();
    this.userForm.controls['confirmPassword'].updateValueAndValidity();

    this.userForm.updateValueAndValidity();
  }

  closePopup(): void {
    this.isPopupOpen = false;
    this.userForm.reset({ groupIds: [], readAccess: [], filingAccess: [], addNoteAccess: [], updateMetadataAccess: [], startWorkflowAccess: [] });    this.errorMsg = '';
    this.groupDropdownOpen = false;
    this.openAccessDropdown = null;
    this.accessSearchText = {
      readAccess: '',
      filingAccess: '',
      addNoteAccess: '',
      updateMetadataAccess: '',
      startWorkflowAccess: ''
    };
    this.originalUserSnapshot = null;
    this.editingUserId = null;
    this.updatePasswordToggle = false;
  }

openGroupPopup(): void {

  this.errorMsg = '';
  this.groupErrorMsg = '';

  this.editingGroupId = null;
  this.activeGroupTab = 'details';
  this.groupDashboardSelected = false;

  this.groupForm.reset({
    groupName: '',
    description: '',

    readAccess: [],
    filingAccess: [],
    addNoteAccess: [],
    updateMetadataAccess: [],
    startWorkflowAccess: []
  });

  this.openAccessDropdown = null;

  this.accessSearchText = {
    readAccess: '',
    filingAccess: '',
    addNoteAccess: '',
    updateMetadataAccess: '',
    startWorkflowAccess: ''
  };

  this.isGroupPopupOpen = true;
}

closeGroupPopup(): void {
  this.isGroupPopupOpen = false;
  this.editingGroupId = null;
  this.activeGroupTab = 'details';
  this.groupDashboardSelected = false;

  this.groupForm.reset({
    groupName: '',
    description: '',
    readAccess: [],
    filingAccess: [],
    addNoteAccess: [],
    updateMetadataAccess: [],
    startWorkflowAccess: []
  });

  this.openAccessDropdown = null;

  this.accessSearchText = {
    readAccess: '',
    filingAccess: '',
    addNoteAccess: '',
    updateMetadataAccess: '',
    startWorkflowAccess: ''
  };
}

setActiveGroupTab(tab: GroupPopupTab): void {
  this.activeGroupTab = tab;
}

toggleGroupDashboardPermission(): void {
  this.groupDashboardSelected =
    !this.groupDashboardSelected;
}
  setActiveTab(tab: UserPopupTab): void {
    this.activeTab = tab;
  }

  onRoleInput(event: Event): void {
    this.roleSearchText = (event.target as HTMLInputElement).value;
    this.userForm.controls['userRole'].setValue('');
    this.roleDropdownOpen = true;
  }

  openRoleDropdown(): void {
    this.roleDropdownOpen = true;
  }

  closeRoleDropdown(): void {
    setTimeout(() => this.roleDropdownOpen = false, 150);
  }

  selectUserRole(role: string): void {
    this.roleSearchText = role;
    this.userForm.controls['userRole'].setValue(role);
    this.userForm.controls['userRole'].markAsTouched();
    this.roleDropdownOpen = false;
  }

  openAccessFieldDropdown(fieldName: string): void {
  this.openAccessDropdown = fieldName;
}

toggleAccessDropdown(fieldName: string): void {
  this.openAccessDropdown =
    this.openAccessDropdown === fieldName
      ? null
      : fieldName;

  if (this.openAccessDropdown === null) {
    this.accessSearchText[fieldName] = '';
  }
}


hasSelectedAccess(fieldName: string): boolean {
  const selected =
    (this.userForm.controls[fieldName].value ?? []) as string[];

  return selected.length > 0;
}

selectedAccessList(fieldName: string): string[] {
  return (
    (this.userForm.controls[fieldName].value ?? []) as string[]
  );
}
onAccessSearchInput(fieldName: string, event: Event): void {
  this.accessSearchText[fieldName] =
    (event.target as HTMLInputElement).value;

  this.openAccessDropdown = fieldName;
}

filteredDocumentTypes(fieldName: string): DocumentType[] {
  const search =
    (this.accessSearchText[fieldName] ?? '')
      .trim()
      .toLowerCase();

  if (!search) {
    return this.documentTypes;
  }

  return this.documentTypes.filter(documentType =>
    documentType.name.toLowerCase().includes(search)
  );
}
isGroupSelected(groupId: string): boolean {
  return ((this.userForm.controls['groupIds'].value ?? []) as string[]).includes(groupId);
}

/* =========================================================
   GROUP PERMISSION TOOLTIP
   ========================================================= */

showGroupTooltip(group: AuthGroup, event: MouseEvent): void {
  const target = event.currentTarget as HTMLElement;

  if (!target) {
    return;
  }

  if (this.tooltipHideTimeout) {
    clearTimeout(this.tooltipHideTimeout);
    this.tooltipHideTimeout = null;
  }

  const rect = target.getBoundingClientRect();

  const tooltipWidth = 320;
  const gap = 8;

  let left = rect.right + gap;

  // If there isn't enough space on the right,
  // show the tooltip on the left instead.
  if (left + tooltipWidth > window.innerWidth - 10) {
    left = rect.left - tooltipWidth - gap;
  }

  this.tooltipGroup = group;

  this.tooltipPosition = {
    left: left,
    top: rect.top
  };
}

private tooltipHideTimeout: ReturnType<typeof setTimeout> | null = null;

hideGroupTooltip(): void {
  if (this.tooltipHideTimeout) {
    clearTimeout(this.tooltipHideTimeout);
  }

  this.tooltipHideTimeout = setTimeout(() => {
    this.tooltipGroup = null;
    this.tooltipHideTimeout = null;
  }, 300);
}

keepGroupTooltipOpen(): void {
  if (this.tooltipHideTimeout) {
    clearTimeout(this.tooltipHideTimeout);
    this.tooltipHideTimeout = null;
  }
}


toggleGroup(groupId: string): void {
  const selected =
    (this.userForm.controls['groupIds'].value ?? []) as string[];

  const groupIds = selected.includes(groupId)
    ? selected.filter(id => id !== groupId)
    : [...selected, groupId];

  this.userForm.controls['groupIds'].setValue(groupIds);
  this.userForm.controls['groupIds'].markAsTouched();

  this.filterUsersBySelectedGroups();
}

  groupSummary(): string {
    const selected = (this.userForm.controls['groupIds'].value ?? []) as string[];
    if (!selected.length) return this.t('USER_MANAGEMENT.PLACEHOLDERS.SELECT_GROUPS');

    const selectedNames = this.authGroups()
      .filter(group => selected.includes(group.id))
      .map(group => group.group_name);

    return selectedNames.join(', ') || this.t('USER_MANAGEMENT.PLACEHOLDERS.SELECT_GROUPS');
  }

isDocumentTypeSelected(
  fieldName: string,
  documentTypeName: string
): boolean {

  const permissionValue =
    this.getPermissionValue(documentTypeName);

  const normalizedPermission =
    this.normalizePermissionName(permissionValue);

  const directSelected =
    (this.userForm.controls[fieldName].value ?? []) as string[];

  let inheritedSelected: string[] = [];

  switch (fieldName) {

    case 'readAccess':
      inheritedSelected = this.inheritedReadAccess;
      break;

    case 'filingAccess':
      inheritedSelected = this.inheritedFilingAccess;
      break;

    case 'addNoteAccess':
      inheritedSelected = this.inheritedAddNoteAccess;
      break;

    case 'updateMetadataAccess':
      inheritedSelected =
        this.inheritedUpdateMetadataAccess;
      break;

    case 'startWorkflowAccess':
      inheritedSelected =
        this.inheritedStartWorkflowAccess;
      break;  
  }

  const hasDirectPermission =
    directSelected.some(value =>
      this.normalizePermissionName(value) ===
      normalizedPermission
    );

  const hasInheritedPermission =
    inheritedSelected.some(value =>
      this.normalizePermissionName(value) ===
      normalizedPermission
    );

  return hasDirectPermission || hasInheritedPermission;
}

toggleDocumentTypeAccess(
  fieldName: string,
  documentTypeName: string
): void {

  const selected =
    (this.userForm.controls[fieldName].value ?? []) as string[];

  // Convert UI name to backend permission value
  // "Default Form" -> "Default"
  // "Exam Results" -> "Exam_Results"
  const permissionValue =
    this.getPermissionValue(documentTypeName);

  const normalizedPermissionValue =
    this.normalizePermissionName(permissionValue);

  const existingIndex = selected.findIndex(value =>
    this.normalizePermissionName(value) ===
    normalizedPermissionValue
  );

  let updated: string[];

  if (existingIndex >= 0) {

    // Already selected -> REMOVE it
    updated = selected.filter(
      (_, index) => index !== existingIndex
    );

  } else {

    // Not selected -> ADD it
    updated = [
      ...selected,
      permissionValue
    ];

  }

  this.userForm.controls[fieldName].setValue(updated);
  this.userForm.controls[fieldName].markAsTouched();
}

  accessSummary(fieldName: string): string {
    const selected = (this.userForm.controls[fieldName].value ?? []) as string[];
    return selected.length ? selected.join(', ') : this.t('USER_MANAGEMENT.PLACEHOLDERS.SELECT_DOCUMENT_TYPES');
  }

  searchUsers(): void {
    this.searchActive = true;
    this.loadUsers(1);
  }

  clearSearch(): void {
    this.searchActive = false;
    this.filterFirstName = '';
    this.filterLastName = '';
    this.filterUserId = '';
    this.filterStatus = '';
    this.loadUsers(1);
  }

  
  // ---- form submit ----
onSubmit(): void {
  if (this.userForm.invalid) {
    this.userForm.markAllAsTouched();

    const personalInvalid = this.f['firstName'].invalid || this.f['lastName'].invalid
      || this.f['email'].invalid || this.f['userId'].invalid || this.f['password'].invalid;

    if (personalInvalid) {
      this.activeTab = 'personal';
    }
    return;
  }

  this.passwordValidationErrors = [];

  const userId = this.userForm.value.userId;
  const password = (this.userForm.value.password ?? '').trim();

  if (this.editingUserId && !password) {
    this.saveUser();
    return;
  }

  this.userService.validatePassword(userId, password).subscribe({
    next: (errors: string[]) => {
      if (errors && errors.length > 0) {
        this.passwordValidationErrors = errors;
        this.activeTab = 'personal'; // jump back so user actually sees it
        return;
      }
      this.saveUser();
    },
    error: () => {
      this.errorMsg = this.t('USER_MANAGEMENT.ERRORS.VALIDATE_PASSWORD');
      this.activeTab = 'personal';
    }
  });
}

saveUser(): void {
  const selectedGroupIds = (this.userForm.value.groupIds ?? []) as string[];
  const previousGroupIds = this.originalUserSnapshot?.groupIds ?? [];
  const enteredPassword = (this.userForm.value.password ?? '').trim();

  if (this.editingUserId && this.originalUserSnapshot) {
    const payload: UpdateUserRequest = {
      id: this.originalUserSnapshot.id,
      userId: this.userForm.value.userId,
      firstName: this.userForm.value.firstName,
      lastName: this.userForm.value.lastName,
      password: enteredPassword ? enteredPassword : null,
      mobile: this.originalUserSnapshot.mobile,
      twoFANotify: this.originalUserSnapshot.twoFANotify,
      email: this.userForm.value.email,
      status: this.originalUserSnapshot.status,
      isExternalUser: false,
      bpShowTrans: false,
      roles: this.originalUserSnapshot.roles
    };
    const editedUserId = payload.userId;

    this.userService.updateUser(payload).subscribe({
      next: () => {
        this.saveUserPermissions(editedUserId);
        this.loadUsers(this.currentPage());
        this.closePopup();
        this.showSuccess(this.t('USER_MANAGEMENT.MESSAGES.USER_UPDATED'));
        if (selectedGroupIds.length > 0 || previousGroupIds.length > 0) {
          this.assignGroups(editedUserId, selectedGroupIds, previousGroupIds);
        }
      },
      error: (err) => {
        this.errorMsg = err?.error?.errorMessage || this.t('USER_MANAGEMENT.ERRORS.UPDATE_USER');
      }
    });
    return;
  }

  if (!enteredPassword) {
    this.errorMsg = this.t('USER_MANAGEMENT.ERRORS.PASSWORD_REQUIRED');
    return;
  }

  const createPayload: UpdateUserRequest = {
  id: null,
  userId: this.userForm.value.userId,
  firstName: this.userForm.value.firstName,
  lastName: this.userForm.value.lastName,
  password: enteredPassword,
  mobile: null,
  twoFANotify: null,
  email: this.userForm.value.email,
  status: 'A',
  isExternalUser: false,
  bpShowTrans: false,
  roles: ['im-user']
};

this.userService.updateUser(createPayload).subscribe({
  next: () => {
    this.saveUserPermissions(createPayload.userId);

    if (selectedGroupIds.length > 0) {
      this.assignGroups(createPayload.userId, selectedGroupIds);
    }

    this.loadUsers(this.currentPage());
    this.closePopup();
    this.showSuccess(this.t('USER_MANAGEMENT.MESSAGES.USER_CREATED'));
  },

  error: (err) => {

    console.error(
      'FAILED TO CREATE USER:',
      err
    );

    this.errorMsg =
      err?.error?.errorMessage ||
      err?.error?.message ||
      this.t('USER_MANAGEMENT.ERRORS.CREATE_USER');
  }
});
}
closeErrorPopup(): void {
  this.errorMsg = '';
  this.passwordValidationErrors = [];
}

editUser(user: User): void {
  this.editingUserId = user.userId;
  this.activeTab = 'personal';
  this.updatePasswordToggle = false;
  const normalizedUser: User = {
    ...user,
    groupIds: [],
    readAccess: [...(user.readAccess ?? [])],
    filingAccess: [...(user.filingAccess ?? [])],
    addNoteAccess: [...(user.addNoteAccess ?? [])],
    updateMetadataAccess: [...(user.updateMetadataAccess ?? [])],
    startWorkflowAccess: [...(user.startWorkflowAccess ?? [])],

  };

  this.userForm.reset(normalizedUser);
  this.originalUserSnapshot = { ...normalizedUser };
  this.isPopupOpen = true;

  this.userForm.controls['password'].clearValidators();
  this.userForm.controls['confirmPassword'].clearValidators();

  this.userForm.controls['password'].setValue('');
  this.userForm.controls['confirmPassword'].setValue('');

  this.userForm.controls['password'].updateValueAndValidity();
  this.userForm.controls['confirmPassword'].updateValueAndValidity();

  this.userForm.updateValueAndValidity();

  this.userService.getAuthGroupUser(user.userId).subscribe({
    next: (res: AuthGroupUserResponse) => {
      const groupIds = (res?.content ?? []).map(g => g.group_id);
      this.userForm.controls['groupIds'].setValue(groupIds);
      if (this.originalUserSnapshot) {
        this.originalUserSnapshot.groupIds = groupIds;
      }
    },
    error: (err) => {
      console.warn('Failed to fetch auth groups for user:', user.userId, err);
    }
  });
  this.loadUserPermissions(user.userId);
}

  deleteUser(userId: string): void {
    this.users = this.users.filter(u => u.userId !== userId);
    this.saveUsers();
  }

  requestDeleteUser(user: User): void {
    this.userPendingDeletion = user;
  }

  cancelDeleteUser(): void {
    this.userPendingDeletion = null;
  }

  get pendingStatusAction(): 'lock' | 'unlock' | null {
    if (!this.userPendingDeletion) return null;
    return this.userPendingDeletion.status === 'A' ? 'lock' : 'unlock';
  }

  confirmDeleteUser(): void {
    console.log('confirmDeleteUser called', this.userPendingDeletion);
    if (!this.userPendingDeletion) {
      console.log('bailing — userPendingDeletion is null');
      return;
    }

    const user = this.userPendingDeletion;
    const newStatus = user.status === 'A' ? 'L' : 'A';
    console.log('sending update', { id: user.id, newStatus });

    const payload: UpdateUserRequest = {
      id: user.id,
      userId: user.userId,
      firstName: user.firstName,
      lastName: user.lastName,
      password: user.password,
      mobile: user.mobile,
      twoFANotify: user.twoFANotify,
      email: user.email,
      status: newStatus,
      isExternalUser: false,
      bpShowTrans: false,
      roles: user.roles
    };

    this.userService.updateUser(payload).subscribe({
      next: (res) => {
        console.log('update success', res);
        this.loadUsers(this.currentPage());
        this.showSuccess(this.t(this.pendingStatusAction === 'lock' ? 'USER_MANAGEMENT.MESSAGES.USER_LOCKED' : 'USER_MANAGEMENT.MESSAGES.USER_UNLOCKED'));
        this.userPendingDeletion = null;
      },
      error: (err) => {
        console.log('update failed', err);
        this.errorMsg = this.t(this.pendingStatusAction === 'lock' ? 'USER_MANAGEMENT.ERRORS.LOCK_USER' : 'USER_MANAGEMENT.ERRORS.UNLOCK_USER');
      }
    });
  }

  get f() {
    return this.userForm.controls;
  }

  get gf() {
  return this.groupForm.controls;
}
    private valuesEqual(a: unknown, b: unknown): boolean {
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      const sortedA = [...a].sort();
      const sortedB = [...b].sort();
      return sortedA.every((val, i) => val === sortedB[i]);
    }
    return a === b;
  }

  get hasUnsavedChanges(): boolean {
    if (!this.originalUserSnapshot) return true;
    const current = this.userForm.value;
    return Object.keys(current).some(
      key => !this.valuesEqual(current[key], (this.originalUserSnapshot as any)[key])
    );
  }

  get isSaveDisabled(): boolean {
    if (this.userForm.invalid) return true;
    return !!this.editingUserId && !this.hasUnsavedChanges;
  }

  getStatusLabel(status: string): string {
    if (status === 'A') return 'USER_MANAGEMENT.STATUS.ACTIVE';
    if (status === 'L') return 'USER_MANAGEMENT.STATUS.LOCKED';
    return status;
  }

  getStatusColor(status: string): string {
    if (status === 'A') return '#16a34a'; // green
    if (status === 'L') return '#dc2626'; // red
    return '#9ca3af'; // fallback grey for unknown statuses
  }

 getStatusBgColor(status: string): string {
    return status === 'A' ? '#fee2e2' : '#dcfce7'; // lock bg=light red, unlock bg=light green
  }

  getStatusIcon(status: string) {
    return status === 'A' ? this.lock : this.unlock;
  }
  getIconColor(status: string): string {
    return status === 'A' ? '#dc2626' : '#16a34a'; // lock=red, unlock=green
  }

  private showSuccess(message: string): void {
    this.successMsg.set(message);
    setTimeout(() => this.successMsg.set(''), 3000);
  }
isUserSelected(userId: string): boolean {
  return this.selectedUserIds.includes(userId);
}

toggleUser(userId: string): void {
  this.selectedUserIds = this.selectedUserIds.includes(userId)
    ? this.selectedUserIds.filter(id => id !== userId)
    : [...this.selectedUserIds, userId];
}
private assignGroups(
  userId: string,
  groupIds: string[],
  previousGroupIds: string[] = []
): void {

  console.log('Previous groups:', previousGroupIds);
  console.log('Selected groups:', groupIds);

  // Send the COMPLETE current selection.
  // The backend will synchronize the user's group memberships.
  this.userService
    .addAuthGroupUser({
      userId,
      groupIds
    })
    .subscribe({

      next: (res) => {

        console.log(
          'User groups updated successfully:',
          res
        );

        // Refresh group membership cache
        this.loadAllUsersForGroups();

      },

      error: (err) => {

        console.error(
          'Failed to update user groups:',
          err
        );

        this.errorMsg =
          this.t('USER_MANAGEMENT.ERRORS.USER_GROUPS');

      }

    });
}

  goBack(): void {
    this.router.navigate(['/settings']);
  }

  private overlayMouseDownTarget: EventTarget | null = null;

onOverlayMouseDown(event: MouseEvent): void {
  this.overlayMouseDownTarget = event.target;
}

onOverlayMouseUp(event: MouseEvent, closeFn: () => void): void {
  if (event.target === this.overlayMouseDownTarget && event.target === event.currentTarget) {
    closeFn();
  }
  this.overlayMouseDownTarget = null;
}

setManagementView(view: ManagementView): void {
  this.managementView = view;
  this.filtersOpen = false;
}

activeFilterCount(): number {
  const values = this.managementView === 'users'
    ? [this.filterFirstName, this.filterLastName, this.filterUserId, this.filterStatus]
    : [this.groupFilterText, this.groupUserSearchText];
  return values.filter(v => !!(v ?? '').toString().trim()).length;
}

isGroupDocumentTypeSelected(
  fieldName: string,
  documentTypeName: string
): boolean {

  const selected =
    (this.groupForm.controls[fieldName].value ?? []) as string[];

  const permissionValue =
    this.getPermissionValue(documentTypeName);

  return selected.some(value =>
    this.normalizePermissionName(value) ===
    this.normalizePermissionName(permissionValue)
  );
}

toggleGroupDocumentTypeAccess(
  fieldName: string,
  documentTypeName: string
): void {

  const selected =
    (this.groupForm.controls[fieldName].value ?? []) as string[];

const permissionValue =
  this.getPermissionValue(documentTypeName);

const normalizedDocumentType =
  this.normalizePermissionName(permissionValue);

  const existingIndex = selected.findIndex(value =>
    this.normalizePermissionName(value) === normalizedDocumentType
  );

  let updated: string[];

if (existingIndex >= 0) {

  updated = selected.filter(
    (_, index) => index !== existingIndex
  );

} else {

  updated = [
    ...selected,
    permissionValue
  ];
}

  this.groupForm.controls[fieldName].setValue(updated);
  this.groupForm.controls[fieldName].markAsTouched();
}

groupAccessSummary(fieldName: string): string {
  const selected =
    (this.groupForm.controls[fieldName].value ?? []) as string[];

  return selected.length
    ? selected.join(', ')
    : this.t('USER_MANAGEMENT.PLACEHOLDERS.SELECT_DOCUMENT_TYPES');
}

editGroup(group: AuthGroup): void {

  this.editingGroupId = group.id;
  this.activeGroupTab = 'details';

  this.groupForm.reset({
    groupName: group.group_name ?? '',
    description: group.description ?? '',

    readAccess: [],
    filingAccess: [],
    addNoteAccess: [],
    updateMetadataAccess: [],
    startWorkflowAccess: []
  });

  this.groupDashboardSelected = false;

  this.openAccessDropdown = null;

  this.accessSearchText = {
    readAccess: '',
    filingAccess: '',
    addNoteAccess: '',
    updateMetadataAccess: '',
    startWorkflowAccess: ''
  };

  this.groupErrorMsg = '';

  this.isGroupPopupOpen = true;

  // Load permissions for this group
  this.loadGroupPermissions(group.id);
}

onGroupSubmit(): void {

  if (this.groupForm.invalid) {
    this.groupForm.markAllAsTouched();
    this.activeGroupTab = 'details';
    return;
  }

  this.groupErrorMsg = '';

  const groupName =
    (this.groupForm.value.groupName ?? '').trim();

  const description =
    (this.groupForm.value.description ?? '').trim();

  /*
   * ==========================================
   * UPDATE EXISTING GROUP
   * ==========================================
   */
  if (this.editingGroupId) {

    const payload: UpdateAuthGroupRequest = {
      id: Number(this.editingGroupId),
      groupName,
      description
    };

    console.log(
      'Update Authentication Group Payload:',
      payload
    );

    this.userService
      .updateAuthGroup(payload)
      .subscribe({

        next: (response) => {

          console.log(
            'Authentication group updated successfully:',
            response
          );

          // Update local table immediately
          const updatedGroups =
            this.authGroups().map(group => {

              if (group.id === this.editingGroupId) {

                return {
                  ...group,
                  group_name: groupName,
                  description: description
                };

              }

              return group;

            });

          this.authGroups.set(updatedGroups);

          /*
           * Save Advanced permissions AFTER
           * the group update succeeds.
           */
          this.saveGroupPermissions(
            this.editingGroupId!
          );

          this.closeGroupPopup();

          this.showSuccess(
            this.t('USER_MANAGEMENT.MESSAGES.GROUP_UPDATED')
          );
        },

        error: (err) => {

          console.error(
            'Update group failed:',
            err
          );

          this.groupErrorMsg =
            err?.error?.errorMessage ||
            err?.error?.message ||
            this.t('USER_MANAGEMENT.ERRORS.UPDATE_GROUP');
        }

      });

    return;
  }

  /*
   * ==========================================
   * CREATE NEW GROUP
   * ==========================================
   */

  const payload: AddAuthGroupRequest = {
    groupName,
    description
  };

  this.userService
    .addAuthGroup(payload)
    .subscribe({

      next: (response) => {

        console.log(
          'Group created:',
          response
        );

        /*
         * Save permissions for newly created group
         */
        this.saveGroupPermissions(
          String(response.id)
        );

        this.closeGroupPopup();

        this.showSuccess(
          this.t('USER_MANAGEMENT.MESSAGES.GROUP_CREATED')
        );

        // Reload groups
        this.userService
          .getAuthGroups()
          .subscribe({

            next: (groups) => {
              this.authGroups.set(groups ?? []);
              this.groupCurrentPage.set(1);
            },

            error: (err) => {
              console.error(
                'Failed to reload groups',
                err
              );
            }

          });

      },

      error: (err) => {

        console.error(
          'Add group failed:',
          err
        );

        this.groupErrorMsg =
          err?.error?.errorMessage ||
          err?.error?.message ||
          this.t('USER_MANAGEMENT.ERRORS.CREATE_GROUP');

      }

    });
}

private saveGroupPermissions(groupId: string): void {

  const selectedReadAccess =
    (this.groupForm.controls['readAccess'].value ?? []) as string[];

  const selectedFilingAccess =
    (this.groupForm.controls['filingAccess'].value ?? []) as string[];

  const selectedAddNoteAccess =
    (this.groupForm.controls['addNoteAccess'].value ?? []) as string[];

  const selectedUpdateMetadataAccess =
    (this.groupForm.controls['updateMetadataAccess'].value ?? []) as string[];

  const selectedStartWorkflowAccess =
    (this.groupForm.controls['startWorkflowAccess'].value ?? []) as string[];
  
  const permissions: {
    [permissionType: string]: string[];
  } = {

    CREATE_DOC: selectedFilingAccess.map(value =>
      this.getPermissionValue(value)
    ),

    READ_DOC: selectedReadAccess.map(value =>
      this.getPermissionValue(value)
    ),

    UPDATE_DOC_NOTE: selectedAddNoteAccess.map(value =>
      this.getPermissionValue(value)
    ),

    UPDATE_DOC_MD: selectedUpdateMetadataAccess.map(value =>
      this.getPermissionValue(value)
    ),

    START_WORKFLOW: selectedStartWorkflowAccess.map(value =>
      this.getPermissionValue(value)
    ),

    // API accepts only "true" or "false"
    DASHBOARD: [
      this.groupDashboardSelected ? 'true' : 'false'
    ]
  };

  const payload: UpdateAuthPermissionRequest = {

    // Group permission -> userId must be empty
    userId: [],

    // Group ID
    groupId: groupId,

    permissions
  };

  console.log(
    'Update Group Authentication Permissions Payload:',
    payload
  );

  this.userService
    .updateAuthPermissions(payload)
    .subscribe({

      next: (response) => {

        console.log(
          'Group permissions updated successfully:',
          response
        );

      },

      error: (err) => {

        console.error(
          'Failed to update group permissions:',
          err
        );

        this.groupErrorMsg =
          this.t('USER_MANAGEMENT.ERRORS.GROUP_PERMISSIONS');
      }

    });
}
private normalizePermissionName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

private getPermissionValue(documentTypeName: string): string {
  const value = String(documentTypeName ?? '').trim();

  const documentType = this.documentTypes.find(type => {
    const typeName = String(type.name ?? '').trim().toLowerCase();
    const typeId = String(type.id ?? '').trim().toLowerCase();

    return (
      typeName === value.toLowerCase() ||
      typeId === value.toLowerCase()
    );
  });

  return documentType
    ? String(documentType.id)
    : value;
}

getDocumentTypeLabel(documentType: string): string {
  return documentType === 'Default'
    ? 'Default Form'
    : documentType;
}
getUsersForGroup(groupId: string): User[] {

  return this.allUsersForGroups.filter(user =>
    user.groupIds?.some(id => String(id) === String(groupId))
  );

}
openGroupUsers(group: AuthGroup): void {

  this.selectedGroupForUsers = group;
  this.groupUsersModalOpen = true;
  this.groupUsersError = '';
  this.groupUsers = [];

  if (this.allUsersForGroupsLoading || !this.allUsersForGroupsLoaded) {
    this.groupUsersLoading = true;
    return;
  }

  this.loadUsersForGroup(group.id);

}
private loadUsersForGroup(groupId: string): void {

  this.groupUsersLoading = true;

  this.groupUsers = this.allUsersForGroups.filter(user =>
    user.groupIds?.some(id => String(id) === String(groupId))
  );

  this.groupUsersLoading = false;
}
closeGroupUsersModal(): void {
  this.groupUsersModalOpen = false;
  this.selectedGroupForUsers = null;
  this.groupUsers = [];
  this.groupUsersError = '';
}
editUserFromGroup(user: User): void {

  this.closeGroupUsersModal();

  this.managementView = 'users';

  this.editUser(user);
}

private loadAllUsersForGroups(): void {

  const allUsers: User[] = [];
  this.allUsersForGroupsLoading = true;
  this.allUsersForGroupsLoaded = false;
  this.groupUsersError = '';

  const loadPage = (start: number): void => {

    this.userService.getUsers({
      start,
      limit: this.pageSize
    }).subscribe({

      next: (result: UserListResult) => {

        const pageUsers: User[] = result.users.map(u => ({
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          status: u.status,
          email: u.email,
          userId: u.userId,
          password: '',
          groupIds: [],
          userRole: '',
          roles: u.roles ?? [],
          mobile: u.mobile ?? null,
          twoFANotify: u.twoFANotify ?? null,
          readAccess: [],
          filingAccess: [],
          addNoteAccess: [],
          updateMetadataAccess: [],
          startWorkflowAccess: []
        }));

        allUsers.push(...pageUsers);

        /*
         * There are still more users to load.
         */
        if (allUsers.length < result.totalRecords) {

          loadPage(start + this.pageSize);

          return;
        }

        /*
         * All users have now been loaded.
         * Next, load their group memberships.
         */
        this.loadAllUsersGroupMemberships(allUsers);

      },

      error: (err) => {

        console.error(
          'Failed to load all users for group management:',
          err
        );

        this.allUsersForGroups = [];
        this.allUsersForGroupsLoading = false;
        this.allUsersForGroupsLoaded = true;
        this.groupUsersError = this.t('USER_MANAGEMENT.ERRORS.LOAD_GROUP_USERS');
        this.finishGroupUsersLoadIfOpen();

      }

    });
  };

  loadPage(0);
}
private loadAllUsersGroupMemberships(users: User[]): void {

  if (!users.length) {
    this.allUsersForGroups = [];
    this.allUsersForGroupsLoading = false;
    this.allUsersForGroupsLoaded = true;
    this.finishGroupUsersLoadIfOpen();
    return;
  }

  let failedLookups = 0;
  const requests = users.map(user =>
    this.userService.getAuthGroupUser(user.userId).pipe(
      catchError(err => {
        failedLookups++;
        console.warn(`Failed to load group memberships for ${user.userId}:`, err);
        return of(null);
      })
    )
  );

  forkJoin(requests).subscribe({

    next: (responses: Array<AuthGroupUserResponse | null>) => {

      users.forEach((user, index) => {

        const response = responses[index];

        user.groupIds = (response?.content ?? [])
          .map(group => String(group.group_id));

      });

      this.allUsersForGroups = users;
      this.allUsersForGroupsLoading = false;
      this.allUsersForGroupsLoaded = true;
      this.groupUsersError = failedLookups
        ? `Group memberships failed to load for ${failedLookups} user${failedLookups === 1 ? '' : 's'}; the list may be incomplete.`
        : '';
      this.finishGroupUsersLoadIfOpen();

      console.log(
        'All users loaded for group management:',
        this.allUsersForGroups.length
      );

    },

    error: (err) => {

      console.error(
        'Failed to load group memberships:',
        err
      );

      this.allUsersForGroups = [];
      this.allUsersForGroupsLoading = false;
      this.allUsersForGroupsLoaded = true;
      this.groupUsersError = this.t('USER_MANAGEMENT.ERRORS.LOAD_GROUP_MEMBERSHIPS');
      this.finishGroupUsersLoadIfOpen();

    }

  });
}

private finishGroupUsersLoadIfOpen(): void {
  const group = this.selectedGroupForUsers;
  if (this.groupUsersModalOpen && group) {
    this.loadUsersForGroup(group.id);
  }
}

deleteGroup(group: AuthGroup): void {
  this.groupToDelete = group;
  this.deleteGroupPopupOpen = true;
}

cancelDeleteGroup(): void {
  this.deleteGroupPopupOpen = false;
  this.groupToDelete = null;
}

confirmDeleteGroup(): void {

  if (!this.groupToDelete) {
    return;
  }

  const group = this.groupToDelete;
  const groupId = group.id;

  console.log('Deleting authentication group:', {
    groupId,
    groupName: group.group_name
  });

  this.userService
    .deleteAuthGroup(groupId)
    .subscribe({

      next: (response) => {

        console.log(
          'Authentication group deleted successfully:',
          response
        );

        // Close confirmation popup
        this.deleteGroupPopupOpen = false;
        this.groupToDelete = null;

        // Remove the deleted group from the current UI immediately
        this.authGroups.update(groups =>
          groups.filter(existingGroup =>
            existingGroup.id !== groupId
          )
        );

        // Reset group pagination if necessary
        if (
          this.groupCurrentPage() > this.groupTotalPages
        ) {
          this.groupCurrentPage.set(
            this.groupTotalPages
          );
        }

        // Refresh everything related to groups
        this.refreshGroupData();

        this.showSuccess(
          `Group "${group.group_name}" deleted successfully`
        );
      },

      error: (err) => {

        console.error(
          'Failed to delete authentication group:',
          err
        );

        this.groupErrorMsg =
          err?.error?.errorMessage ||
          err?.error?.message ||
          this.t('USER_MANAGEMENT.ERRORS.DELETE_GROUP');
      }

    });
}

private refreshGroupData(): void {

  console.log('Refreshing groups, users and permissions...');

  // 1. Reload authentication groups
  this.userService.getAuthGroups().subscribe({

    next: (groups) => {

      this.authGroups.set(groups ?? []);
      this.groupCurrentPage.set(1);

      // Refresh permission tooltip data
      this.loadAllGroupPermissions();

      console.log(
        'Groups refreshed:',
        groups
      );
    },

    error: (err) => {

      console.error(
        'Failed to refresh authentication groups:',
        err
      );

    }

  });

  // 2. Reload all users and their group memberships
  this.loadAllUsersForGroups();

  // 3. Reload current users table
  this.loadUsers(this.currentPage());
}

private passwordMatchValidator(
  control: AbstractControl
): ValidationErrors | null {

  const password = control.get('password')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!password || !confirmPassword) {
    return null;
  }

  return password === confirmPassword
    ? null
    : { passwordMismatch: true };
}

private loadAllGroupPermissions(): void {

  const groups = this.authGroups();

  if (!groups.length) {
    this.groupPermissionCache = {};
    return;
  }

  const requests = groups.map(group =>
    this.userService.getAllPermissions(group.id).pipe(
      catchError(err => {
        console.error(
          `Failed to load permissions for group ${group.id}:`,
          err
        );

        return of(null);
      })
    )
  );

  forkJoin(requests).subscribe({

    next: (responses) => {

      const cache: {
        [groupId: string]: GroupPermissionSummary[];
      } = {};

      groups.forEach((group, index) => {

        const response = responses[index];

        if (!response?.permissions) {
          cache[group.id] = [];
          return;
        }

        const groupedPermissions: {
          [documentType: string]: string[];
        } = {};

        Object.entries(response.permissions).forEach(
          ([permissionType, values]) => {

            if (!Array.isArray(values)) {
              return;
            }

            values.forEach(value => {

              // Dashboard
              if (
                permissionType === 'DASHBOARD' &&
                value === 'false'
              ) {
                return;
              }

              if (
                permissionType === 'DASHBOARD' &&
                value === 'true'
              ) {

                if (!groupedPermissions[this.t('USER_MANAGEMENT.PERMISSIONS.DASHBOARD')]) {
                  groupedPermissions[this.t('USER_MANAGEMENT.PERMISSIONS.DASHBOARD')] = [];
                }

                groupedPermissions[this.t('USER_MANAGEMENT.PERMISSIONS.DASHBOARD')].push(this.t('USER_MANAGEMENT.PERMISSIONS.ACCESS'));

                return;
              }

              const documentType =
                this.getDocumentTypeLabel(value);

              const permission =
                this.getPermissionTypeLabel(permissionType);

              if (!groupedPermissions[documentType]) {
                groupedPermissions[documentType] = [];
              }

              if (
                !groupedPermissions[documentType].includes(permission)
              ) {
                groupedPermissions[documentType].push(permission);
              }

            });

          }
        );

        cache[group.id] = Object.entries(
          groupedPermissions
        ).map(([documentType, permissions]) => ({
          documentType,
          permissions
        }));

      });

      this.groupPermissionCache = cache;

    },

    error: (err) => {

      console.error(
        'Failed to load group permissions:',
        err
      );

      this.groupPermissionCache = {};
    }

  });
}
getGroupPermissions(groupId: string): GroupPermissionSummary[] {
  return this.groupPermissionCache[groupId] ?? [];
}
getPermissionTypeLabel(permissionType: string): string {

  switch (permissionType) {

    case 'READ_DOC':
      return this.t('USER_MANAGEMENT.PERMISSIONS.READ');

    case 'CREATE_DOC':
      return this.t('USER_MANAGEMENT.PERMISSIONS.FILING');

    case 'UPDATE_DOC_NOTE':
      return this.t('USER_MANAGEMENT.PERMISSIONS.ADD_NOTE');

    case 'UPDATE_DOC_MD':
      return this.t('USER_MANAGEMENT.PERMISSIONS.UPDATE_METADATA');

    case 'DASHBOARD':
      return this.t('USER_MANAGEMENT.PERMISSIONS.DASHBOARD');

    default:
      return permissionType;
  }
}

getGroupPermissionTooltip(group: AuthGroup): string {

  const permissions = this.getGroupPermissions(group.id);

  const description = (group.description ?? '').trim();

  const parts: string[] = [];

  if (description) {
    parts.push(`${this.t('USER_MANAGEMENT.FIELDS.DESCRIPTION')}: ${description}`);
  }

  if (permissions.length) {
    parts.push(
      `${this.t('USER_MANAGEMENT.TOOLTIP.PERMISSIONS')}:\n${permissions.map(p => `• ${p}`).join('\n')}`
    );
  } else {
    parts.push(`${this.t('USER_MANAGEMENT.TOOLTIP.PERMISSIONS')}:\n• ${this.t('USER_MANAGEMENT.TOOLTIP.NO_PERMISSIONS')}`);
  }

  return parts.join('\n\n');
}

}
