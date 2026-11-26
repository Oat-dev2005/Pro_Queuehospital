import { Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  Observable,
  combineLatest,
  map,
  interval,
  startWith,
  takeUntil,
  Subject,
  tap,
} from 'rxjs';

import { Header } from '../../components/header/header';

import { Queue, QueueService } from '../../services/queue.service';

import { PrescriptService } from '../../services/prescript.service';

import { PatientService } from '../../services/patient.service';

import { MatDialog } from '@angular/material/dialog';
import { QrDialogal } from '../qr-dialogal/qr-dialogal';

import QRCode from 'qrcode';

interface QueueCard {
  queue: Queue;
  patientName: string;
  medicine: string;
  doctorName: string;
}

@Component({
  selector: 'app-queue',
  imports: [CommonModule, Header],
  templateUrl: './queue.html',
  styleUrl: './queue.scss',
})
export class QueuePage implements OnDestroy {
  queues$!: Observable<QueueCard[]>;
  queuesSnapshot: Queue[] = [];
  t_now = Date.now();

  private destroy$ = new Subject<void>();
  private processingExpired = new Set<string>();

  constructor(
    private queueService: QueueService,
    private prescriptService: PrescriptService,
    private patientService: PatientService,
    private dialog: MatDialog,
  ) {
    interval(1000)
      .pipe(startWith(0), takeUntil(this.destroy$))
      .subscribe(() => {
        this.t_now = Date.now();
        this.checkExpiredQueues();
      });
    this.queues$ = combineLatest([
      this.queueService.getQueues(),
      this.prescriptService.getPrescriptions(),
      this.patientService.getPatients(),
    ]).pipe(
      map(([queues, prescriptions, patients]) => {
        return queues
          .filter((queue) => queue.q_status !== 'รับยาเรียบร้อย')
          .map((queue) => {
            const prescription = prescriptions.find(
              (p) => p.prescriptionId === queue.prescriptionId,
            );

            const patient = patients.find((p) => p.id === queue.patientId);

            return {
              queue,
              patientName: patient?.name ?? 'ไม่พบข้อมูลผู้ป่วย',
              medicine: prescription?.med_list ?? 'ไม่พบข้อมูลยา',
              doctorName: prescription?.doctor_name ?? '-',
            };
          });
      }),
      tap((items) => {
        this.queuesSnapshot = items.map((item) => item.queue);
      }),
    );
  }
  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // แสดง QR Code ของคิว
  async showQR(queue: Queue) {
    if (!queue.id) {
      alert('ไม่พบรหัสคิว');
      return;
    }

    try {
      const queueUrl = `${window.location.origin}/queue/${queue.id}`;

      const qrImage = await QRCode.toDataURL(queueUrl);

      this.dialog.open(QrDialogal, {
        width: '400px',
        data: {
          qrImage,
          queueNumber: queue.q_order,
          status: queue.q_status,
        },
      });
    } catch (error) {
      console.error('ไม่สามารถสร้าง QR Code ได้:', error);

      alert('ไม่สามารถสร้าง QR Code ได้');
    }
  }

  checkExpiredQueues() {
    this.queuesSnapshot.forEach((queue) => {
      if (
        !queue.id ||
        queue.q_status !== 'กำลังจัดเตรียมยา' ||
        !queue.prepareUntil
      ) {
        return;
      }

      if (
        queue.prepareUntil.toMillis() <= this.t_now &&
        !this.processingExpired.has(queue.id)
      ) {
        this.processingExpired.add(queue.id);

        this.queueService.confirmPreparing(queue.id).catch((error) => {
          console.error(error);
          if (queue.id) {
            this.processingExpired.delete(queue.id);
          }
        });
      }
    });
  }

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

  finishPrepar(queue: Queue) {
    if (!queue.id) return;

    this.queueService.confirmPreparing(queue.id);
  }

  addPrepare_med(queue: Queue) {
    this.queueService.extendPrepareTime(queue);
  }

  finishReceiving(queue: Queue) {
    if (!queue.id) return;

    this.queueService
      .updateQueue(queue.id, {
        q_status: 'รับยาเรียบร้อย',
      })
      .catch((error) => {
        console.error('ไม่สามารถอัปเดตสถานะคิวได้:', error);
      });
  }
}
