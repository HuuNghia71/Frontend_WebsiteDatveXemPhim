import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ADMIN_NAV_GROUPS } from '../../../../../core/models/admin-navigation.model';
import { AuthService } from '../../../../../core/services/auth.service';

@Component({
  selector: 'app-admin-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './admin-sidebar.html',
  styleUrl: './admin-sidebar.scss',
})
export class AdminSidebar {
  @Input() mobileOpen = false;
  @Output() closeMobile = new EventEmitter<void>();

  private readonly authService = inject(AuthService);

  protected readonly navGroups = ADMIN_NAV_GROUPS;
  protected readonly admin = this.authService.currentAdmin;

  protected readonly defaultAvatar =
    'https://lh3.googleusercontent.com/aida/ALJJyrC7PTFEm_iUIigUHfbp64AQUhL7tbqEIXYqG4yCeb5R-F6uWmYYVrjRknmSa5LKIfKkID1zDXQYr7NXVA-zk6WsCkaKZanVEqW9uIIOzVLan3mBkkSWVT3wOBDAYOqHBW2Kzm0iBeexud8kqXuK-XAkguYkg2YaBpnSNFUXVyyQ-tLwMlBfCbh3ICSFpypa9P_KoG4cafQfUzxfnhI87PfZAvfdPdaUAT9583-2HWeEkKb8FEmO';

  protected avatarFailed = false;

  protected onNavClick(): void {
    this.closeMobile.emit();
  }

  protected logout(): void {
    this.authService.logout();
  }
}
