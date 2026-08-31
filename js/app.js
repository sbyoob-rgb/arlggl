// ARLGGL 입차등록 메인 애플리케이션 로직 (Zero-Delay 초고속 낙관적 UI)

const App = {
  activeStaff: [],
  selectedDong: '',
  selectedNote: '방문',
  undoTimer: null,
  currentPendingEntry: null,

  async init() {
    // 1. PIN 인증 확인 (직원 4182 통과 여부)
    if (!Auth.isStaffAuthenticated()) {
      this.showPinModal();
    } else {
      await this.bootstrap();
    }

    this.bindEvents();
  },

  showPinModal() {
    const modal = document.getElementById('pinModal');
    modal.classList.remove('hidden');
    const pinInput = document.getElementById('pinInput');
    pinInput.value = '';
    pinInput.focus();
  },

  async handlePinSubmit() {
    const pinInput = document.getElementById('pinInput');
    const errorEl = document.getElementById('pinError');
    const pin = (pinInput.value || '').trim();

    if (!pin) {
      errorEl.textContent = '4자리 PIN 번호를 입력하세요.';
      errorEl.classList.remove('hidden');
      return;
    }

    const res = await Auth.authenticate(pin);
    if (res.success) {
      document.getElementById('pinModal').classList.add('hidden');
      errorEl.classList.add('hidden');
      if (res.role === 'admin') {
        await this.bootstrap();
        Admin.open();
      } else {
        await this.bootstrap();
      }
    } else {
      errorEl.textContent = res.error || 'PIN 번호가 일치하지 않습니다.';
      errorEl.classList.remove('hidden');
      pinInput.value = '';
      pinInput.focus();
    }
  },

  async bootstrap() {
    await window.localStore.init();
    await Promise.all([
      this.loadStaffDropdown(),
      this.loadRecentPlates()
    ]);

    this.renderDongChips();

    // 오프라인 큐 동기화 체크
    this.syncOfflineQueue();
    window.addEventListener('online', () => this.syncOfflineQueue());

    // 초기 포커스: 차량번호 입력창
    setTimeout(() => {
      document.getElementById('plateNumber')?.focus();
    }, 200);
  },

  // 1. 직원 명단 로드
  async loadStaffDropdown() {
    const selectEl = document.getElementById('staffSelect');
    try {
      this.activeStaff = await Api.getStaff(false);
      selectEl.innerHTML = '';

      if (this.activeStaff.length === 0) {
        selectEl.innerHTML = '<option value="관리사무소">관리사무소 (기본)</option>';
        return;
      }

      this.activeStaff.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.name;
        opt.textContent = s.name;
        selectEl.appendChild(opt);
      });

      const savedStaff = localStorage.getItem('arlggl_last_staff');
      if (savedStaff && this.activeStaff.some(s => s.name === savedStaff)) {
        selectEl.value = savedStaff;
      }
    } catch (e) {
      console.error('loadStaffDropdown error:', e);
      selectEl.innerHTML = '<option value="관리사무소">관리사무소 (기본)</option>';
    }
  },

  // 2. 동 칩 UI 렌더링 (201동, 202동, 203동, 204동, 상가, 관리사무소)
  renderDongChips() {
    const container = document.getElementById('dongChipGroup');
    const dongs = ['201동', '202동', '203동', '204동', '상가', '관리사무소'];
    container.innerHTML = dongs.map(d => `
      <button type="button" class="chip-btn ${this.selectedDong === d ? 'selected' : ''}" onclick="App.selectDong('${d}')">
        ${d}
      </button>
    `).join('');
  },

  // 동 선택 시 즉시 호수 입력창으로 포커스
  selectDong(dong) {
    this.selectedDong = dong;
    this.renderDongChips();

    const hoInput = document.getElementById('hoNumber');
    if (dong === '상가') {
      hoInput.placeholder = '매장명 또는 호수 (예: 편의점, 101)';
    } else if (dong === '관리사무소') {
      hoInput.placeholder = '부서/위치 (선택사항, 예: 관리실, 기계실)';
    } else {
      hoInput.placeholder = '호수 입력 (예: 1501)';
    }

    setTimeout(() => {
      hoInput.focus();
    }, 50);
  },

  // 3. 최근 등록 차량 목록 로드
  async loadRecentPlates() {
    const container = document.getElementById('recentPlatesList');
    try {
      const recents = await window.localStore.getRecentPlates(5);
      if (!recents || recents.length === 0) {
        container.innerHTML = '<span class="text-xs text-slate-400">최근 등록된 차량이 없습니다.</span>';
        return;
      }

      container.innerHTML = recents.map(r => `
        <button type="button" class="recent-plate-item" onclick="App.quickSelectPlate('${r.plate_number}', '${r.unit || ''}')">
          <span>🚗 ${r.plate_number}</span>
          ${r.unit ? `<span class="text-slate-400 text-[11px]">(${r.unit})</span>` : ''}
        </button>
      `).join('');
    } catch (e) {
      console.error('loadRecentPlates error:', e);
    }
  },

  quickSelectPlate(plateNumber, unit = '') {
    const plateInput = document.getElementById('plateNumber');
    plateInput.value = plateNumber.replace(/\s/g, '');

    if (unit) {
      const match = unit.match(/^(\S+동|상가|관리사무소)\s*(.*)$/);
      if (match) {
        this.selectDong(match[1]);
        const cleanHo = match[2].replace(/호$/, '');
        document.getElementById('hoNumber').value = cleanHo;
      }
    }
  },

  // 4. 방문 목적 칩 선택
  selectNote(note) {
    this.selectedNote = note;
    document.querySelectorAll('.note-chip').forEach(btn => {
      btn.classList.toggle('selected', btn.getAttribute('data-val') === note);
    });

    const customInputBox = document.getElementById('customNoteContainer');
    if (note === '기타') {
      customInputBox.classList.remove('hidden');
      document.getElementById('customNoteInput').focus();
    } else {
      customInputBox.classList.add('hidden');
      document.getElementById('customNoteInput').value = '';
    }
  },

  getNoteValue() {
    if (this.selectedNote === '기타') {
      return (document.getElementById('customNoteInput').value || '기타').trim().slice(0, 50);
    }
    return this.selectedNote;
  },

  // 5. ⚡ Zero-Delay 초고속 저장 (0.01초 즉시 반응)
  handleSubmit(e) {
    if (e) e.preventDefault();

    const staffSelect = document.getElementById('staffSelect');
    const staffName = staffSelect.value || '담당자미지정';
    const rawPlate = (document.getElementById('plateNumber').value || '').trim();
    const plateNumber = rawPlate.replace(/\s/g, '');
    const dong = this.selectedDong;
    const rawHo = (document.getElementById('hoNumber').value || '').trim();
    const note = this.getNoteValue();

    if (!plateNumber) {
      alert('차량번호를 입력해주세요.');
      document.getElementById('plateNumber').focus();
      return;
    }

    if (!dong) {
      alert('방문 동(또는 상가/관리사무소)을 선택해주세요.');
      return;
    }

    if (!rawHo && dong !== '관리사무소') {
      alert('방문 호수를 입력해주세요.');
      document.getElementById('hoNumber').focus();
      return;
    }

    let unit = '';
    if (dong === '상가') {
      unit = `상가 ${rawHo}`;
    } else if (dong === '관리사무소') {
      unit = rawHo ? `관리사무소 ${rawHo}` : '관리사무소';
    } else {
      const hoText = /^\d+$/.test(rawHo) ? `${rawHo}호` : rawHo;
      unit = `${dong} ${hoText}`;
    }

    // 담당자 LocalStorage에 영구 저장
    localStorage.setItem('arlggl_last_staff', staffName);

    const clientId = 'cq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const entryData = {
      plate_number: plateNumber,
      unit: unit,
      note: note,
      staff_name: staffName,
      client_id: clientId,
      isCancelled: false
    };

    this.currentPendingEntry = entryData;

    // ⚡ [핵심] 0.01초 즉시 반응: 햅틱 진동 + 완료 배너 팝업 + 폼 즉시 초기화
    if (navigator.vibrate) {
      try { navigator.vibrate(80); } catch (err) {}
    }

    // 1) 배너 즉시 표시
    this.showUndoBanner(entryData);

    // 2) 최근 차량 즉시 로컬 저장 및 목록 갱신
    window.localStore.saveRecentPlate(plateNumber, unit).then(() => {
      this.loadRecentPlates();
    });

    // 3) 폼 즉시 초기화 (다음 차량을 바로 입력할 수 있도록 커서 포커스!)
    this.resetForm();

    // 4) 🚀 백그라운드 비동기 전송 (사용자 대기 시간 0초)
    this.dispatchBackgroundSave(entryData);
  },

  // 백그라운드에서 조용히 저장 처리
  async dispatchBackgroundSave(entryData) {
    if (!navigator.onLine) {
      await window.localStore.addToQueue(entryData);
      return;
    }

    try {
      const res = await Api.createEntry(entryData);
      entryData.serverId = res.lastId;
      
      // 만약 사용자가 전송 도중 이미 '실행취소'를 눌렀다면 서버에서 바로 삭제
      if (entryData.isCancelled && res.lastId) {
        Api.deleteEntry(res.lastId).catch(() => {});
      }
    } catch (e) {
      console.warn('백그라운드 전송 실패 ➔ 오프라인 큐로 안전 전환:', e);
      if (!entryData.isCancelled) {
        await window.localStore.addToQueue(entryData);
        this.syncOfflineQueue();
      }
    }
  },

  // 6. 5초 실행취소 배너
  showUndoBanner(entryData) {
    const banner = document.getElementById('undoBanner');
    const infoEl = document.getElementById('undoInfo');
    const statusEl = document.getElementById('undoStatus');

    infoEl.innerHTML = `<strong>${entryData.plate_number}</strong> (${entryData.unit}) - ${entryData.note}`;
    statusEl.innerHTML = '<span class="text-emerald-400 font-bold">✓ 즉시 등록됨</span>';

    banner.classList.remove('hidden');

    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => {
      this.hideUndoBanner();
    }, 4500);
  },

  hideUndoBanner() {
    document.getElementById('undoBanner')?.classList.add('hidden');
    this.currentPendingEntry = null;
  },

  // 5초 이내 실행취소 클릭 시
  async handleUndo() {
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.hideUndoBanner();

    const entry = this.currentPendingEntry;
    if (entry) {
      entry.isCancelled = true;
      if (entry.serverId) {
        try {
          await Api.deleteEntry(entry.serverId);
        } catch (e) {}
      }
      if (entry.client_id) {
        window.localStore.removeFromQueue(entry.client_id).catch(() => {});
      }
    }

    alert('입차 등록이 취소(삭제)되었습니다.');
    document.getElementById('plateNumber')?.focus();
  },

  // 폼 초기화 (담당자는 유지, 차량번호에 바로 포커스)
  resetForm() {
    document.getElementById('plateNumber').value = '';
    this.selectedDong = '';
    document.getElementById('hoNumber').value = '';
    this.renderDongChips();
    this.selectNote('방문');

    // 차량번호에 즉시 포커스
    document.getElementById('plateNumber')?.focus();
  },

  // 7. 오프라인 큐 동기화
  async syncOfflineQueue() {
    if (!navigator.onLine) return;
    try {
      const queue = await window.localStore.getPendingQueue();
      if (!queue || queue.length === 0) {
        document.getElementById('failureAlertBanner')?.classList.add('hidden');
        return;
      }

      let failedCount = 0;
      for (const item of queue) {
        try {
          await window.localStore.updateQueueStatus(item.client_id, 'SENDING');
          await Api.createEntry(item.data);
          await window.localStore.removeFromQueue(item.client_id);
        } catch (err) {
          failedCount++;
          await window.localStore.updateQueueStatus(item.client_id, 'FAILED', err.message);
        }
      }

      const updatedQueue = await window.localStore.getPendingQueue();
      const persistentFailures = updatedQueue.filter(q => (q.retry_count || 0) >= 3);

      const banner = document.getElementById('failureAlertBanner');
      if (persistentFailures.length > 0) {
        document.getElementById('failureCountText').textContent = `⚠️ 전송 실패 ${persistentFailures.length}건 (터치하여 재전송)`;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    } catch (e) {
      console.error('syncOfflineQueue error:', e);
    }
  },

  // 이벤트 바인딩
  bindEvents() {
    document.getElementById('pinSubmitBtn')?.addEventListener('click', () => this.handlePinSubmit());
    document.getElementById('pinInput')?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.handlePinSubmit();
    });

    document.getElementById('adminBtn')?.addEventListener('click', () => Admin.open());
    document.getElementById('searchBtn')?.addEventListener('click', () => SearchModal.open());

    document.getElementById('hoNumber')?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        this.handleSubmit(e);
      }
    });

    document.querySelectorAll('.note-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectNote(btn.getAttribute('data-val'));
      });
    });

    document.getElementById('submitBtn')?.addEventListener('click', (e) => this.handleSubmit(e));
    document.getElementById('undoBtn')?.addEventListener('click', () => this.handleUndo());

    document.getElementById('failureAlertBanner')?.addEventListener('click', () => {
      alert('오프라인 대기 건을 재전송합니다.');
      this.syncOfflineQueue();
    });
  }
};

