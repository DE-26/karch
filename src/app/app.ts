import { Component, effect, signal, inject } from '@angular/core';  
import { RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { CoreApiService } from '../service/CoreApiService/core-api-service';
import { LanguageService } from './core/language.service';          

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('everstore');
  private readonly lang = inject(LanguageService);                

  constructor(coreApiService: CoreApiService, titleService: Title) {
    this.lang.init();                                                
    effect(() => {
      titleService.setTitle((coreApiService.brandingProductName() ?? '').trim() || 'loading...');
    });
  }
}