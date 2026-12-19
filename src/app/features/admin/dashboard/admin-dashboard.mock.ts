export type SeatStatus = 'empty' | 'sold' | 'holding';
export type RoomFilterKey = 'vip' | 'low' | 'bestselling' | 'closed';

export interface DashboardKpi {
  label: string;
  period: string;
  value: string;
  trend: string;
  trendType: 'positive' | 'negative';
}

export interface HeroMovieSlide {
  eyebrow: string;
  subtitle: string;
  liveRevenue: string;
  bannerUrl: string;
}

export interface RoomSeatReport {
  id: number;
  filterKey: RoomFilterKey;
  roomName: string;
  showtimeLabel: string;
  movieTitle: string;
  durationLabel: string;
  posterUrl: string;
  seats: SeatStatus[];
}

export const DASHBOARD_KPIS: DashboardKpi[] = [
  {
    label: 'Doanh thu vé',
    period: 'Tuần',
    value: '947,0 tr ₫',
    trend: '+18,4%',
    trendType: 'positive',
  },
  {
    label: 'Ghế đã bán',
    period: 'Tuần',
    value: '9.485',
    trend: '+12,1%',
    trendType: 'positive',
  },
  {
    label: 'Vé đã hủy',
    period: 'Tuần',
    value: '142',
    trend: '-4,2%',
    trendType: 'negative',
  },
];

export const HERO_MOVIE_SLIDES: HeroMovieSlide[] = [
  {
    eyebrow: 'ĐANG CHIẾU NỔI BẬT • MAI (T18)',
    subtitle: 'Vé bán trực tiếp hôm nay',
    liveRevenue: '1.345.987 ₫',
    bannerUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrCgm2o29qSzM82qZDhJ6q52dQQXn4OMeaVXEt89hoGJuxtMSLwBwuiTodiInWD0ugGb5xQYPkwfDkroDQ4kJ9R88QsiKohE-Je2VcG-sKzS1UKWSLpl70tq5tUEqe5nr0D7oQ9heRig7EzR7hxOJWbDpz91Zogf_bg8BW89Z3C9ULOxtjMuIyQZ0_CxuY8QiHoGZk6YfJ9gCCii5R-tKV4PixIjY9J1JoqIX5YbhdP9EfiN5JiZDC6z',
  },
  {
    eyebrow: 'SUẤT CHIẾU ĐẶC BIỆT • LẬT MẶT 8 (T13)',
    subtitle: 'Vé bán trực tiếp hôm nay',
    liveRevenue: '982.450 ₫',
    bannerUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrAQ-az6xnNczmXc0JtktWOdAX7UH4aV5LFtuDgGLQ-yUjJDo4my33z8ObkjQ6StDfOw0tnrB2yvujNeoLwDoZonwrCEV1SjBtjqO2jOkOevo0ci8zxsh4gg5i-JP0r_wUTQxWOU9ss9-1DZZPcQFN5D3867WtFfBBfjnj3LhxfdCDyMSveMcGbx92PBZAYJSelcOfABbL97-xRjIJ-swo48D8JFey5v9eitAVrEk3LidHSYMxAb43k6',
  },
  {
    eyebrow: 'SẮP CHÁY VÉ • HÀNH TINH CÁT 2 (T16)',
    subtitle: 'Vé bán trực tiếp hôm nay',
    liveRevenue: '764.200 ₫',
    bannerUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrCgTkQUoYixisTY97u9bKbuwis8Yvi6NbBaaolsUJIEv2R5YfRcD4jhRcHvJt9zk-gN_VWN8F4u6mv09RdTZOXabEYpkmHrtDYK2UBJnlPxnuhm5VoI2rDPQacVduLvbgShTtpsKB1uAyIdgwWxHEIskBKQordvTkwy9YpaVMsQ5MuEr7CNOWaRh6ltsBW6RBXwtXwP9b1BETqo-ddsYu3WmD3CNIQ_AL3klfpZiM7uriH7Ew',
  },
];

export const ROOM_TABS: { key: RoomFilterKey; label: string }[] = [
  { key: 'vip', label: 'Phòng VIP' },
  { key: 'low', label: 'Ít ghế' },
  { key: 'bestselling', label: 'Bán chạy nhất' },
  { key: 'closed', label: 'Đã đóng' },
];

