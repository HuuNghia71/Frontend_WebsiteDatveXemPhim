import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { Phim } from '../../../../core/models/phim.model';

const FALLBACK_BACKDROP =
  'https://lh3.googleusercontent.com/aida/ALJJyrB8vGh4fZgERwkcGe1bb9S4nyv3K3j3cM0MGNbUhm5vBAUHVGDL7ANrncB6QMwNgOqQSxp6kHS0VtrPeHwJEwYW5CnjeSDdm5cME-6_-xWT16MYQtpLDaSW1Uwa9TXvhZzNlil3cANBC4bcOVMRFzVnt6j7NY17noPmj00WYCtLNM5KRQHyNaLDR8Wr1d0UU5I0PKYS7ZJxk_7M4DugV_52JU-2UuxGcXwHHKm9j9hfIJfmp2mrNrJaVbQ';

@Component({
  selector: 'app-movie-trailer-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './movie-trailer-modal.html',
  styleUrl: './movie-trailer-modal.scss',
})
export class MovieTrailerModal {
  @Input({ required: true }) movie!: Phim;
  @Input() embedUrl: SafeResourceUrl | null = null;
  @Input() isClosing = false;

  @Output() closeModal = new EventEmitter<void>();
  @Output() viewDetail = new EventEmitter<Phim>();
  @Output() bookNow = new EventEmitter<Phim>();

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
}