// 8. 조회 모달 관리
const SearchModal = {
  modalEl: null,
  listEl: null,

  init() {
    this.modalEl = document.getElementById('searchModal');
    this.listEl = document.getElementById('searchResultList');

    document.getElementById('searchCloseBtn')?.addEventListener('click', () => this.close());
    document.getElementById('searchExecBtn')?.addEventListener('click', () => this.execSearch());
    document.getElementById('searchQueryInput')?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.execSearch();
    });
  },

  async open() {
    this.modalEl.classList.remove('hidden');
    const today = new Date().toISOString().slice(0, 10);
    document.getElementById('searchDateInput').value = today;
    await this.execSearch();
  },

  close() {
    this.modalEl.classList.add('hidden');
  },

  async execSearch() {
    this.listEl.innerHTML = '<div class="text-center py-6 text-slate-400">데이터를 조회하는 중...</div>';
    const date = document.getElementById('searchDateInput').value;
    const search = (document.getElementById('searchQueryInput').value || '').trim();

    try {
      const params = {};
      if (date) {
        params.startDate = date;
        params.endDate = date;
      }
      if (search) params.search = search;

      const results = await Api.getEntries(params);
      if (!results || results.length === 0) {
        this.listEl.innerHTML = '<div class="text-center py-6 text-slate-400">조회된 입차 기록이 없습니다.</div>';
        return;
      }

      this.listEl.innerHTML = results.map(r => `
        <div class="p-3.5 bg-slate-50 border border-slate-200 rounded-xl mb-2.5">
          <div class="flex items-center justify-between mb-1.5">
            <span class="text-lg font-extrabold text-blue-700 tracking-wide">${r.plate_number}</span>
            <span class="text-xs font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md">${r.entry_time}</span>
          </div>
          <div class="flex items-center justify-between text-sm">
            <span class="font-bold text-slate-800">${r.unit}</span>
            <span class="text-slate-500">${r.note || '방문'} ${r.staff_name ? `(${r.staff_name})` : ''}</span>
          </div>
        </div>
      `).join('');
    } catch (e) {
      this.listEl.innerHTML = `<div class="text-center py-6 text-red-500 font-bold">오류: ${e.message}</div>`;
    }
  }
};

window.App = App;
window.SearchModal = SearchModal;

document.addEventListener('DOMContentLoaded', () => {
  Admin.init();
  SearchModal.init();
  App.init();
});