export const ROOM_SEAT_REPORTS: RoomSeatReport[] = [
  {
    id: 1,
    filterKey: 'bestselling',
    roomName: 'Phòng chiếu 01 — IMAX',
    showtimeLabel: 'Hôm nay • 19:30',
    movieTitle: 'Lật Mặt 8',
    durationLabel: '138 phút',
    posterUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrAQ-az6xnNczmXc0JtktWOdAX7UH4aV5LFtuDgGLQ-yUjJDo4my33z8ObkjQ6StDfOw0tnrB2yvujNeoLwDoZonwrCEV1SjBtjqO2jOkOevo0ci8zxsh4gg5i-JP0r_wUTQxWOU9ss9-1DZZPcQFN5D3867WtFfBBfjnj3LhxfdCDyMSveMcGbx92PBZAYJSelcOfABbL97-xRjIJ-swo48D8JFey5v9eitAVrEk3LidHSYMxAb43k6',
    seats: [
      'sold', 'sold', 'empty', 'sold', 'sold', 'sold', 'empty', 'sold',
      'sold', 'sold', 'sold', 'holding', 'holding', 'sold', 'sold', 'sold',
      'sold', 'sold', 'sold', 'sold', 'sold', 'sold', 'sold', 'sold',
      'empty', 'sold', 'sold', 'sold', 'sold', 'sold', 'holding', 'empty',
      'empty', 'sold', 'sold', 'sold', 'sold', 'sold', 'sold', 'empty',
    ],
  },
  {
    id: 2,
    filterKey: 'vip',
    roomName: 'Phòng chiếu 02 — VIP Gold',
    showtimeLabel: 'Hôm nay • 20:15',
    movieTitle: 'Mai (T18)',
    durationLabel: '131 phút',
    posterUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrCgTkQUoYixisTY97u9bKbuwis8Yvi6NbBaaolsUJIEv2R5YfRcD4jhRcHvJt9zk-gN_VWN8F4u6mv09RdTZOXabEYpkmHrtDYK2UBJnlPxnuhm5VoI2rDPQacVduLvbgShTtpsKB1uAyIdgwWxHEIskBKQordvTkwy9YpaVMsQ5MuEr7CNOWaRh6ltsBW6RBXwtXwP9b1BETqo-ddsYu3WmD3CNIQ_AL3klfpZiM7uriH7Ew',
    seats: [
      'empty', 'sold', 'sold', 'sold', 'sold', 'sold', 'sold', 'empty',
      'sold', 'sold', 'holding', 'holding', 'sold', 'sold', 'sold', 'sold',
      'sold', 'sold', 'sold', 'sold', 'sold', 'holding', 'sold', 'empty',
      'empty', 'empty', 'sold', 'sold', 'sold', 'sold', 'empty', 'empty',
      'empty', 'sold', 'sold', 'empty', 'empty', 'sold', 'sold', 'empty',
    ],
  },
  {
    id: 3,
    filterKey: 'low',
    roomName: 'Phòng chiếu 04 — 2D Standard',
    showtimeLabel: 'Hôm nay • 21:45',
    movieTitle: 'Đào, Phở và Piano',
    durationLabel: '100 phút',
    posterUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrCgm2o29qSzM82qZDhJ6q52dQQXn4OMeaVXEt89hoGJuxtMSLwBwuiTodiInWD0ugGb5xQYPkwfDkroDQ4kJ9R88QsiKohE-Je2VcG-sKzS1UKWSLpl70tq5tUEqe5nr0D7oQ9heRig7EzR7hxOJWbDpz91Zogf_bg8BW89Z3C9ULOxtjMuIyQZ0_CxuY8QiHoGZk6YfJ9gCCii5R-tKV4PixIjY9J1JoqIX5YbhdP9EfiN5JiZDC6z',
    seats: [
      'empty', 'empty', 'empty', 'sold', 'sold', 'empty', 'empty', 'empty',
      'empty', 'empty', 'sold', 'sold', 'holding', 'sold', 'empty', 'empty',
      'empty', 'sold', 'sold', 'sold', 'sold', 'empty', 'empty', 'empty',
      'empty', 'empty', 'empty', 'holding', 'empty', 'empty', 'empty', 'empty',
      'empty', 'empty', 'empty', 'empty', 'empty', 'empty', 'empty', 'empty',
    ],
  },
  {
    id: 4,
    filterKey: 'closed',
    roomName: 'Phòng chiếu 05 — Bảo trì',
    showtimeLabel: 'Hôm nay • Đã đóng',
    movieTitle: 'Chưa có suất chiếu',
    durationLabel: '0 phút',
    posterUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrAQ-az6xnNczmXc0JtktWOdAX7UH4aV5LFtuDgGLQ-yUjJDo4my33z8ObkjQ6StDfOw0tnrB2yvujNeoLwDoZonwrCEV1SjBtjqO2jOkOevo0ci8zxsh4gg5i-JP0r_wUTQxWOU9ss9-1DZZPcQFN5D3867WtFfBBfjnj3LhxfdCDyMSveMcGbx92PBZAYJSelcOfABbL97-xRjIJ-swo48D8JFey5v9eitAVrEk3LidHSYMxAb43k6',
    seats: Array<SeatStatus>(40).fill('empty'),
  },
];

export const BESTSELLER_MOVIE = {
  period: 'Tháng 12',
  title: 'Mai (T18)',
  meta: 'Tâm lý, Tình cảm • 131 phút',
  ticketsSold: '4.820 vé',
  revenue: '482,0 tr ₫',
  posterUrl:
    'https://lh3.googleusercontent.com/aida/ALJJyrCgTkQUoYixisTY97u9bKbuwis8Yvi6NbBaaolsUJIEv2R5YfRcD4jhRcHvJt9zk-gN_VWN8F4u6mv09RdTZOXabEYpkmHrtDYK2UBJnlPxnuhm5VoI2rDPQacVduLvbgShTtpsKB1uAyIdgwWxHEIskBKQordvTkwy9YpaVMsQ5MuEr7CNOWaRh6ltsBW6RBXwtXwP9b1BETqo-ddsYu3WmD3CNIQ_AL3klfpZiM7uriH7Ew',
};

export const TICKET_SOURCE_SUMMARY = {
  period: 'Tuần này',
  totalTickets: '18.420',
  onlineText: '14.120 (76%)',
  counterText: '4.300 (24%)',
  strokeDasharray: 289,
  strokeDashoffset: 72,
};
