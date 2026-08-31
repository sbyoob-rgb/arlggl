// IndexedDB 기반 오프라인 큐 및 캐시 관리

const DB_NAME = 'arlggl_db';
const DB_VERSION = 1;

class LocalStore {
  constructor() {
    this.db = null;
  }

  async init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        
        // 1. 오프라인 큐 (전송 대기/실패 항목)
        if (!db.objectStoreNames.contains('offline_queue')) {
          const queueStore = db.createObjectStore('offline_queue', { keyPath: 'client_id' });
          queueStore.createIndex('status', 'status', { unique: false });
          queueStore.createIndex('created_at', 'created_at', { unique: false });
        }

        // 2. 최근 등록 차량 목록 (최대 20건 캐시)
        if (!db.objectStoreNames.contains('recent_plates')) {
          const plateStore = db.createObjectStore('recent_plates', { keyPath: 'plate_number' });
          plateStore.createIndex('updated_at', 'updated_at', { unique: false });
        }
      };

      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve();
      };

      request.onerror = (e) => {
        console.error('IndexedDB init error:', e);
        reject(e);
      };
    });
  }

  // 오프라인 큐에 항목 추가
  async addToQueue(item) {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('offline_queue', 'readwrite');
      const store = tx.objectStore('offline_queue');
      const record = {
        client_id: item.client_id || 'cq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        data: item,
        status: 'PENDING', // PENDING, SENDING, FAILED
        retry_count: 0,
        created_at: new Date().toISOString(),
        last_error: null
      };
      const req = store.put(record);
      req.onsuccess = () => resolve(record);
      req.onerror = () => reject(req.error);
    });
  }

  // 큐의 모든 대기/실패 항목 조회
  async getPendingQueue() {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('offline_queue', 'readonly');
      const store = tx.objectStore('offline_queue');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  // 큐 항목 상태 업데이트
  async updateQueueStatus(clientId, status, errorMsg = null) {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('offline_queue', 'readwrite');
      const store = tx.objectStore('offline_queue');
      const getReq = store.get(clientId);
      getReq.onsuccess = () => {
        const record = getReq.result;
        if (!record) return resolve(null);
        record.status = status;
        if (status === 'FAILED') {
          record.retry_count = (record.retry_count || 0) + 1;
          record.last_error = errorMsg;
        }
        store.put(record);
        resolve(record);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  }

  // 큐에서 완료된 항목 삭제
  async removeFromQueue(clientId) {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('offline_queue', 'readwrite');
      const store = tx.objectStore('offline_queue');
      const req = store.delete(clientId);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  // 최근 등록 차량 저장 (최대 5건 빠른 선택용)
  async saveRecentPlate(plateNumber, unit = '') {
    if (!this.db) await this.init();
    if (!plateNumber) return;
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('recent_plates', 'readwrite');
      const store = tx.objectStore('recent_plates');
      const record = {
        plate_number: plateNumber.replace(/\s/g, ''),
        unit: unit,
        updated_at: new Date().toISOString()
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // 최근 등록 차량 목록 가져오기 (최대 5건)
  async getRecentPlates(limit = 5) {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('recent_plates', 'readonly');
      const store = tx.objectStore('recent_plates');
      const req = store.getAll();
      req.onsuccess = () => {
        const results = req.result || [];
        // updated_at 기준 내림차순 정렬
        results.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
        resolve(results.slice(0, limit));
      };
      req.onerror = () => reject(req.error);
    });
  }
}

window.localStore = new LocalStore();
