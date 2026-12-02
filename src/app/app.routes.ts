import { Routes } from '@angular/router';
import { Login } from './pages/login/login';
import { MainLayout } from './layout/main-layout/main-layout';
import { Dashboard } from './pages/dashboard/dashboard';
import { Records } from './pages/records/records';
import { Collections } from './pages/collections/collections';
import { Reports } from './pages/reports/reports';
import { AddContent } from './pages/add-content/add-content';
import { Filing } from './pages/filing/filing';
import { Tasks } from './pages/tasks/tasks';
import { DocumentReview } from './pages/document-review/document-review';
import { ClassificationView } from './pages/classification-view/classification-view';
import { Messages } from './pages/messages/messages';
import { MyReports } from './pages/reports/my-reports/my-reports';
import { BaseReport } from './pages/reports/base-report/base-report';
import { MyReportsQueue } from './pages/reports/my-reports-queue/my-reports-queue';
import { ReportView } from './pages/reports/report-view/report-view';   // add this
import { Search } from './pages/search/search';
import { UserManagementComponent } from './pages/user-management/user-management.component';
import { Settings } from './pages/settings/settings';
import { MetadataManagement } from './pages/metadata-management/metadata-management';
import { map, catchError, of } from 'rxjs';
import { CoreApiService } from '../service/CoreApiService/core-api-service';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { WorkflowDesignerComponent } from './shared/workflow-designer/workflow-designer.component';
import { CollectionGroupManagement } from './pages/collection-group/collection-group-management';
import { CollectionsDesigner } from './pages/collections-designer/collections-designer';
import { MyBookmark } from './pages/my-bookmark/my-bookmark';
import { DocumentEventTriggers } from './pages/document-event-triggers/document-event-triggers';
import { UserManual } from './pages/user-manual/user-manual';
const featureGuard = (featureName: string): CanActivateFn => {
  return () => {
    const api = inject(CoreApiService);
    const router = inject(Router);
 
    return api.getFeature().pipe(
      map((res) => {
        const value = res?.[featureName];
 
        const enabled =
          typeof value === 'boolean'
            ? value
            : String(value).toLowerCase() === 'true';
 
        console.log(`[FeatureGuard] ${featureName}:`, enabled);
 
        if (enabled) {
          return true;
        }
 
        console.warn(
          `[FeatureGuard] ${featureName} is disabled. Redirecting to dashboard.`
        );
 
        return router.createUrlTree(['/dashboard']);
      }),
 
      catchError((err) => {
        console.error(
          `[FeatureGuard] Failed to load ${featureName}:`,
          err
        );
 
        return of(router.createUrlTree(['/dashboard']));
      })
    );
  };
};
 
export const routes: Routes = [
  {
    path: 'login',
    component: Login,
    data: { title: 'Login' }
  },
 
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },
 
  {
    path: '',
    component: MainLayout,
    children: [
      { path: 'dashboard', component: Dashboard, data: { title: 'Dashboard' } },
      { path: 'classification', component: ClassificationView, canActivate: [featureGuard('CLASSIFICATION_VIEW')], data: { title: 'Classification View' } },
      { path: 'records', component: Records, data: { title: 'Records' } },
      { path: 'collections', component: Collections, data: { title: 'Collections' } },
      { path: 'my-reports', component: MyReports, data: { title: 'My Reports' } },
      { path: 'add-content', component: AddContent, data: { title: 'Add Content' } },
      { path: 'messages', component: Messages, data: { title: 'Messages' } },
      { path: 'filing', component: Filing, data: { title: 'Filing' } },
      { path: 'tasks', component: Tasks, canActivate: [featureGuard('WORKFLOW')], data: { title: 'Tasks' } },
      { path: 'document-review', component: DocumentReview, data: { title: 'Document Review' } },
      { path: 'my-report-queue', component: MyReportsQueue, data: { title: 'My Report Queue' } },
      { path: 'my-report-queue', component: MyReportsQueue, data: { title: 'My Report Queue' } },
      { path: 'report-view/:id', component: ReportView, data: { title: 'Report' } },
      { path: 'search', component: Search,canActivate: [featureGuard('AI_SEARCH')], data: { title: 'Search' } },
      { path: 'reports/:reportId', component: BaseReport, data: { title: 'Report' } },
      { path: 'user-management', component: UserManagementComponent, data: { title: 'User Management' } },
      { path: 'settings', component: Settings, data: { title: 'Settings' } },
      { path: 'metadata-management', component: MetadataManagement, data: { title: 'Metadata & Reference Data' } },
      { path: 'workflows', component: WorkflowDesignerComponent, data: { title: 'Workflow Designer' } },
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full'
      },
      { path: 'collections-designer/manage-groups', component: CollectionGroupManagement, data: { title: 'Manage Groups' } },
      { path: 'collections-designer', component: CollectionsDesigner, data: { title: 'Collections Designer' } },
      { path: 'my-bookmarks', component: MyBookmark, data: { title: 'My Bookmark' } },
      { path: 'document-event-triggers', component: DocumentEventTriggers, data: { title: 'Document Event Triggers' } },
       { path: 'user-manual', component: UserManual, data: { title: 'User Manual' } },
    ]
  },
 
  {
    path: '**',
    redirectTo: 'login'
  }
];