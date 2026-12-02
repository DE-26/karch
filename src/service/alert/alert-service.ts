import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export interface AlertData {
  title: string;
  message: string;
  buttonText: string;
  type: 'warning' | 'error';
  redirectToLogin?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AlertService {

  private alertSubject = new BehaviorSubject<AlertData | null>(null);

  alert$ = this.alertSubject.asObservable();


  show(data: AlertData) {
    this.alertSubject.next(data);
  }


  close() {
    this.alertSubject.next(null);
  }
}