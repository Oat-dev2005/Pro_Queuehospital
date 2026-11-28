import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  getMessaging,
  getToken,
  onMessage,
  isSupported,
  MessagePayload,
} from 'firebase/messaging';
import { getApp } from 'firebase/app';
import { firstValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class PushNotificationService {
  // เปลี่ยนเป็น URL ของ Backend ที่ Deploy จริง
  private readonly apiUrl = 'http://localhost:3000';

  // นำ Public VAPID Key จาก Firebase Console มาใส่
  private readonly vapidKey = 'YOUR_PUBLIC_VAPID_KEY';

  constructor(private http: HttpClient) {}

  // ขออนุญาตและลงทะเบียนอุปกรณ์
  async enableNotifications(queueId: string): Promise<void> {
    console.log('[FCM] enableNotifications() called');
    if (!queueId) {
      throw new Error('ไม่พบรหัสคิว');
    }
    console.log('[FCM] Queue ID:', queueId);
    console.log('[FCM] Secure Context:', window.isSecureContext);
    console.log('[FCM] Notification:', 'Notification' in window);
    console.log('[FCM] Service Worker:', 'serviceWorker' in navigator);

    if (!('Notification' in window)) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับ Notification');
    }

    if (!('serviceWorker' in navigator)) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับ Service Worker');
    }
    // ขอ Permission จากผู้ใช้
    const permission = await Notification.requestPermission();

    if (permission !== 'granted') {
      throw new Error('ผู้ใช้ไม่อนุญาตให้ส่งการแจ้งเตือน');
    }

    const supported = await isSupported();
    console.log('[FCM] Supported:', supported);

    if (!supported) {
      throw new Error('อุปกรณ์นี้ไม่รองรับ Firebase Messaging');
    }
    console.log('[FCM] Permission:', permission);
    // ลงทะเบียน Service Worker
    const registration = await navigator.serviceWorker.register(
      '/firebase-messaging-sw.js',
    );

    // รอ Service Worker พร้อมใช้งาน
    await navigator.serviceWorker.ready;

    // สร้าง Messaging Instance
    const messaging = getMessaging(getApp());

    // ขอ FCM Token
    const token = await getToken(messaging, {
      vapidKey: this.vapidKey,
      serviceWorkerRegistration: registration,
    });

    console.log('========== FCM TOKEN ==========');
    console.log(token);
    console.log('===============================');

    if (!token) {
      throw new Error('ไม่สามารถสร้าง FCM Token ได้');
    }

    // ส่ง Token ไป Backend
    await firstValueFrom(
      this.http.post(`${this.apiUrl}/api/queue-notifications/register`, {
        queueId,
        token,
      }),
    );
  }

  // รับข้อความเมื่อผู้ป่วยเปิดหน้าเว็บอยู่
  async listenForeground(
    callback: (payload: MessagePayload) => void,
  ): Promise<() => void> {
    const supported = await isSupported();

    if (!supported) {
      return () => {};
    }

    const messaging = getMessaging(getApp());

    return onMessage(messaging, callback);
  }

  // ยกเลิกการลงทะเบียนอุปกรณ์กับคิวนี้
  async unregister(queueId: string): Promise<void> {
    const messaging = getMessaging(getApp());

    const token = await getToken(messaging, {
      vapidKey: this.vapidKey,
    });

    if (!token) return;

    await firstValueFrom(
      this.http.post(`${this.apiUrl}/api/queue-notifications/unregister`, {
        queueId,
        token,
      }),
    );
  }
}
