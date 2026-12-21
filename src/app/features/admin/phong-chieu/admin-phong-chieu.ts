import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { timeout } from 'rxjs';
import {
  Ghe,
  LoaiGhe,
  PhongChieu,
  PhongChieuSeatMap,
  SeatBrushType,
  UpdateSeatCellRequest,
} from '../../../core/models/phong-chieu.model';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';

interface SeatCellVM {
  hangGhe: string;
  cotGhe: number;
  tenGhe: string;
  type: SeatBrushType;
}

interface SeatRowVM {
  rowLetter: string;
  cells: SeatCellVM[];
}

type RoomStatusFilter = 'all' | 'active' | 'maintenance';

@Component({
  selector: 'app-admin-phong-chieu',
  imports: [FormsModule, ReactiveFormsModule],
  templateUrl: './admin-phong-chieu.html',
  styleUrl: './admin-phong-chieu.scss',
})
export class AdminPhongChieu implements OnInit {
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly fb = inject(FormBuilder);

  private readonly rowLetters = 'ABCDEFGHIJKL';

  protected readonly rooms = signal<PhongChieu[]>([]);
  protected readonly loaiGhes = signal<LoaiGhe[]>([]);
  protected readonly activeRoom = signal<PhongChieu | null>(null);

  protected readonly seatRows = signal<SeatRowVM[]>([]);
  protected readonly editRowsCount = signal(8);
  protected readonly editColsCount = signal(10);
  protected readonly activeBrush = signal<SeatBrushType>('standard');
  protected readonly hasUnsavedSeatChanges = signal(false);

  protected readonly isInitialLoading = signal(true);
  protected readonly isLoadingSeatMap = signal(false);
  protected readonly isSavingSeatMap = signal(false);
  protected readonly loadError = signal('');
  protected readonly seatMapError = signal('');
  protected readonly toastMessage = signal('');

  protected searchQuery = '';
  protected statusFilter: RoomStatusFilter = 'all';

  // Add / Edit Room Modal
  protected readonly isModalOpen = signal(false);
  protected readonly editingRoom = signal<PhongChieu | null>(null);
  protected readonly isSavingRoom = signal(false);
  protected readonly modalError = signal('');

  // Delete Room Modal
  protected readonly deletingRoom = signal<PhongChieu | null>(null);
  protected readonly isDeletingRoom = signal(false);
  protected readonly deleteError = signal('');

  protected readonly roomForm = this.fb.nonNullable.group({
    tenPhong: ['', [Validators.required, Validators.maxLength(100)]],
    trangThai: [true],
    soHang: [8, [Validators.required, Validators.min(4), Validators.max(12)]],
    soCot: [10, [Validators.required, Validators.min(6), Validators.max(14)]],
  });

  protected readonly seatCounts = computed(() => {
    let standard = 0;
    let vip = 0;
    let couple = 0;
    let empty = 0;

    for (const row of this.seatRows()) {
      for (const cell of row.cells) {
        if (cell.type === 'standard') standard++;
        else if (cell.type === 'vip') vip++;
        else if (cell.type === 'couple') couple++;
        else empty++;
      }
    }

    return {
      standard,
      vip,
      couple,
      empty,
      total: standard + vip + couple,
    };
  });

  ngOnInit(): void {
    this.loadLoaiGhes();
    this.loadRooms(true);
  }

  protected loadLoaiGhes(): void {
    this.phongChieuService.getLoaiGhes().subscribe({
      next: (list) => this.loaiGhes.set(list),
      error: () => {
        // Non-blocking
      },
    });
  }

  protected loadRooms(initial = false, keepSelectedId?: number): void {
    if (initial) {
      this.isInitialLoading.set(true);
    }
    this.loadError.set('');

    const trangThaiParam =
      this.statusFilter === 'all' ? null : this.statusFilter === 'active';

    this.phongChieuService
      .getAll(this.searchQuery, trangThaiParam)
      .pipe(timeout(15000))
      .subscribe({
      next: (list) => {
        this.rooms.set(list);
        this.isInitialLoading.set(false);

        const targetId = keepSelectedId ?? this.activeRoom()?.phongChieuId;
        const matched = targetId
          ? list.find((r) => r.phongChieuId === targetId)
          : undefined;

        if (matched) {
          if (initial || !this.activeRoom()) {
            this.selectRoom(matched);
          }
        } else if (list.length > 0) {
          this.selectRoom(list[0]);
        } else {
          this.activeRoom.set(null);
          this.seatRows.set([]);
          this.hasUnsavedSeatChanges.set(false);
        }
      },
      error: (err) => {
        this.isInitialLoading.set(false);
        this.loadError.set(
          err?.name === 'TimeoutError'
            ? 'Tải danh sách phòng chiếu quá lâu (hết thời gian chờ). Vui lòng khởi động lại Backend và tải lại trang.'
            : err?.error?.message || 'Không thể tải danh sách phòng chiếu.'
        );
      },
    });
  }

