import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Phim } from '../../../core/models/phim.model';
import { BookingFlowCacheService } from '../../../core/services/booking-flow-cache.service';
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';
import { ClientPhim } from '../phim/client-phim';

interface HeroSlide {
  id: number;
  title: string;
  banner: string;
  isPosterFallback: boolean;
  desc: string;
  eyebrow: string;
}

const DEFAULT_FALLBACK_SLIDES: HeroSlide[] = [
  {
    id: 1,
    title: 'Hành Tinh Cát: Phần Hai',
    banner:
      'https://lh3.googleusercontent.com/aida/ALJJyrB8vGh4fZgERwkcGe1bb9S4nyv3K3j3cM0MGNbUhm5vBAUHVGDL7ANrncB6QMwNgOqQSxp6kHS0VtrPeHwJEwYW5CnjeSDdm5cME-6_-xWT16MYQtpLDaSW1Uwa9TXvhZzNlil3cANBC4bcOVMRFzVnt6j7NY17noPmj00WYCtLNM5KRQHyNaLDR8Wr1d0UU5I0PKYS7ZJxk_7M4DugV_52JU-2UuxGcXwHHKm9j9hfIJfmp2mrNrJaVbQ',
    isPosterFallback: false,
    eyebrow: 'ĐANG MỞ BÁN • RẠP CHIẾU PHIM MÀN ẢNH LỚN',
    desc: 'Những bom tấn điện ảnh lớn nhất mùa, trải nghiệm trình chiếu chuẩn quốc tế. Chọn suất chiếu và ghế ngồi yêu thích ngay trước khi đặt vé.',
  },
  {
    id: 2,
    title: 'Mai',
    banner:
      'https://lh3.googleusercontent.com/aida/ALJJyrC1OWCsmaggG1GthHex-GtJIOU0rEs8uU1rYpt8TbP0gAia-Xd1xz0BlFWQr878L8JcmhPgArEu6_DiuIrbtPFilwc-adMUmIv-mTwvo7gaFVr8zOGKOn0fOEl0LNGthvXHixW85XBxcxZqn0CzzAY8r9xEftm3VeGNdBSZDsoQYfIy1oXGeSI87OWDNrH5P6uIwPPzp0OO9eIL_ungfZOC7dbg72NKCTWOeXptTJxOo4XC6hibCZ5Z',
    isPosterFallback: false,
    eyebrow: 'PHIM NỔI BẬT THÁNG NÀY • AURA CINEMA',
    desc: 'Câu chuyện tình yêu sâu sắc giữa Mai và Dương giữa lòng Sài Gòn hiện đại, nơi những vết thương quá khứ thử thách niềm tin.',
  },
  {
    id: 3,
    title: 'Lật Mặt 8: Vòng Tay Nắng',
    banner:
      'https://lh3.googleusercontent.com/aida/ALJJyrCemK8OTb7ozzXY_a6PpRspCU_3wUQWhG3T4nxFaOXeFNBrwGmfxio41fOYKYWERqICOsSUVgfaFwsBqv4jwvvvxrHUwDv_l-R5uHPOxTYR0DLzfMbdrp8PZN3P5gCL0RtA2Sg9QLGMO087u1076qujr26kBH7Vf7aRRCswTrfPYLRgnKVoGhQJZ_zMUoaOg01jgf8MLQJnq3tsHlk-5CvrFnvJqBVy019fsUA9-Zm1xjp6Mmn8At-FQYDf0A',
    isPosterFallback: false,
    eyebrow: 'PHIM NỔI BẬT THÁNG NÀY • AURA CINEMA',
    desc: 'Hành trình đầy cảm xúc về tình thân, nghị lực và những màn rượt đuổi kịch tính qua miền sông nước phương Nam.',
  },
];

