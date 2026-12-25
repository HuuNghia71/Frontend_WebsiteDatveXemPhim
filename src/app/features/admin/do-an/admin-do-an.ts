import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  Combo,
  ComboThanhPhanInput,
  ConcessionDisplayItem,
  ConcessionFilterTab,
  CreateUpdateComboRequest,
  CreateUpdateSanPhamRequest,
  LoaiSanPhamCode,
  SanPham,
} from '../../../core/models/san-pham.model';
import { SanPhamService } from '../../../core/services/san-pham.service';
import { UploadService } from '../../../core/services/upload.service';

@Component({
  selector: 'app-admin-do-an',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-do-an.html',
  styleUrl: './admin-do-an.scss',
})
export class AdminDoAn implements OnInit, OnDestroy {
  private readonly sanPhamService = inject(SanPhamService);
  private readonly uploadService = inject(UploadService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  // Raw data from API
  readonly sanPhams = signal<SanPham[]>([]);
  readonly combos = signal<Combo[]>([]);

  // Loading & error states
  readonly isInitialLoading = signal(true);
  readonly errorMessage = signal('');
  readonly busyToggleKey = signal<string | null>(null);

  // Filters & view options
  readonly activeCategory = signal<ConcessionFilterTab>('all');
  readonly filterStatus = signal<'all' | 'active' | 'inactive'>('all');
  readonly searchQuery = signal('');
  readonly sortBy = signal<'default' | 'revenue-desc' | 'sold-desc' | 'price-desc' | 'price-asc'>('default');
  readonly viewMode = signal<'grid' | 'table'>('grid');

  // Floating toast
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // ==================== PRODUCT MODAL STATE ====================
  readonly showProductModal = signal(false);
  readonly editingProductId = signal<number | null>(null);
  readonly isSavingProduct = signal(false);
  readonly isUploadingProductImg = signal(false);
  readonly productFormError = signal('');

  readonly prodTen = signal('');
  readonly prodLoai = signal<LoaiSanPhamCode>('Bap');
  readonly prodDonGia = signal(55000);
  readonly prodSoLuongTon = signal(100);
  readonly prodTrangThai = signal(true);
  readonly prodMoTa = signal('');
  readonly prodHinhAnh = signal('');

  // ==================== COMBO MODAL STATE ====================
  readonly showComboModal = signal(false);
  readonly editingComboId = signal<number | null>(null);
  readonly isSavingCombo = signal(false);
  readonly isUploadingComboImg = signal(false);
  readonly comboFormError = signal('');

  readonly comboTen = signal('');
  readonly comboGia = signal(119000);
  readonly comboTrangThai = signal(true);
  readonly comboMoTa = signal('');
  readonly comboHinhAnh = signal('');
  /** Map of sanPhamId -> quantity (0 or absent means unchecked) */
  readonly comboQuantities = signal<Record<number, number>>({});

  // ==================== DELETE MODAL STATE ====================
  readonly deleteTarget = signal<ConcessionDisplayItem | null>(null);
  readonly isDeleting = signal(false);

  // ==================== COMPUTED METRICS & LIST ====================
  readonly allDisplayItems = computed<ConcessionDisplayItem[]>(() => {
    const productCards: ConcessionDisplayItem[] = this.sanPhams().map((p) => {
      const code = this.normalizeLoaiCode(p.loaiSanPham);
      return {
        kind: 'product',
        key: `product-${p.sanPhamId}`,
        id: p.sanPhamId,
        name: p.tenSanPham,
        categoryCode: code,
        categoryLabel: this.getLoaiLabel(code),
        description: p.moTa?.trim() || 'Sản phẩm bán tại quầy bắp nước Cinestar',
        image: p.hinhAnh,
        price: p.donGia,
        originalPrice: null,
        stock: p.soLuongTon,
        trangThai: p.trangThai,
        soldCount: p.soLuongDaBan || 0,
        revenue: Number(p.tongDoanhThu) || 0,
        orderCount: p.soDonHang || 0,
        productRef: p,
      };
    });

    const comboCards: ConcessionDisplayItem[] = this.combos().map((c) => {
      const autoIngredients = c.chiTietCombos
        .map((ct) => `${ct.soLuong} ${ct.tenSanPham}`)
        .join(' + ');
      return {
        kind: 'combo',
        key: `combo-${c.comboId}`,
        id: c.comboId,
        name: c.tenCombo,
        categoryCode: 'Combo',
        categoryLabel: 'Combo',
        description: c.moTa?.trim() || autoIngredients || 'Combo ưu đãi tại quầy',
        image: c.hinhAnh,
        price: c.giaCombo,
        originalPrice: c.giaGoc > c.giaCombo ? c.giaGoc : null,
        stock: null,
        trangThai: c.trangThai,
        soldCount: c.soLuongDaBan || 0,
        revenue: Number(c.tongDoanhThu) || 0,
        orderCount: c.soDonHang || 0,
        comboRef: c,
      };
    });

    return [...productCards, ...comboCards];
  });

  readonly filteredItems = computed<ConcessionDisplayItem[]>(() => {
    const cat = this.activeCategory();
    const status = this.filterStatus();
    const q = this.searchQuery().trim().toLowerCase();
    const sort = this.sortBy();

    const filtered = this.allDisplayItems().filter((item) => {
      const matchCat = cat === 'all' || item.categoryCode === cat;
      const matchStatus =
        status === 'all' ||
        (status === 'active' && item.trangThai) ||
        (status === 'inactive' && !item.trangThai);
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q);
      return matchCat && matchStatus && matchSearch;
    });

    if (sort === 'revenue-desc') {
      return [...filtered].sort((a, b) => b.revenue - a.revenue || b.soldCount - a.soldCount);
    }
    if (sort === 'sold-desc') {
      return [...filtered].sort((a, b) => b.soldCount - a.soldCount || b.revenue - a.revenue);
    }
    if (sort === 'price-desc') {
      return [...filtered].sort((a, b) => b.price - a.price);
    }
    if (sort === 'price-asc') {
      return [...filtered].sort((a, b) => a.price - b.price);
    }
    return filtered;
  });