  protected onFilterChange(): void {
    this.loadRooms(false);
  }

  protected selectRoom(room: PhongChieu): void {
    this.activeRoom.set(room);
    this.seatMapError.set('');
    this.hasUnsavedSeatChanges.set(false);
    this.isLoadingSeatMap.set(true);

    this.phongChieuService
      .getSeatMap(room.phongChieuId)
      .pipe(timeout(15000))
      .subscribe({
      next: (seatMap) => {
        this.applySeatMap(seatMap);
        this.isLoadingSeatMap.set(false);
      },
      error: (err) => {
        this.isLoadingSeatMap.set(false);
        this.seatMapError.set(
          err?.name === 'TimeoutError'
            ? 'Tải sơ đồ ghế quá lâu (hết thời gian chờ). Vui lòng thử lại.'
            : err?.error?.message || 'Không thể tải sơ đồ ghế của phòng chiếu.'
        );
      },
    });
  }

  protected setBrush(brush: SeatBrushType): void {
    this.activeBrush.set(brush);
  }

  protected paintSeat(rowIdx: number, colIdx: number): void {
    const brush = this.activeBrush();
    this.seatRows.update((rows) =>
      rows.map((row, r) => {
        if (r !== rowIdx) return row;
        const updatedCells = row.cells.map((cell, c) =>
          c !== colIdx ? cell : { ...cell, type: brush }
        );
        return {
          ...row,
          cells: this.renumberRowCells(row.rowLetter, updatedCells),
        };
      })
    );
    this.hasUnsavedSeatChanges.set(true);
  }

  protected paintEntireRow(rowIdx: number): void {
    const brush = this.activeBrush();
    this.seatRows.update((rows) =>
      rows.map((row, r) => {
        if (r !== rowIdx) return row;
        const updatedCells = row.cells.map((cell) => ({ ...cell, type: brush }));
        return {
          ...row,
          cells: this.renumberRowCells(row.rowLetter, updatedCells),
        };
      })
    );
    this.hasUnsavedSeatChanges.set(true);
  }

  protected applyDimensions(): void {
    const newRows = Math.max(4, Math.min(12, Number(this.editRowsCount()) || 8));
    const newCols = Math.max(6, Math.min(14, Number(this.editColsCount()) || 10));
    this.editRowsCount.set(newRows);
    this.editColsCount.set(newCols);

    const existing = this.seatRows();
    const nextRows: SeatRowVM[] = [];

    for (let r = 0; r < newRows; r++) {
      const rowLetter = this.rowLetters[r];
      const cells: SeatCellVM[] = [];
      for (let c = 1; c <= newCols; c++) {
        const oldCell = existing[r]?.cells[c - 1];
        cells.push({
          hangGhe: rowLetter,
          cotGhe: c,
          tenGhe: '',
          type: oldCell ? oldCell.type : 'standard',
        });
      }
      nextRows.push({
        rowLetter,
        cells: this.renumberRowCells(rowLetter, cells),
      });
    }

    this.seatRows.set(nextRows);
    this.hasUnsavedSeatChanges.set(true);
  }

  protected revertSeatMap(): void {
    const room = this.activeRoom();
    if (!room) return;
    this.selectRoom(room);
  }

