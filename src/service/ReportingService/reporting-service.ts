import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ReportQueueItem {
  id: number;
  status: string;
  submitted: number;
  completed: number;
  userId: string;
  reportId: string;
  reportFilter: string;
  reportName: string;
  reportIcon: string;
  outputType: string;
  color:string;
}

export interface ReportDataRow {
  [key: string]: string;
}

@Injectable({
  providedIn: 'root',
})
export class ReportingService {
  private readonly reportingUrl = `${environment.baseUrl}/im-services/secure/reporting/external`;

  constructor(private readonly http: HttpClient) {}

  /**
   * Returns the list of previously submitted reports (the report queue).
   */
  listReportQueue(): Observable<ReportQueueItem[]> {
    return this.http.get<ReportQueueItem[]>(`${this.reportingUrl}/listReportQueue`);
  }

 
  submitReport(reportId: string, filters: Record<string, string>): Observable<unknown> {
    const params = new HttpParams().set('reportId', reportId);

    return this.http.post(`${this.reportingUrl}/submitReport`, filters, { params });
  }

  pinReport(queueId: number): Observable<unknown> {
    return this.http.post(`${this.reportingUrl}/pinReport`, { reportQueueId: queueId });
  }

  unpinReport(queueId: number): Observable<unknown> {
    return this.http.post(`${this.reportingUrl}/unpinReport`, { reportQueueId: queueId });
  }

  getReportData(queueId: number): Observable<ReportDataRow[]> {
    const params = new HttpParams().set('id', queueId);
    return this.http.get<ReportDataRow[]>(`${this.reportingUrl}/getReportData`, { params });
  }

  getReportDataContent(queueId: number): Observable<string> {
    const params = new HttpParams().set('id', queueId);
    return this.http.get(`${this.reportingUrl}/getReportData`, {
      params,
      responseType: 'text',
    });
  }
}
