import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  BESTSELLER_MOVIE,
  DASHBOARD_KPIS,
  HERO_MOVIE_SLIDES,
  ROOM_SEAT_REPORTS,
  ROOM_TABS,
  RoomFilterKey,
  SeatStatus,
  TICKET_SOURCE_SUMMARY,
} from './admin-dashboard.mock';

@Component({
  selector: 'app-admin-dashboard',
  imports: [FormsModule, RouterLink],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard {
  protected readonly kpis = DASHBOARD_KPIS;
  protected readonly heroSlides = HERO_MOVIE_SLIDES;
  protected readonly roomTabs = ROOM_TABS;
  protected readonly rooms = ROOM_SEAT_REPORTS;
  protected readonly bestseller = BESTSELLER_MOVIE;
  protected readonly ticketSource = TICKET_SOURCE_SUMMARY;

  protected readonly branches = ['Cinestar Quốc Thanh', 'Cinestar Hai Bà Trưng'];
  protected selectedBranch = this.branches[0];

  protected readonly heroIndex = signal(0);
  protected readonly activeTab = signal<RoomFilterKey>('bestselling');
  protected readonly roomIndex = signal(0);

  protected readonly currentHero = computed(() => this.heroSlides[this.heroIndex()]);
  protected readonly currentRoom = computed(() => this.rooms[this.roomIndex()]);

  protected prevHero(): void {
    this.heroIndex.update((i) => (i - 1 + this.heroSlides.length) % this.heroSlides.length);
  }

  protected nextHero(): void {
    this.heroIndex.update((i) => (i + 1) % this.heroSlides.length);
  }

  protected selectRoomTab(key: RoomFilterKey): void {
    this.activeTab.set(key);
    const matchedIndex = this.rooms.findIndex((r) => r.filterKey === key);
    if (matchedIndex !== -1) {
      this.roomIndex.set(matchedIndex);
    }
  }

  protected nextRoom(): void {
    const nextIdx = (this.roomIndex() + 1) % this.rooms.length;
    this.roomIndex.set(nextIdx);
    this.activeTab.set(this.rooms[nextIdx].filterKey);
  }

  protected getSeatLabel(index: number, status: SeatStatus): string {
    const row = String.fromCharCode(65 + Math.floor(index / 8));
    const col = (index % 8) + 1;
    const statusText =
      status === 'sold' ? 'Đã bán' : status === 'holding' ? 'Đang giữ' : 'Trống';
    return `Ghế ${row}${col} — ${statusText}`;
  }
}
