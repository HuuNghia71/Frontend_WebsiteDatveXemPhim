import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { Phim, PhimSuatChieuTheoNgay } from '../../../../core/models/phim.model';

const FALLBACK_BACKDROP =
  'https://lh3.googleusercontent.com/aida/ALJJyrB8vGh4fZgERwkcGe1bb9S4nyv3K3j3cM0MGNbUhm5vBAUHVGDL7ANrncB6QMwNgOqQSxp6kHS0VtrPeHwJEwYW5CnjeSDdm5cME-6_-xWT16MYQtpLDaSW1Uwa9TXvhZzNlil3cANBC4bcOVMRFzVnt6j7NY17noPmj00WYCtLNM5KRQHyNaLDR8Wr1d0UU5I0PKYS7ZJxk_7M4DugV_52JU-2UuxGcXwHHKm9j9hfIJfmp2mrNrJaVbQ';

@Component({
  selector: 'app-movie-detail-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './movie-detail-modal.html',
  styleUrl: './movie-detail-modal.scss',
})
export class MovieDetailModal {
  @Input({ required: true }) movie!: Phim;
  @Input() schedule: PhimSuatChieuTheoNgay | null = null;
  @Input() isLoadingSchedule = false;
  @Input() isClosing = false;

  @Output() closeModal = new EventEmitter<void>();
  @Output() watchTrailer = new EventEmitter<Phim>();
  @Output() bookNow = new EventEmitter<Phim>();
  @Output() bookShowtime = new EventEmitter<{ movie: Phim; suatChieuId: number }>();

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closeModal.emit();
  }

  getBackdropUrl(movie: Phim): string {
    if (movie.anhNen?.trim()) return movie.anhNen.trim();
    if (movie.poster?.trim()) return movie.poster.trim();
    return FALLBACK_BACKDROP;
  }

  isUsingPosterFallback(movie: Phim): boolean {
    return !movie.anhNen?.trim() && !!movie.poster?.trim();
  }

  isNowShowing(movie: Phim): boolean {
    return movie.trangThai.toLowerCase() === 'dang chieu';
  }

  formatAge(age: number | null): string {
    if (age === null || age === undefined) return 'P';
    return age === 0 ? 'P' : `T${age}`;
  }

  formatDateVN(isoDate: string | null): string {
    if (!isoDate) return 'Đang cập nhật';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  formatRating(movie: Phim): string {
    return movie.diemTrungBinh > 0 ? movie.diemTrungBinh.toFixed(1) : 'Mới';
  }

  isPastSlot(thoiGianBatDau: string): boolean {
    if (!thoiGianBatDau) return false;
    const d = new Date(thoiGianBatDau);
    return !Number.isNaN(d.getTime()) && d.getTime() <= Date.now();
  }

  formatTimeHHMM(dateTimeStr: string): string {
    if (!dateTimeStr) return '';
    const part = dateTimeStr.includes('T') ? dateTimeStr.split('T')[1] : dateTimeStr;
    return part.slice(0, 5);
  }
}