  protected saveSeatMap(): void {
    const room = this.activeRoom();
    if (!room || this.isSavingSeatMap()) return;

    this.isSavingSeatMap.set(true);
    this.seatMapError.set('');

    const payloadCells: UpdateSeatCellRequest[] = [];
    for (const row of this.seatRows()) {
      for (const cell of row.cells) {
        payloadCells.push({
          hangGhe: cell.hangGhe,
          cotGhe: cell.cotGhe,
          loaiGheId: this.resolveLoaiGheId(cell.type),
          trangThai: cell.type !== 'empty',
        });
      }
    }

    this.phongChieuService
      .updateSeatMap(room.phongChieuId, {
        soHang: this.editRowsCount(),
        soCot: this.editColsCount(),
        ghes: payloadCells,
      })
      .subscribe({
        next: (updated) => {
          this.isSavingSeatMap.set(false);
          this.applySeatMap(updated);
          this.hasUnsavedSeatChanges.set(false);
          this.updateRoomInList(updated.phongChieu);
          this.showToast(`Đã lưu sơ đồ ghế cho "${updated.phongChieu.tenPhong}".`);
        },
        error: (err) => {
          this.isSavingSeatMap.set(false);
          this.seatMapError.set(
            err.error?.message || 'Không thể lưu sơ đồ ghế. Vui lòng thử lại.'
          );
        },
      });
  }

  // ==================== ADD / EDIT ROOM MODAL ====================
  protected openCreateModal(): void {
    this.editingRoom.set(null);
    this.modalError.set('');
    this.roomForm.reset({
      tenPhong: '',
      trangThai: true,
      soHang: 8,
      soCot: 10,
    });
    this.isModalOpen.set(true);
  }

  protected openEditModal(room: PhongChieu): void {
    this.editingRoom.set(room);
    this.modalError.set('');
    this.roomForm.reset({
      tenPhong: room.tenPhong,
      trangThai: room.trangThai,
      soHang: room.soHang,
      soCot: room.soCot,
    });
    this.isModalOpen.set(true);
  }

  protected closeModal(): void {
    if (this.isSavingRoom()) return;
    this.isModalOpen.set(false);
  }

  protected onSubmitRoomForm(): void {
    if (this.roomForm.invalid) {
      this.roomForm.markAllAsTouched();
      return;
    }

    this.isSavingRoom.set(true);
    this.modalError.set('');

    const raw = this.roomForm.getRawValue();
    const payload = {
      tenPhong: raw.tenPhong.trim(),
      trangThai: raw.trangThai,
      soHang: Math.max(4, Math.min(12, Number(raw.soHang) || 8)),
      soCot: Math.max(6, Math.min(14, Number(raw.soCot) || 10)),
    };

    const editing = this.editingRoom();
    const req$ = editing
      ? this.phongChieuService.update(editing.phongChieuId, payload)
      : this.phongChieuService.create(payload);

    req$.subscribe({
      next: (seatMap) => {
        this.isSavingRoom.set(false);
        this.isModalOpen.set(false);

        if (editing) {
          this.updateRoomInList(seatMap.phongChieu);
          if (this.activeRoom()?.phongChieuId === seatMap.phongChieu.phongChieuId) {
            this.applySeatMap(seatMap);
            this.hasUnsavedSeatChanges.set(false);
          }
          this.showToast('Đã cập nhật thông tin phòng chiếu.');
        } else {
          this.rooms.update((list) => [...list, seatMap.phongChieu]);
          this.applySeatMap(seatMap);
          this.hasUnsavedSeatChanges.set(false);
          this.showToast(`Đã tạo phòng chiếu "${seatMap.phongChieu.tenPhong}".`);
        }
      },
      error: (err) => {
        this.isSavingRoom.set(false);
        this.modalError.set(
          err.error?.message || 'Không thể lưu phòng chiếu. Vui lòng thử lại.'
        );
      },
    });
  }

  // ==================== DELETE ROOM MODAL ====================
  protected openDeleteModal(room: PhongChieu): void {
    this.deletingRoom.set(room);
    this.deleteError.set('');
  }

  protected closeDeleteModal(): void {
    if (this.isDeletingRoom()) return;
    this.deletingRoom.set(null);
  }

  protected confirmDeleteRoom(): void {
    const target = this.deletingRoom();
    if (!target) return;

    this.isDeletingRoom.set(true);
    this.deleteError.set('');

    this.phongChieuService.delete(target.phongChieuId).subscribe({
      next: () => {
        this.isDeletingRoom.set(false);
        this.deletingRoom.set(null);
        const remaining = this.rooms().filter(
          (r) => r.phongChieuId !== target.phongChieuId
        );
        this.rooms.set(remaining);

        if (this.activeRoom()?.phongChieuId === target.phongChieuId) {
          if (remaining.length > 0) {
            this.selectRoom(remaining[0]);
          } else {
            this.activeRoom.set(null);
            this.seatRows.set([]);
          }
        }
        this.showToast(`Đã xóa phòng chiếu "${target.tenPhong}".`);
      },
      error: (err) => {
        this.isDeletingRoom.set(false);
        this.deleteError.set(
          err.error?.message || 'Không thể xóa phòng chiếu này.'
        );
      },
    });
  }

