import { Injectable } from '@angular/core';
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import { environment } from '../../../environments/environment';

export interface SeatMapRealtimeEvent {
  suatChieuId: number;
  action: 'held' | 'released' | 'expired' | 'booked' | string;
  gheIds?: number[];
  tenGhes?: string[];
}

@Injectable({
  providedIn: 'root',
})
export class SeatRealtimeService {
  private connection: HubConnection | null = null;
  private activeShowtimeId: number | null = null;
  private updateHandler: ((event: SeatMapRealtimeEvent) => void) | null = null;

  private get hubUrl(): string {
    const base = environment.apiUrl.replace(/\/+$/, '');
    return `${base}/hubs/seat-map`;
  }

  get isConnected(): boolean {
    return this.connection?.state === HubConnectionState.Connected;
  }

  async connectToShowtime(
    suatChieuId: number,
    onUpdate: (event: SeatMapRealtimeEvent) => void
  ): Promise<boolean> {
    if (!suatChieuId || suatChieuId <= 0) return false;

    const previousShowtimeId = this.activeShowtimeId;
    this.activeShowtimeId = suatChieuId;
    this.updateHandler = onUpdate;

    if (!this.connection) {
      this.connection = new HubConnectionBuilder()
        .withUrl(this.hubUrl)
        .withAutomaticReconnect([0, 2000, 5000, 10000])
        .configureLogging(LogLevel.Warning)
        .build();

      this.connection.on('SeatMapUpdated', (payload: SeatMapRealtimeEvent) => {
        if (
          this.updateHandler &&
          this.activeShowtimeId &&
          payload?.suatChieuId === this.activeShowtimeId
        ) {
          this.updateHandler(payload);
        }
      });

      this.connection.onreconnected(() => {
        if (this.activeShowtimeId && this.connection?.state === HubConnectionState.Connected) {
          void this.connection.invoke('JoinShowtime', this.activeShowtimeId).catch(() => {});
        }
      });
    }

    try {
      if (this.connection.state === HubConnectionState.Disconnected) {
        await this.connection.start();
      }

      if (
        previousShowtimeId &&
        previousShowtimeId !== suatChieuId &&
        this.connection.state === HubConnectionState.Connected
      ) {
        await this.connection.invoke('LeaveShowtime', previousShowtimeId).catch(() => {});
      }

      if (this.connection.state === HubConnectionState.Connected) {
        await this.connection.invoke('JoinShowtime', suatChieuId);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async disconnect(): Promise<void> {
    const showtimeId = this.activeShowtimeId;
    this.activeShowtimeId = null;
    this.updateHandler = null;

    if (!this.connection) return;

    try {
      if (showtimeId && this.connection.state === HubConnectionState.Connected) {
        await this.connection.invoke('LeaveShowtime', showtimeId).catch(() => {});
      }
      if (this.connection.state !== HubConnectionState.Disconnected) {
        await this.connection.stop();
      }
    } catch {
      // Ignore disconnect errors on teardown
    }
  }
}
