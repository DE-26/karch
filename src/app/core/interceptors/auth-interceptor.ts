import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../../../service/auth/auth';

import { catchError, throwError } from 'rxjs';
import { AlertService } from '../../../service/alert/alert-service';


export const authInterceptor: HttpInterceptorFn = (req, next) => {

const authService = inject(AuthService);
const alertService = inject(AlertService);

  if (
    req.url.includes('/oauth/token') ||
    req.url.includes('api.groq.com') ||
    req.url.includes('api.ocr.space')
  ) {
    return next(req);
  }
  if (req.url.startsWith('https://api.ocr.space/')) {
    return next(req);
  }

  if (req.url.includes('/getBranding')) {
      return next(req);
    }
  if (req.url.includes('/oauth/token')) {
  return next(req);
  }
    // drill-down configure pannala na backend 500 tharum. Component handle pannum, popup vendam.
  if (req.url.includes('/drillDownDocuments')) {
    return next(req);
  }


if (!req.headers.has('Authorization')) {

 const token = authService.getToken();

 if(token){
   req = req.clone({
     setHeaders:{
       Authorization:`Bearer ${token}`
     }
   });
 }

}



return next(req).pipe(

catchError(error => {

  if (error.status === 401) {

    alertService.show({
      title: 'Session Expired',
      message:
        'Your session has expired. Please log in again to continue.',
      buttonText: 'Back to Login',
      type: 'warning',
      redirectToLogin: true  
    });

  } 
  else if (error.status === 404) {

    alertService.show({
      title: 'Not Found',
      message:
        'The requested resource could not be found.',
      buttonText: 'Close',
      type: 'warning'
    });

  }
  else if (error.status >= 500) {

    alertService.show({
      title: 'Server Error',
      message:
        'Something went wrong on the server. Please try again later.',
      buttonText: 'Close',
      type: 'error'
    });

  }

  

  return throwError(() => error);
})

);


};