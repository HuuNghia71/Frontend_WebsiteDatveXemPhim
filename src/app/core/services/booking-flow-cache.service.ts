import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, shareReplay, tap } from 'rxjs';
import { Phim } from '../models/phim.model';
import { PhongChieu } from '../models/phong-chieu.model';
import { Combo } from '../models/san-pham.model';
import { SuatChieuSeatMap } from '../models/suat-chieu.model';
import { PhimService } from './phim.service';
import { PhongChieuService } from './phong-chieu.service';
import { SanPhamService } from './san-pham.service';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const SEAT_MAP_TTL_MS = 60_000;

@Injectable({
  providedIn: 'root',
})
export class BookingFlowCacheService {
  private readonly phimService = inject(PhimService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly sanPhamService = inject(SanPhamService);

  private readonly moviesById = new Map<number, Phim>();
  private readonly seatMapsById = new Map<number, CacheEntry<SuatChieuSeatMap>>();
  private roomsCache$: Observable<PhongChieu[]> | null = null;
  private combosCache$: Observable<Combo[]> | null = null;
  private hasPrewarmed3DChunk = false;
  private prewarmedTrailerIds = new Set<string>();

  // ==================== MOVIES ====================

  setMovie(movie: Phim | null | undefined): void {
    if (movie && movie.phimId > 0) {
      this.moviesById.set(movie.phimId, movie);
    }
  }

  setMovies(movies: Phim[]): void {
    for (const m of movies) {
      if (m && m.phimId > 0) {
        this.moviesById.set(m.phimId, m);
      }
    }
  }

  getMovie(phimId: number): Phim | null {
    return this.moviesById.get(phimId) ?? null;
  }

  // ==================== ROOMS & COMBOS (SESSION-CACHED) ====================

  setRooms(rooms: PhongChieu[]): void {
    if (rooms && rooms.length > 0) {
      this.roomsCache$ = of(rooms).pipe(shareReplay(1));
    }
  }

  getRoomsCached(): Observable<PhongChieu[]> {
    if (!this.roomsCache$) {
      this.roomsCache$ = this.phongChieuService.getAll(undefined, true).pipe(
        catchError(() => of([] as PhongChieu[])),
        shareReplay(1)
      );
    }
    return this.roomsCache$;
  }

  getCombosCached(): Observable<Combo[]> {
    if (!this.combosCache$) {
      this.combosCache$ = this.sanPhamService.getAllCombos(undefined, true).pipe(
        catchError(() => of([] as Combo[])),
        shareReplay(1)
      );
    }
    return this.combosCache$;
  }

  // ==================== SEAT MAPS (SHORT TTL FOR INSTANT 3D & STEP 3) ====================

  setSeatMap(suatChieuId: number, seatMap: SuatChieuSeatMap): void {
    this.seatMapsById.set(suatChieuId, {
      value: seatMap,
      expiresAt: Date.now() + SEAT_MAP_TTL_MS,
    });
  }

  getSeatMap(suatChieuId: number): SuatChieuSeatMap | null {
    const entry = this.seatMapsById.get(suatChieuId);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.seatMapsById.delete(suatChieuId);
      return null;
    }
    return entry.value;
  }

  invalidateSeatMap(suatChieuId?: number): void {
    if (typeof suatChieuId === 'number' && suatChieuId > 0) {
      this.seatMapsById.delete(suatChieuId);
    } else {
      this.seatMapsById.clear();
    }
  }

  // ==================== PREWARM 3D SIMULATOR + YOUTUBE TRAILER ====================

  /**
   * Silently preloads the Three.js 3D chunk, caches the movie (with trailer URL),
   * and warms the YouTube thumbnail/connection while the user is picking seats in Step 2.
   */
  prewarm3DView(phimId: number): void {
    // 1. Preload lazy Three.js 3D component bundle in background
    if (!this.hasPrewarmed3DChunk) {
      this.hasPrewarmed3DChunk = true;
      void import('../../features/client/xem-truoc-ghe/client-xem-truoc-ghe').catch(() => {
        this.hasPrewarmed3DChunk = false;
      });
    }

    // 2. Ensure movie metadata (including trailer URL) is cached before clicking "Xem trước"
    const cachedMovie = this.getMovie(phimId);
    if (cachedMovie) {
      this.prewarmYoutubeVideo(cachedMovie.trailer);
      return;
    }

    if (phimId > 0) {
      this.phimService
        .getById(phimId)
        .pipe(
          tap((m) => {
            if (m) {
              this.setMovie(m);
              this.prewarmYoutubeVideo(m.trailer);
            }
          }),
          catchError(() => of(null))
        )
        .subscribe();
    }
  }

  private prewarmYoutubeVideo(rawUrl: string | null | undefined): void {
    if (!rawUrl || typeof document === 'undefined') return;
    const videoId = this.extractYoutubeId(rawUrl);
    if (!videoId || this.prewarmedTrailerIds.has(videoId)) return;
    this.prewarmedTrailerIds.add(videoId);

    // Warm YouTube video thumbnail & embed player DNS/TLS early
    const thumb = new Image();
    thumb.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }

  private extractYoutubeId(url: string): string | null {
    const m1 = /[?&]v=([a-zA-Z0-9_-]{11})/.exec(url);
    if (m1) return m1[1];
    const m2 = /youtu\.be\/([a-zA-Z0-9_-]{11})/.exec(url);
    if (m2) return m2[1];
    const m3 = /youtube\.com\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/.exec(url);
    if (m3) return m3[1];
    return null;
  }
}
