import { Injectable } from '@angular/core';
// import { orderBy, limit } from '@angular/fire/firestore';

import {
  Firestore,
  collection,
  addDoc,
  collectionData,
  doc,
  docData,
  updateDoc,
  query,
  where,
  runTransaction,
  Timestamp,
  serverTimestamp,
} from '@angular/fire/firestore';

import { firstValueFrom, Observable } from 'rxjs';

export interface Queue {
  id?: string;
  patientId: string;
  prescriptionId: string;
  q_order: number;
  q_status: 'กำลังจัดเตรียมยา' | 'จัดเตรียมยาเสร็จสิ้น' | 'รับยาเรียบร้อย';
  counter?: string;
  service_date: Timestamp;
  prepare_med: number;
  prepareUntil: Timestamp;
}

@Injectable({
  providedIn: 'root',
})
export class QueueService {
  constructor(private firestore: Firestore) {}

  addQueue(queue: Queue) {
    const queueRef = collection(this.firestore, 'queue');

    return addDoc(queueRef, queue);
  }

  getQueues(): Observable<Queue[]> {
    const queueRef = collection(this.firestore, 'queue');

    return collectionData(queueRef, {
      idField: 'id',
    }) as Observable<Queue[]>;
  }

  getQueue(id: string): Observable<Queue> {
    const queueRef = doc(this.firestore, 'queue', id);

    return docData(queueRef, {
      idField: 'id',
    }) as Observable<Queue>;
  }

  updateQueue(id: string, queue: Partial<Queue>) {
    const queueRef = doc(this.firestore, 'queue', id);

    return updateDoc(queueRef, queue);
  }

  confirmPreparing(id: string) {
    return this.updateQueue(id, {
      q_status: 'จัดเตรียมยาเสร็จสิ้น',
    });
  }

  extendPrepareTime(queue: Queue) {
    if (!queue.id || queue.q_status !== 'กำลังจัดเตรียมยา') {
      return Promise.resolve();
    }

    const now = Date.now();
    const currentUntil = queue.prepareUntil?.toMillis() ?? now;

    // ถ้าเวลาหมดแล้ว ให้เริ่มนับจากเวลาปัจจุบัน
    const baseTime = Math.max(now, currentUntil);

    const extraMinutes = 5;
    const newUntil = Timestamp.fromMillis(baseTime + extraMinutes * 60 * 1000);

    return this.updateQueue(queue.id, {
      prepare_med: (queue.prepare_med ?? 5) + extraMinutes,
      prepareUntil: newUntil,
    });
  }

  // async createQueue(patientId: string, prescriptionId: string) {
  //   const order = await this.getNextQueueOrder();
  //   const prepare_med = 5;

  //   return this.addQueue({
  //     patientId,
  //     prescriptionId,
  //     q_order: order,
  //     q_status: 'กำลังจัดเตรียมยา',
  //     counter: '',
  //     service_date: Timestamp.now(),
  //     prepare_med,
  //     prepareUntil: Timestamp.fromMillis(Date.now() + prepare_med * 60 * 1000),
  //   });
  // }

  async createQueue(patientId: string, prescriptionId: string) {
    const serviceDate = Timestamp.now();

    // แปลงวันที่เป็น YYYY-MM-DD ตามเวลาไทย
    const dateId = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(serviceDate.toDate());

    const counterRef = doc(this.firestore, 'queue_counter', dateId);
    const prepare_med = 5;

    return runTransaction(this.firestore, async (transaction) => {
      const counterSnap = await transaction.get(counterRef);

      const lastQueue = counterSnap.exists()
        ? (counterSnap.data()['lastQueue'] ?? 0)
        : 0;

      const nextQueue = lastQueue + 1;
      const queueId = String(nextQueue).padStart(4, '0');
      // const queueRef = doc(
      //   collection(this.firestore, 'queue', `${dateId}_${queueId}`),
      // );
      const queueRef = doc(this.firestore, 'queue', `${dateId}_${queueId}`);

      // บันทึกเลขคิวล่าสุดของวันนั้น
      transaction.set(counterRef, {
        lastQueue: nextQueue,
        updatedAt: Timestamp.now(),
      });

      // สร้างคิวใหม่
      transaction.set(queueRef, {
        patientId,
        prescriptionId,
        q_order: nextQueue,
        q_status: 'กำลังจัดเตรียมยา',
        counter: '',
        service_date: serviceDate,
        prepare_med,
        prepareUntil: Timestamp.fromMillis(
          serviceDate.toMillis() + prepare_med * 60 * 1000,
        ),
      });

      return {
        id: queueRef.id,
        patientId,
        prescriptionId,
        q_order: nextQueue,
        q_status: 'กำลังจัดเตรียมยา',
        counter: '',
        service_date: serviceDate,
        prepare_med,
        prepareUntil: Timestamp.fromMillis(
          serviceDate.toMillis() + prepare_med * 60 * 1000,
        ),
      } as Queue;
    });
  }

  getQueueByPrescriptionId(prescriptionId: string): Observable<Queue[]> {
    const queueRef = collection(this.firestore, 'queue');

    const q = query(queueRef, where('prescriptionId', '==', prescriptionId));

    return collectionData(q, {
      idField: 'id',
    }) as Observable<Queue[]>;
  }

  // async getNextQueueOrder(): Promise<number> {
  //   const counterRef = doc(this.firestore, 'queue_counter', 'current');

  //   return runTransaction(this.firestore, async (transaction) => {
  //     const counterDoc = await transaction.get(counterRef);

  //     if (!counterDoc.exists()) {
  //       throw new Error('Queue Counter ไม่พบ');
  //     }

  //     const data = counterDoc.data();

  //     const nextQueue = (data['lastQueue'] ?? 0) + 1;

  //     transaction.update(counterRef, {
  //       lastQueue: nextQueue,
  //     });

  //     return nextQueue;
  //   });
  // }

  async getOrCreateQueue(
    patientId: string,
    prescriptionId: string,
  ): Promise<Queue> {
    let queues = await firstValueFrom(
      this.getQueueByPrescriptionId(prescriptionId),
    );

    if (queues.length === 0) {
      await this.createQueue(patientId, prescriptionId);

      queues = await firstValueFrom(
        this.getQueueByPrescriptionId(prescriptionId),
      );
    }

    return queues[0];
  }
}
