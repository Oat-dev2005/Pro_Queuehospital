import { CommonModule } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { Queue, QueueService } from '../../services/queue.service';
import { Subject, takeUntil, interval, startWith } from 'rxjs';

@Component({
  selector: 'app-patient-queue',
  imports: [CommonModule],
  templateUrl: './patient-queue.html',
  styleUrl: './patient-queue.scss',
})
export class PatientQueue implements OnDestroy {
  queue?: Queue;
  loading = true;
  errorMessage = '';

  // เวลาปัจจุบัน ใช้สำหรับคำนวณ Countdown
  t_now = Date.now();

  private readonly destroy$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private queueService: QueueService,
  ) {
    // อัปเดตเวลาทุก 1 วินาที
    interval(1000)
      .pipe(startWith(0), takeUntil(this.destroy$))
      .subscribe(() => {
        this.t_now = Date.now();
      });

    const id = this.route.snapshot.paramMap.get('id');

    if (!id) {
      this.loading = false;
      this.errorMessage = 'ไม่พบรหัสคิว กรุณาตรวจสอบ QR Code อีกครั้ง';
      return;
    }

    this.queueService
      .getQueue(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.queue = data;
          this.loading = false;

          this.errorMessage = data
            ? ''
            : 'ไม่พบข้อมูลคิวนี้ หรือคิวอาจถูกยกเลิกแล้ว';
        },

        error: () => {
          this.loading = false;
          this.errorMessage = 'ไม่สามารถโหลดข้อมูลคิวได้ กรุณาลองใหม่อีกครั้ง';
        },
      });
  }

  // คำนวณเวลาที่เหลือแบบ Real-time
  getRemainingTime(queue: Queue): string {
    if (!queue.prepareUntil) return '--:--';

    const remaining = Math.max(
      0,
      Math.ceil((queue.prepareUntil.toMillis() - this.t_now) / 1000),
    );

    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;

    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  get statusClass(): string {
    switch (this.queue?.q_status) {
      case 'จัดเตรียมยาเสร็จสิ้น':
        return 'status-ready';

      case 'รับยาเรียบร้อย':
        return 'status-completed';

      default:
        return 'status-preparing';
    }
  }

  get statusDescription(): string {
    switch (this.queue?.q_status) {
      case 'จัดเตรียมยาเสร็จสิ้น':
        return 'ยาของคุณพร้อมแล้ว กรุณาติดต่อเจ้าหน้าที่เพื่อรับยา';

      case 'รับยาเรียบร้อย':
        return 'คุณรับยาเรียบร้อยแล้ว ขอบคุณที่ใช้บริการ';

      default:
        return 'เจ้าหน้าที่กำลังจัดเตรียมยา กรุณารอสักครู่';
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
