import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../environments/environment.development';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  baseURL = environment.baseUrl;
  private themeChanged = new BehaviorSubject<any>(this.getThemeFromVars());
  themeChanged$ = this.themeChanged.asObservable();

  private titleSubject = new BehaviorSubject<string>('');
  title$ = this.titleSubject.asObservable();

  updateTitle(newTitle: string) {
    this.titleSubject.next(newTitle);
  }

  constructor() {}
initTheme(): void {
  setTimeout(() => {
    this.themeChanged.next(this.getThemeFromVars());
  }, 0);
}

getCurrentTheme() {
  return this.getThemeFromVars();
}
 


  /** Rebuild grid theme from current CSS variables */
  getThemeFromVars() {
    
    const headerBg = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-toolbar-header-bg')
      .trim() 

      

      

    const headerText = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-toolbar-font')
      .trim();

   

    const bodyBG = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-toolbar-body-bg')
      .trim() ;


      const cellTextColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-toolbar-body-font')
      .trim() ;

      const rowHoverColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-toolbar-rowHoverColor')
      .trim() ;


      

   
  }

  /** Trigger grid theme update */
  refreshTheme() {
    this.themeChanged.next(this.getThemeFromVars());
  }

setDarkTheme(){
  this.themeChanged.next(this.setDarkTheme02());
}

  setDarkTheme02(){
    
  }





}