  readonly kpiTotalCount = computed(() => this.sanPhams().length + this.combos().length);
  readonly kpiActiveCount = computed(
    () =>
      this.sanPhams().filter((p) => p.trangThai).length +
      this.combos().filter((c) => c.trangThai).length
  );
  readonly kpiInactiveCount = computed(() => this.kpiTotalCount() - this.kpiActiveCount());

  // Revenue & Sales Analytics (Paid Orders)
  readonly kpiProductRevenue = computed(() =>
    this.sanPhams().reduce((sum, p) => sum + (Number(p.tongDoanhThu) || 0), 0)
  );
  readonly kpiComboRevenue = computed(() =>
    this.combos().reduce((sum, c) => sum + (Number(c.tongDoanhThu) || 0), 0)
  );
  readonly kpiTotalRevenue = computed(() => this.kpiProductRevenue() + this.kpiComboRevenue());

  readonly kpiProductSoldQty = computed(() =>
    this.sanPhams().reduce((sum, p) => sum + (p.soLuongDaBan || 0), 0)
  );
  readonly kpiComboSoldQty = computed(() =>
    this.combos().reduce((sum, c) => sum + (c.soLuongDaBan || 0), 0)
  );
  readonly kpiTotalSoldQty = computed(() => this.kpiProductSoldQty() + this.kpiComboSoldQty());

  readonly filteredTotalSoldQty = computed(() =>
    this.filteredItems().reduce((sum, x) => sum + x.soldCount, 0)
  );
  readonly filteredTotalRevenue = computed(() =>
    this.filteredItems().reduce((sum, x) => sum + x.revenue, 0)
  );

  readonly topSellerItem = computed<ConcessionDisplayItem | null>(() => {
    const list = this.allDisplayItems();
    if (list.length === 0) return null;
    return [...list].sort((a, b) => b.revenue - a.revenue || b.soldCount - a.soldCount)[0];
  });

  readonly categoryRevenueStats = computed(() => {
    const defs: { code: Exclude<ConcessionFilterTab, 'all'>; label: string; icon: string }[] = [
      { code: 'Bap', label: 'Bắp rang', icon: 'bakery_dining' },
      { code: 'Nuoc', label: 'Nước uống', icon: 'local_drink' },
      { code: 'Do an', label: 'Đồ ăn nhẹ', icon: 'lunch_dining' },
      { code: 'Qua uu dai', label: 'Quà ưu đãi', icon: 'redeem' },
      { code: 'Khac', label: 'Khác', icon: 'auto_awesome' },
      { code: 'Combo', label: 'Combo ưu đãi', icon: 'local_mall' },
    ];
    const all = this.allDisplayItems();
    const totalRev = this.kpiTotalRevenue();

    return defs.map((d) => {
      const group = all.filter((x) => x.categoryCode === d.code);
      const revenue = group.reduce((s, x) => s + x.revenue, 0);
      const soldCount = group.reduce((s, x) => s + x.soldCount, 0);
      const sharePct = totalRev > 0 ? Math.round((revenue / totalRev) * 1000) / 10 : 0;
      return {
        ...d,
        itemCount: group.length,
        revenue,
        soldCount,
        sharePct,
      };
    });
  });

