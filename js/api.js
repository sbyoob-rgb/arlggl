// 백엔드 Worker API 통신 모듈

const API_BASE = '/api';

const Api = {
  // 1. 입차 등록 (단건 저장)
  async createEntry(entry) {
    const res = await fetch(`${API_BASE}/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '저장 실패');
    return data;
  },

  // 2. 입차 기록 삭제 (5초 이내 실행취소 등)
  async deleteEntry(id) {
    const res = await fetch(`${API_BASE}/entries?id=${id}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '삭제 실패');
    return data;
  },

  // 3. 입차 목록 조회
  async getEntries(params = {}) {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE}/entries?${query}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '조회 실패');
    return data;
  },

  // 4. 최근 3분 중복 차량 검사
  async checkDuplicate(plate) {
    try {
      const res = await fetch(`${API_BASE}/entries?checkDuplicate=1&plate=${encodeURIComponent(plate)}`);
      if (!res.ok) return { isDuplicate: false };
      return await res.json();
    } catch (e) {
      return { isDuplicate: false };
    }
  },

  // 5. 직원 목록 조회
  async getStaff(all = false) {
    const res = await fetch(`${API_BASE}/staff${all ? '?all=true' : ''}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '직원 목록 조회 실패');
    return data;
  },

  // 6. 직원 추가
  async addStaff(name) {
    const res = await fetch(`${API_BASE}/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '직원 추가 실패');
    return data;
  },

  // 7. 직원 활성/비활성 변경
  async updateStaffStatus(id, isActive) {
    const res = await fetch(`${API_BASE}/staff`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, is_active: isActive ? 1 : 0 })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '상태 변경 실패');
    return data;
  },

  // 8. 직원 삭제
  async deleteStaff(id) {
    const res = await fetch(`${API_BASE}/staff?id=${id}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '직원 삭제 실패');
    return data;
  },

  // 9. 동·호수 목록 조회
  async getDongHo() {
    try {
      const res = await fetch(`${API_BASE}/dongho`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) return data;
      }
    } catch (e) {
      console.warn('DB dongho fetch failed, using static fallback:', e);
    }
    // Fallback 정적 데이터
    try {
      const resStatic = await fetch('/dong_ho_data.json');
      if (resStatic.ok) return await resStatic.json();
    } catch (e) {}
    return [];
  },

  // 10. PIN 검증
  async verifyPin(pin) {
    const res = await fetch(`${API_BASE}/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin })
    });
    const data = await res.json();
    return data;
  }
};

window.Api = Api;