  // ==================== HELPERS ====================
  protected inferFormat(tenPhong: string): string {
    const upper = tenPhong.toUpperCase();
    if (upper.includes('IMAX')) return 'IMAX';
    if (upper.includes('4DX')) return '4DX';
    if (upper.includes('3D')) return '3D';
    if (upper.includes('VIP')) return 'VIP';
    return '2D';
  }

  protected getSeatTooltip(cell: SeatCellVM): string {
    if (cell.type === 'empty') {
      return `Hàng ${cell.hangGhe}, Cột ${cell.cotGhe} — Lối đi`;
    }
    const label =
      cell.type === 'vip'
        ? 'Ghế VIP'
        : cell.type === 'couple'
          ? 'Ghế Đôi'
          : 'Ghế Thường';
    return `${cell.tenGhe} — ${label}`;
  }

  private renumberRowCells(rowLetter: string, cells: SeatCellVM[]): SeatCellVM[] {
    let activeNum = 1;
    return cells.map((cell) => ({
      ...cell,
      tenGhe: cell.type === 'empty' ? '' : `${rowLetter}${activeNum++}`,
    }));
  }

  private applySeatMap(seatMap: PhongChieuSeatMap): void {
    const room = seatMap.phongChieu;
    this.activeRoom.set(room);
    this.editRowsCount.set(room.soHang);
    this.editColsCount.set(room.soCot);

    const mapByCoord = new Map<string, Ghe>();
    for (const seat of seatMap.ghes) {
      mapByCoord.set(`${seat.hangGhe.toUpperCase()}_${seat.cotGhe}`, seat);
    }

    const rows: SeatRowVM[] = [];
    for (let r = 0; r < room.soHang; r++) {
      const rowLetter = this.rowLetters[r];
      const cells: SeatCellVM[] = [];
      for (let c = 1; c <= room.soCot; c++) {
        const dbSeat = mapByCoord.get(`${rowLetter}_${c}`);
        cells.push({
          hangGhe: rowLetter,
          cotGhe: c,
          tenGhe: '',
          type: dbSeat ? this.mapSeatToBrush(dbSeat) : 'standard',
        });
      }
      rows.push({
        rowLetter,
        cells: this.renumberRowCells(rowLetter, cells),
      });
    }

    this.seatRows.set(rows);
  }

  private mapSeatToBrush(seat: Ghe): SeatBrushType {
    if (!seat.trangThai) return 'empty';
    const name = seat.tenLoaiGhe.toLowerCase();
    if (name.includes('vip')) return 'vip';
    if (name.includes('doi') || name.includes('đôi')) return 'couple';
    return 'standard';
  }

  private resolveLoaiGheId(type: SeatBrushType): number {
    const list = this.loaiGhes();
    if (list.length === 0) return 1;

    const findByKeyword = (kw: string) =>
      list.find((l) => l.tenLoaiGhe.toLowerCase().includes(kw))?.loaiGheId;

    if (type === 'vip') return findByKeyword('vip') ?? list[0].loaiGheId;
    if (type === 'couple') {
      return findByKeyword('doi') ?? findByKeyword('đôi') ?? list[0].loaiGheId;
    }
    return findByKeyword('thuong') ?? findByKeyword('thường') ?? list[0].loaiGheId;
  }

  private updateRoomInList(updatedRoom: PhongChieu): void {
    this.rooms.update((list) => {
      const statusOk =
        this.statusFilter === 'all' ||
        (this.statusFilter === 'active' && updatedRoom.trangThai) ||
        (this.statusFilter === 'maintenance' && !updatedRoom.trangThai);
      const queryOk =
        !this.searchQuery.trim() ||
        updatedRoom.tenPhong.toLowerCase().includes(this.searchQuery.trim().toLowerCase());

      if (!statusOk || !queryOk) {
        return list.filter((r) => r.phongChieuId !== updatedRoom.phongChieuId);
      }

      return list.map((r) =>
        r.phongChieuId === updatedRoom.phongChieuId ? updatedRoom : r
      );
    });
  }

  private showToast(message: string): void {
    this.toastMessage.set(message);
    setTimeout(() => {
      if (this.toastMessage() === message) {
        this.toastMessage.set('');
      }
    }, 3200);
  }
}