  revenueSharePercent(revenue: number): number {
    const total = this.kpiTotalRevenue();
    if (total <= 0 || revenue <= 0) return 0;
    return Math.round((revenue / total) * 1000) / 10;
  }

  readonly comboOriginalTotal = computed(() => {
    const qtyMap = this.comboQuantities();
    return this.sanPhams().reduce((sum, sp) => {
      const qty = qtyMap[sp.sanPhamId] ?? 0;
      return sum + (qty > 0 ? sp.donGia * qty : 0);
    }, 0);
  });

  readonly comboSavings = computed(() => {
    const orig = this.comboOriginalTotal();
    const price = this.comboGia();
    return orig > price ? orig - price : 0;
  });

  readonly comboSelectedCount = computed(() => {
    const qtyMap = this.comboQuantities();
    return Object.values(qtyMap).filter((q) => q > 0).length;
  });

  ngOnInit(): void {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      const defaultCat = data['defaultCategory'] as ConcessionFilterTab | undefined;
      this.activeCategory.set(defaultCat ?? 'all');
    });
    this.loadData();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadData(): void {
    this.isInitialLoading.set(true);
    this.errorMessage.set('');

    forkJoin({
      sanPhams: this.sanPhamService.getAllSanPhams(),
      combos: this.sanPhamService.getAllCombos(),
    }).subscribe({
      next: ({ sanPhams, combos }) => {
        this.sanPhams.set(sanPhams);
        this.combos.set(combos);
        this.isInitialLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.isInitialLoading.set(false);
        this.errorMessage.set(
          this.extractErrorMessage(err, 'Không thể tải danh sách đồ ăn, thức uống và combo.')
        );
      },
    });
  }

  // ==================== FILTER & QUICK STATUS TOGGLE ====================

  selectCategory(cat: ConcessionFilterTab): void {
    this.activeCategory.set(cat);
  }

  countByCategory(cat: ConcessionFilterTab): number {
    if (cat === 'all') return this.allDisplayItems().length;
    return this.allDisplayItems().filter((i) => i.categoryCode === cat).length;
  }

  resetFilters(): void {
    this.activeCategory.set('all');
    this.filterStatus.set('all');
    this.searchQuery.set('');
  }

  toggleItemStatus(item: ConcessionDisplayItem): void {
    if (this.busyToggleKey() === item.key) return;
    this.busyToggleKey.set(item.key);
    const nextStatus = !item.trangThai;

    if (item.kind === 'product') {
      this.sanPhamService.updateSanPhamStatus(item.id, nextStatus).subscribe({
        next: (updated) => {
          this.busyToggleKey.set(null);
          this.sanPhams.set(
            this.sanPhams().map((p) => (p.sanPhamId === updated.sanPhamId ? updated : p))
          );
          this.showToast(
            `Đã chuyển "${updated.tenSanPham}" sang ${updated.trangThai ? 'Đang bán' : 'Tạm hết'}.`,
            'success'
          );
        },
        error: (err: HttpErrorResponse) => {
          this.busyToggleKey.set(null);
          this.showToast(this.extractErrorMessage(err, 'Không thể đổi trạng thái sản phẩm.'), 'error');
        },
      });
    } else {
      this.sanPhamService.updateComboStatus(item.id, nextStatus).subscribe({
        next: (updated) => {
          this.busyToggleKey.set(null);
          this.combos.set(
            this.combos().map((c) => (c.comboId === updated.comboId ? updated : c))
          );
          this.showToast(
            `Đã chuyển "${updated.tenCombo}" sang ${updated.trangThai ? 'Đang bán' : 'Tạm hết'}.`,
            'success'
          );
        },
        error: (err: HttpErrorResponse) => {
          this.busyToggleKey.set(null);
          this.showToast(this.extractErrorMessage(err, 'Không thể đổi trạng thái combo.'), 'error');
        },
      });
    }
  }

  // ==================== PRODUCT MODAL ACTIONS ====================

  openAddProductModal(): void {
    this.editingProductId.set(null);
    this.productFormError.set('');
    this.prodTen.set('');
    this.prodLoai.set('Bap');
    this.prodDonGia.set(55000);
    this.prodSoLuongTon.set(100);
    this.prodTrangThai.set(true);
    this.prodMoTa.set('');
    this.prodHinhAnh.set('');
    this.showProductModal.set(true);
  }

  openEditItem(item: ConcessionDisplayItem): void {
    if (item.kind === 'product' && item.productRef) {
      const p = item.productRef;
      this.editingProductId.set(p.sanPhamId);
      this.productFormError.set('');
      this.prodTen.set(p.tenSanPham);
      this.prodLoai.set(this.normalizeLoaiCode(p.loaiSanPham));
      this.prodDonGia.set(p.donGia);
      this.prodSoLuongTon.set(p.soLuongTon);
      this.prodTrangThai.set(p.trangThai);
      this.prodMoTa.set(p.moTa ?? '');
      this.prodHinhAnh.set(p.hinhAnh ?? '');
      this.showProductModal.set(true);
    } else if (item.kind === 'combo' && item.comboRef) {
      this.openEditComboModal(item.comboRef);
    }
  }

  closeProductModal(): void {
    if (this.isSavingProduct()) return;
    this.showProductModal.set(false);
  }

  onProductPriceInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '');
    const numeric = digits ? Number(digits) : 0;
    this.prodDonGia.set(numeric);
    input.value = digits ? this.formatNumberWithComma(numeric) : '';
  }

  onProductPriceBlur(event: Event): void {
    const input = event.target as HTMLInputElement;
    input.value = this.formatNumberWithComma(this.prodDonGia());
  }

  onUploadProductFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploadingProductImg.set(true);
    this.productFormError.set('');

    this.uploadService.uploadProductImage(file).subscribe({
      next: (res) => {
        this.isUploadingProductImg.set(false);
        this.prodHinhAnh.set(res.url);
        this.showToast('Đã tải ảnh sản phẩm lên máy chủ.', 'success');
        input.value = '';
      },
      error: (err: HttpErrorResponse) => {
        this.isUploadingProductImg.set(false);
        this.productFormError.set(this.extractErrorMessage(err, 'Không thể tải ảnh lên.'));
        input.value = '';
      },
    });
  }

  submitProductForm(): void {
    this.productFormError.set('');
    const ten = this.prodTen().trim();
    const donGia = Number(this.prodDonGia());
    const tonKho = Number(this.prodSoLuongTon());

    if (!ten) {
      this.productFormError.set('Vui lòng nhập tên sản phẩm.');
      return;
    }
    if (!Number.isFinite(donGia) || donGia < 0) {
      this.productFormError.set('Giá bán phải lớn hơn hoặc bằng 0.');
      return;
    }
    if (!Number.isFinite(tonKho) || tonKho < 0) {
      this.productFormError.set('Số lượng tồn kho phải lớn hơn hoặc bằng 0.');
      return;
    }

    const payload: CreateUpdateSanPhamRequest = {
      tenSanPham: ten,
      loaiSanPham: this.prodLoai(),
      moTa: this.prodMoTa().trim() || null,
      hinhAnh: this.prodHinhAnh().trim() || null,
      donGia,
      soLuongTon: Math.floor(tonKho),
      trangThai: this.prodTrangThai(),
    };

    const editId = this.editingProductId();
    this.isSavingProduct.set(true);

    const req$ =
      editId !== null
        ? this.sanPhamService.updateSanPham(editId, payload)
        : this.sanPhamService.createSanPham(payload);

    req$.subscribe({
      next: (saved) => {
        this.isSavingProduct.set(false);
        this.showProductModal.set(false);

        if (editId !== null) {
          this.sanPhams.set(
            this.sanPhams().map((p) => (p.sanPhamId === saved.sanPhamId ? saved : p))
          );
          // Sync combo original prices if this product is inside combos
          this.refreshCombosSilently();
          this.showToast(`Đã cập nhật "${saved.tenSanPham}".`, 'success');
        } else {
          this.sanPhams.set([saved, ...this.sanPhams()]);
          this.showToast(`Đã thêm sản phẩm "${saved.tenSanPham}".`, 'success');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isSavingProduct.set(false);
        this.productFormError.set(this.extractErrorMessage(err, 'Không thể lưu sản phẩm.'));
      },
    });
  }

  // ==================== COMBO MODAL ACTIONS ====================

  openCreateComboModal(): void {
    this.editingComboId.set(null);
    this.comboFormError.set('');
    this.comboTen.set('');
    this.comboGia.set(119000);
    this.comboTrangThai.set(true);
    this.comboMoTa.set('');
    this.comboHinhAnh.set('');

    const initialMap: Record<number, number> = {};
    const products = this.sanPhams();
    if (products.length > 0) {
      initialMap[products[0].sanPhamId] = 1;
      const drink = products.find((p) => this.normalizeLoaiCode(p.loaiSanPham) === 'Nuoc');
      if (drink && drink.sanPhamId !== products[0].sanPhamId) {
        initialMap[drink.sanPhamId] = 1;
      }
    }
    this.comboQuantities.set(initialMap);
    this.showComboModal.set(true);
  }

  openEditComboModal(combo: Combo): void {
    this.editingComboId.set(combo.comboId);
    this.comboFormError.set('');
    this.comboTen.set(combo.tenCombo);
    this.comboGia.set(combo.giaCombo);
    this.comboTrangThai.set(combo.trangThai);
    this.comboMoTa.set(combo.moTa ?? '');
    this.comboHinhAnh.set(combo.hinhAnh ?? '');

    const map: Record<number, number> = {};
    for (const item of combo.chiTietCombos) {
      map[item.sanPhamId] = item.soLuong;
    }
    this.comboQuantities.set(map);
    this.showComboModal.set(true);
  }

  closeComboModal(): void {
    if (this.isSavingCombo()) return;
    this.showComboModal.set(false);
  }

  isProductInCombo(sanPhamId: number): boolean {
    return (this.comboQuantities()[sanPhamId] ?? 0) > 0;
  }

  getProductComboQty(sanPhamId: number): number {
    return this.comboQuantities()[sanPhamId] ?? 0;
  }

  toggleComboProduct(sanPhamId: number, checked: boolean): void {
    const next = { ...this.comboQuantities() };
    if (checked) {
      next[sanPhamId] = next[sanPhamId] > 0 ? next[sanPhamId] : 1;
    } else {
      delete next[sanPhamId];
    }
    this.comboQuantities.set(next);
  }

  changeComboProductQty(sanPhamId: number, delta: number): void {
    const current = this.comboQuantities()[sanPhamId] ?? 0;
    const nextQty = Math.min(20, current + delta);
    const next = { ...this.comboQuantities() };
    if (nextQty <= 0) {
      delete next[sanPhamId];
    } else {
      next[sanPhamId] = nextQty;
    }
    this.comboQuantities.set(next);
  }

  onComboPriceInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '');
    const numeric = digits ? Number(digits) : 0;
    this.comboGia.set(numeric);
    input.value = digits ? this.formatNumberWithComma(numeric) : '';
  }

  onComboPriceBlur(event: Event): void {
    const input = event.target as HTMLInputElement;
    input.value = this.formatNumberWithComma(this.comboGia());
  }

  onUploadComboFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploadingComboImg.set(true);
    this.comboFormError.set('');

    this.uploadService.uploadProductImage(file).subscribe({
      next: (res) => {
        this.isUploadingComboImg.set(false);
        this.comboHinhAnh.set(res.url);
        this.showToast('Đã tải ảnh combo lên máy chủ.', 'success');
        input.value = '';
      },
      error: (err: HttpErrorResponse) => {
        this.isUploadingComboImg.set(false);
        this.comboFormError.set(this.extractErrorMessage(err, 'Không thể tải ảnh combo lên.'));
        input.value = '';
      },
    });
  }

  submitComboForm(): void {
    this.comboFormError.set('');
    const ten = this.comboTen().trim();
    const gia = Number(this.comboGia());

    if (!ten) {
      this.comboFormError.set('Vui lòng nhập tên combo.');
      return;
    }
    if (!Number.isFinite(gia) || gia < 0) {
      this.comboFormError.set('Giá combo phải lớn hơn hoặc bằng 0.');
      return;
    }

    const chiTietCombos: ComboThanhPhanInput[] = Object.entries(this.comboQuantities())
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({
        sanPhamId: Number(id),
        soLuong: qty,
      }));

    if (chiTietCombos.length === 0) {
      this.comboFormError.set('Vui lòng chọn ít nhất 1 sản phẩm thành phần cho combo.');
      return;
    }

    const payload: CreateUpdateComboRequest = {
      tenCombo: ten,
      moTa: this.comboMoTa().trim() || null,
      hinhAnh: this.comboHinhAnh().trim() || null,
      giaCombo: gia,
      trangThai: this.comboTrangThai(),
      chiTietCombos,
    };

    const editId = this.editingComboId();
    this.isSavingCombo.set(true);

    const req$ =
      editId !== null
        ? this.sanPhamService.updateCombo(editId, payload)
        : this.sanPhamService.createCombo(payload);

    req$.subscribe({
      next: (saved) => {
        this.isSavingCombo.set(false);
        this.showComboModal.set(false);

        if (editId !== null) {
          this.combos.set(
            this.combos().map((c) => (c.comboId === saved.comboId ? saved : c))
          );
          this.showToast(`Đã cập nhật combo "${saved.tenCombo}".`, 'success');
        } else {
          this.combos.set([saved, ...this.combos()]);
          this.showToast(`Đã tạo combo "${saved.tenCombo}".`, 'success');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isSavingCombo.set(false);
        this.comboFormError.set(this.extractErrorMessage(err, 'Không thể lưu combo.'));
      },
    });
  }

  private refreshCombosSilently(): void {
    this.sanPhamService.getAllCombos().subscribe({
      next: (combos) => this.combos.set(combos),
    });
  }

  // ==================== DELETE MODAL ACTIONS ====================

  openDeleteModal(item: ConcessionDisplayItem): void {
    this.deleteTarget.set(item);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.deleteTarget.set(null);
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;

    this.isDeleting.set(true);
    const req$ =
      target.kind === 'product'
        ? this.sanPhamService.deleteSanPham(target.id)
        : this.sanPhamService.deleteCombo(target.id);

    req$.subscribe({
      next: (res) => {
        this.isDeleting.set(false);
        this.deleteTarget.set(null);

        if (target.kind === 'product') {
          this.sanPhams.set(this.sanPhams().filter((p) => p.sanPhamId !== target.id));
        } else {
          this.combos.set(this.combos().filter((c) => c.comboId !== target.id));
        }
        this.showToast(res.message || 'Đã xóa thành công.', 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.isDeleting.set(false);
        this.deleteTarget.set(null);
        this.showToast(this.extractErrorMessage(err, 'Không thể xóa mục đã chọn.'), 'error');
      },
    });
  }

  // ==================== FORMAT & LABEL HELPERS ====================

  normalizeLoaiCode(raw: string): LoaiSanPhamCode {
    const lower = (raw || '').trim().toLowerCase();
    if (lower === 'bap' || lower.includes('bắp')) return 'Bap';
    if (lower === 'nuoc' || lower.includes('nước')) return 'Nuoc';
    if (lower === 'do an' || lower.includes('đồ ăn')) return 'Do an';
    if (
      lower === 'qua uu dai' ||
      lower.includes('quà') ||
      lower.includes('qua tang') ||
      lower.includes('qua uu')
    ) {
      return 'Qua uu dai';
    }
    return 'Khac';
  }

  getLoaiLabel(code: LoaiSanPhamCode | 'Combo'): string {
    switch (code) {
      case 'Bap':
        return 'Bắp rang';
      case 'Nuoc':
        return 'Nước uống';
      case 'Do an':
        return 'Đồ ăn nhẹ';
      case 'Qua uu dai':
        return 'Quà ưu đãi';
      case 'Combo':
        return 'Combo';
      default:
        return 'Khác';
    }
  }

  formatNumberWithComma(amount: number): string {
    return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(amount || 0)));
  }

  formatCurrency(amount: number): string {
    return this.formatNumberWithComma(amount) + 'đ';
  }

  private showToast(message: string, type: 'success' | 'error'): void {
    this.toastMessage.set(message);
    this.toastType.set(type);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3600);
  }

  private extractErrorMessage(err: HttpErrorResponse, fallback: string): string {
    const body = err.error;
    if (typeof body === 'string' && body.trim()) {
      return body;
    }
    if (body && typeof body === 'object') {
      if (typeof body.message === 'string' && body.message.trim()) {
        return body.message;
      }
      if (body.errors && typeof body.errors === 'object') {
        const firstKey = Object.keys(body.errors)[0];
        const firstVal = body.errors[firstKey];
        if (Array.isArray(firstVal) && firstVal.length > 0) {
          return String(firstVal[0]);
        }
      }
    }
    return fallback;
  }
}
