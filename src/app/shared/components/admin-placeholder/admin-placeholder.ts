import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-admin-placeholder',
  imports: [RouterLink],
  templateUrl: './admin-placeholder.html',
  styleUrl: './admin-placeholder.scss',
})
export class AdminPlaceholder {
  private readonly route = inject(ActivatedRoute);

  protected readonly title = (this.route.snapshot.data['title'] as string) || 'Chức năng quản trị';
  protected readonly group = (this.route.snapshot.data['group'] as string) || 'Hệ thống';
  protected readonly icon = (this.route.snapshot.data['icon'] as string) || 'construction';
}
