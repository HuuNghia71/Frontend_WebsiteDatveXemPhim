import { Injectable, signal } from '@angular/core';

const THEME_STORAGE_KEY = 'cinestar-theme';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly isDark = signal(false);

  constructor() {
    this.initTheme();
  }

  private initTheme(): void {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      this.setDarkMode(saved === 'dark');
    } catch {
      this.setDarkMode(false);
    }
  }

  setDarkMode(dark: boolean): void {
    this.isDark.set(dark);
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }
}