@Component({
  selector: 'app-client-home',
  standalone: true,
  imports: [CommonModule, ClientTopbar, ClientPhim],
  templateUrl: './client-home.html',
  styleUrl: './client-home.scss',
})
export class ClientHome implements OnInit, AfterViewInit, OnDestroy {
  private readonly phimService = inject(PhimService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly bookingCache = inject(BookingFlowCacheService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly activeNavKey = signal<'home' | 'phim'>('home');
  readonly heroVisible = signal(true);
  readonly heroPlayKey = signal(0);
  readonly fastPhimTrigger = signal(0);
  readonly activeHeroIndex = signal(0);
  readonly prevHeroSlide = signal<HeroSlide | null>(null);
  readonly heroSlides = signal<HeroSlide[]>(DEFAULT_FALLBACK_SLIDES);
  private heroObserver: IntersectionObserver | null = null;

  // Live stats from Backend (fallback to editorial defaults if offline/empty)
  readonly movieCount = signal(8);
  readonly roomCount = signal(6);
  readonly seatCount = signal(840);

  readonly currentSlide = computed(() => {
    const slides = this.heroSlides();
    const idx = this.activeHeroIndex();
    return slides[idx] ?? slides[0] ?? DEFAULT_FALLBACK_SLIDES[0];
  });

  private slideTimer: ReturnType<typeof setInterval> | null = null;
  private prevClearTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.startAutoSlide();
    this.loadHeroData();
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.heroVisible.set(true);
      return;
    }

    const host = this.hostEl.nativeElement as HTMLElement;
    const heroEl = host.querySelector('#top');
    if (!heroEl) return;

    this.heroObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.08) {
            if (!this.heroVisible()) {
              this.heroPlayKey.update((k) => k + 1);
              this.heroVisible.set(true);
            }
          } else if (!entry.isIntersecting || entry.intersectionRatio <= 0.02) {
            if (this.heroVisible()) {
              this.heroVisible.set(false);
            }
          }
        }
      },
      {
        rootMargin: '-74px 0px -20px 0px',
        threshold: [0, 0.02, 0.08],
      }
    );

    this.heroObserver.observe(heroEl);
  }

  ngOnDestroy(): void {
    this.stopAutoSlide();
    if (this.prevClearTimer) clearTimeout(this.prevClearTimer);
    this.heroObserver?.disconnect();
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    const phimEl = document.getElementById('phim-section');
    if (!phimEl) return;
    const rect = phimEl.getBoundingClientRect();
    this.activeNavKey.set(rect.top <= 120 ? 'phim' : 'home');
  }

  private loadHeroData(): void {
    forkJoin({
      featured: this.phimService.getNoiBat(3).pipe(catchError(() => of([] as Phim[]))),
      phimsPaged: this.phimService.getAll('', null, null, 1, 1).pipe(catchError(() => of(null))),
      rooms: this.phongChieuService.getAll().pipe(catchError(() => of(null))),
    }).subscribe(({ featured, phimsPaged, rooms }) => {
      if (featured && featured.length > 0) {
        this.bookingCache.setMovies(featured);
        const slides = featured.map((movie, idx) => this.mapMovieToHeroSlide(movie, idx));
        this.prevHeroSlide.set(null);
        this.heroSlides.set(slides);
        this.activeHeroIndex.set(0);
        this.startAutoSlide();
      }

      if (phimsPaged && phimsPaged.totalAllCount > 0) {
        this.movieCount.set(phimsPaged.totalAllCount);
      }

      if (rooms && rooms.length > 0) {
        const activeRooms = rooms.filter((r) => r.trangThai);
        const targetRooms = activeRooms.length > 0 ? activeRooms : rooms;
        this.bookingCache.setRooms(targetRooms);
        this.roomCount.set(targetRooms.length);
        const totalSeats = targetRooms.reduce(
          (sum, r) => sum + (r.tongSoGhe || r.soHang * r.soCot),
          0
        );
        if (totalSeats > 0) {
          this.seatCount.set(totalSeats);
        }
      }
    });
  }

  private mapMovieToHeroSlide(movie: Phim, index: number): HeroSlide {
    const fallbackBanner = DEFAULT_FALLBACK_SLIDES[index % DEFAULT_FALLBACK_SLIDES.length].banner;
    const hasBackdrop = !!movie.anhNen?.trim();
    const hasPoster = !!movie.poster?.trim();

    const banner = hasBackdrop
      ? movie.anhNen!.trim()
      : hasPoster
        ? movie.poster!.trim()
        : fallbackBanner;

    const genres = movie.theLoais.map((t) => t.tenTheLoai).join(', ');
    const ageTag =
      movie.gioiHanDoTuoi !== null && movie.gioiHanDoTuoi !== undefined
        ? movie.gioiHanDoTuoi === 0
          ? 'P'
          : `T${movie.gioiHanDoTuoi}`
        : '';

    const metaParts = [
      movie.trangThai === 'Dang chieu' ? 'ĐANG MỞ BÁN' : 'SẮP KHỞI CHIẾU',
      movie.diemTrungBinh > 0 ? `★ ${movie.diemTrungBinh.toFixed(1)}` : null,
      ageTag || null,
      `${movie.thoiLuong} PHÚT`,
    ].filter(Boolean);

    const fallbackDesc = genres
      ? `${genres} • Trải nghiệm màn ảnh lớn sống động tại Aura Cinema. Chọn suất chiếu và ghế ngồi yêu thích ngay hôm nay.`
      : 'Những bom tấn điện ảnh lớn nhất mùa, trải nghiệm trình chiếu chuẩn quốc tế tại Aura Cinema.';

    return {
      id: movie.phimId,
      title: movie.tenPhim,
      banner,
      isPosterFallback: !hasBackdrop && hasPoster,
      eyebrow: metaParts.join(' • '),
      desc: movie.moTa?.trim() || fallbackDesc,
    };
  }

  private startAutoSlide(): void {
    this.stopAutoSlide();
    if (this.heroSlides().length <= 1) return;
    this.slideTimer = setInterval(() => {
      const len = this.heroSlides().length;
      if (len > 1) {
        this.setPreviousSlideTemporarily(this.currentSlide());
        this.activeHeroIndex.update((i) => (i + 1) % len);
      }
    }, 6500);
  }

  private setPreviousSlideTemporarily(slide: HeroSlide): void {
    this.prevHeroSlide.set(slide);
    if (this.prevClearTimer) clearTimeout(this.prevClearTimer);
    this.prevClearTimer = setTimeout(() => {
      this.prevHeroSlide.set(null);
      this.prevClearTimer = null;
    }, 920);
  }

  private stopAutoSlide(): void {
    if (this.slideTimer) {
      clearInterval(this.slideTimer);
      this.slideTimer = null;
    }
  }

  selectSlide(index: number): void {
    if (index === this.activeHeroIndex()) return;
    this.setPreviousSlideTemporarily(this.currentSlide());
    this.activeHeroIndex.set(index);
    this.startAutoSlide();
  }

  scrollToSection(sectionId: string, fastReveal = false): void {
    if (sectionId === 'home') {
      this.activeNavKey.set('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (sectionId === 'phim') {
      if (fastReveal) {
        this.fastPhimTrigger.update((n) => n + 1);
      }
      this.activeNavKey.set('phim');
      const target = document.getElementById('phim-section');
      if (target) {
        const topbar = document.querySelector('app-client-topbar');
        const topbarHeight = topbar ? Math.round(topbar.getBoundingClientRect().height) : 61;
        const y = Math.ceil(target.getBoundingClientRect().top + window.scrollY - topbarHeight) + 1;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    }
  }
}
