import { Component, effect, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { CoreApiService } from '../service/CoreApiService/core-api-service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('everstore');

  constructor(coreApiService: CoreApiService, titleService: Title) {
    effect(() => {
      titleService.setTitle((coreApiService.brandingProductName() ?? '').trim() || 'loading...');
    });
  }
}
