// ARLGGL 입차등록 메인 애플리케이션 로직

const App = {
  activeStaff: [],
  dongHoMaster: [],
  selectedDong: '',
  selectedHo: '',
  selectedNote: '방문',
  undoTimer: null,
  lastSavedEntryId: null,
  isDirectPlateMode: false,

  async init() {
    // 1. PIN 인증 확인 (직원 4182 통과 여부)
    if (!Auth.isStaffAuthenticated()) {
      this.showPinModal();
    } else {
      await this.bootstrap();
    }

    this.bindEvents();
  },

  // PIN 모달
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
        // 관리자 PIN 입력 시 바로 관리 화면 오픈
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

  // 앱 기본 데이터 로드
  async bootstrap() {
    await window.localStore.init();
    await Promise.all([
      this.loadStaffDropdown(),
      this.loadDongHoData(),
      this.loadRecentPlates()
    ]);

    // 오프라인 큐 동기화 체크
    this.syncOfflineQueue();
    window.addEventListener('online', () => this.syncOfflineQueue());

    // 초기 포커스: 차량번호 첫 번째 칸
    setTimeout(() => {
      document.getElementById('platePrefix')?.focus();
    }, 300);
  },

  // 1. 직원 명단 로드
  async loadStaffDropdown() {
    const selectEl = document.getElementById('staffSelect');
    try {
      this.activeStaff = await Api.getStaff(false); // 활성 직원만
      selectEl.innerHTML = '';

      if (this.activeStaff.length === 0) {
        selectEl.innerHTML = '<option value="">등록된 직원 없음 (관리자 문의)</option>';
        return;
      }

      this.activeStaff.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.name;
        opt.textContent = s.name;
        selectEl.appendChild(opt);
      });

      // 직전 선택값 LocalStorage에서 복구
      const savedStaff = localStorage.getItem('arlggl_last_staff');
      if (savedStaff && this.activeStaff.some(s => s.name === savedStaff)) {
        selectEl.value = savedStaff;
      }
    } catch (e) {
      console.error('loadStaffDropdown error:', e);
      selectEl.innerHTML = '<option value="관리사무소">관리사무소 (기본)</option>';
    }
  },

  // 2. 동·호수 Master 로드
  async loadDongHoData() {
    try {
      this.dongHoMaster = await Api.getDongHo();
      this.renderDongChips();
    } catch (e) {
      console.error('loadDongHoData error:', e);
    }
  },

  // 3. 동 칩 UI 렌더링 (201동 ~ 204동)
  renderDongChips() {
    const container = document.getElementById('dongChipGroup');
    const dongs = ['201동', '202동', '203동', '204동'];
    container.innerHTML = dongs.map(d => `
      <button type="button" class="chip-btn ${this.selectedDong === d ? 'selected' : ''}" onclick="App.selectDong('${d}')">
        ${d}
      </button>
    `).join('');
  },

  // 동 선택 시 동작
  selectDong(dong) {
    this.selectedDong = dong;
    this.renderDongChips();
    document.getElementById('dongSearchInput').value = dong;
    this.selectedHo = '';
    document.getElementById('hoSearchInput').value = '';
    this.renderHoChips();

    // 자동 포커스 체인: 호수 검색 인풋으로 즉시 이동
    setTimeout(() => {
      const hoInput = document.getElementById('hoSearchInput');
      hoInput.focus();
      this.filterHoList('');
    }, 50);
  },

  // 호수 칩 및 추천 목록 렌더링
  renderHoChips(filterText = '') {
    const container = document.getElementById('hoChipGroup');
    if (!this.selectedDong) {
      container.innerHTML = '<span class="text-xs text-slate-400">동을 먼저 선택하세요.</span>';
      return;
    }

    const dongUnits = this.dongHoMaster
      .filter(item => `${item.dong}`.replace('동', '') === this.selectedDong.replace('동', ''))
      .map(item => `${item.ho}`.includes('호') ? item.ho : `${item.ho}호`);

    let filtered = dongUnits;
    if (filterText) {
      filtered = dongUnits.filter(h => h.includes(filterText));
    }

    // 최대 12개 칩 노출
    const displayList = filtered.slice(0, 12);

    if (displayList.length === 0) {
      container.innerHTML = '<span class="text-xs text-slate-400">일치하는 호수가 없습니다.</span>';
      return;
    }

    container.innerHTML = displayList.map(h => `
      <button type="button" class="chip-btn ${this.selectedHo === h ? 'selected' : ''}" onclick="App.selectHo('${h}')">
        ${h}
      </button>
    `).join('');
  },

  selectHo(ho) {
    this.selectedHo = ho;
    document.getElementById('hoSearchInput').value = ho;
    this.renderHoChips();

    // 자동 포커스 체인: 비고 영역 또는 등록 버튼으로
    const submitBtn = document.getElementById('submitBtn');
    submitBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },

  // 호수 검색 필터
  filterHoList(text) {
    this.renderHoChips(text);
  },

  // 4. 최근 등록 차량 목록 로드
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

  // 최근 차량 원터치 자동 채우기
  quickSelectPlate(plateNumber, unit = '') {
    this.setPlateValue(plateNumber);

    if (unit) {
      const match = unit.match(/(\d+동)\s*(\d+호)/);
      if (match) {
        this.selectDong(match[1]);
        this.selectHo(match[2]);
      }
    }
  },

  // 차량번호 세그먼트에 값 파싱 주입
  setPlateValue(plate) {
    const clean = plate.replace(/\s/g, '');
    const prefixInput = document.getElementById('platePrefix');
    const middleInput = document.getElementById('plateMiddle');
    const suffixInput = document.getElementById('plateSuffix');
    const directInput = document.getElementById('plateDirect');

    directInput.value = clean;

    // 정규식 분리: 예 123가4567 또는 12가3456
    const match = clean.match(/^(\d{2,3})([가-힣])(\d{4})$/);
    if (match) {
      prefixInput.value = match[1];
      middleInput.value = match[2];
      suffixInput.value = match[3];
    } else {
      // 분할 불가능 번호는 직접 입력 모드로 전환
      this.toggleDirectPlateMode(true);
      directInput.value = clean;
    }
  },

  // 전체 차량번호 가져오기
  getPlateValue() {
    if (this.isDirectPlateMode) {
      return (document.getElementById('plateDirect').value || '').trim();
    }
    const prefix = (document.getElementById('platePrefix').value || '').trim();
    const middle = (document.getElementById('plateMiddle').value || '').trim();
    const suffix = (document.getElementById('plateSuffix').value || '').trim();
    return `${prefix}${middle}${suffix}`.replace(/\s/g, '');
  },

  // 직접 입력 모드 토글
  toggleDirectPlateMode(forceDirect = null) {
    this.isDirectPlateMode = forceDirect !== null ? forceDirect : !this.isDirectPlateMode;
    const segContainer = document.getElementById('plateSegmentedContainer');
    const directContainer = document.getElementById('plateDirectContainer');
    const toggleBtn = document.getElementById('toggleDirectPlateBtn');

    if (this.isDirectPlateMode) {
      segContainer.classList.add('hidden');
      directContainer.classList.remove('hidden');
      toggleBtn.textContent = '분할 키패드로 전환';
      document.getElementById('plateDirect').focus();
    } else {
      directContainer.classList.add('hidden');
      segContainer.classList.remove('hidden');
      toggleBtn.textContent = '직접 입력';
      document.getElementById('platePrefix').focus();
    }
  },

  // 5. 방문 목적 칩 선택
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

  // 6. 폼 검증 및 등록 처리
  async handleSubmit(e) {
    if (e) e.preventDefault();

    const staffSelect = document.getElementById('staffSelect');
    const staffName = staffSelect.value || '담당자미지정';
    const plateNumber = this.getPlateValue();
    const dong = this.selectedDong;
    const ho = this.selectedHo || (document.getElementById('hoSearchInput').value || '').trim();
    const note = this.getNoteValue();

    if (!plateNumber) {
      alert('차량번호를 입력해주세요.');
      if (this.isDirectPlateMode) document.getElementById('plateDirect').focus();
      else document.getElementById('platePrefix').focus();
      return;
    }

    if (!dong) {
      alert('방문 동을 선택해주세요.');
      document.getElementById('dongSearchInput').focus();
      return;
    }

    if (!ho) {
      alert('방문 호수를 선택해주세요.');
      document.getElementById('hoSearchInput').focus();
      return;
    }

    const unit = `${dong} ${ho.includes('호') ? ho : ho + '호'}`;

    // 담당자 LocalStorage에 저장 (영구 유지)
    localStorage.setItem('arlggl_last_staff', staffName);

    // 3분 이내 동일 차량 중복 검사 (비동기 확인)
    const dupCheck = await Api.checkDuplicate(plateNumber);
    if (dupCheck && dupCheck.isDuplicate) {
      const confirmRegister = confirm(`[중복 경고]\n차량번호 ${plateNumber}은(는) 약 ${dupCheck.duplicateEntry?.entry_time || '최근'}에 이미 등록되었습니다.\n\n그래도 다시 등록하시겠습니까?`);
      if (!confirmRegister) return;
    }

    // 진동 피드백
    if (navigator.vibrate) {
      try { navigator.vibrate(100); } catch (e) {}
    }

    const entryData = {
      plate_number: plateNumber,
      unit: unit,
      note: note,
      staff_name: staffName,
      client_id: 'cq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    };

    // 최근 차량 로컬 저장
    await window.localStore.saveRecentPlate(plateNumber, unit);
    this.loadRecentPlates();

    // 즉시 등록 실행
    await this.processSave(entryData);
  },

  async processSave(entryData) {
    let savedId = null;
    let isOffline = !navigator.onLine;

    if (!isOffline) {
      try {
        const res = await Api.createEntry(entryData);
        savedId = res.lastId;
        this.showUndoBanner(entryData, savedId, true);
      } catch (e) {
        console.warn('온라인 전송 실패, 오프라인 큐로 전환:', e);
        await window.localStore.addToQueue(entryData);
        this.showUndoBanner(entryData, null, false);
        this.syncOfflineQueue();
      }
    } else {
      // 오프라인 상태
      await window.localStore.addToQueue(entryData);
      this.showUndoBanner(entryData, null, false);
    }

    // 5초 타이머 후 자동 초기화 시작
    this.scheduleAutoReset();
  },

  // 7. 등록 완료 및 5초 실행취소 배너
  showUndoBanner(entryData, savedId, isSent) {
    const banner = document.getElementById('undoBanner');
    const infoEl = document.getElementById('undoInfo');
    const statusEl = document.getElementById('undoStatus');

    this.lastSavedEntryId = savedId;

    infoEl.innerHTML = `<strong>${entryData.plate_number}</strong> (${entryData.unit}) - ${entryData.note}`;
    statusEl.innerHTML = isSent
      ? '<span class="text-emerald-400 font-bold">ARLGVM ✓ 등록 완료</span>'
      : '<span class="text-amber-400 font-bold">⏳ 전송 대기 (로컬 저장)</span>';

    banner.classList.remove('hidden');

    // 이전 타이머 클리어
    if (this.undoTimer) clearTimeout(this.undoTimer);
  },

  // 5초 후 자동 초기화
  scheduleAutoReset() {
    this.undoTimer = setTimeout(() => {
      this.hideUndoBanner();
      this.resetForm();
    }, 5000);
  },

  hideUndoBanner() {
    document.getElementById('undoBanner')?.classList.add('hidden');
  },

  // 5초 이내 실행취소 클릭 시
  async handleUndo() {
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.hideUndoBanner();

    if (this.lastSavedEntryId) {
      try {
        await Api.deleteEntry(this.lastSavedEntryId);
        alert('입차 등록이 취소(삭제)되었습니다.');
      } catch (e) {
        alert('취소 처리 중 오류: ' + e.message);
      }
    } else {
      alert('오프라인 대기 중인 등록이 취소되었습니다.');
    }

    this.resetForm();
  },

  // 입력 폼 초기화 (담당자는 유지)
  resetForm() {
    // 차량번호 초기화
    document.getElementById('platePrefix').value = '';
    document.getElementById('plateMiddle').value = '';
    document.getElementById('plateSuffix').value = '';
    document.getElementById('plateDirect').value = '';

    // 동·호수 초기화
    this.selectedDong = '';
    this.selectedHo = '';
    document.getElementById('dongSearchInput').value = '';
    document.getElementById('hoSearchInput').value = '';
    this.renderDongChips();
    this.renderHoChips();

    // 방문 목적: 기본값 '방문'으로 재선택
    this.selectNote('방문');

    // 첫 번째 입력칸에 자동 포커스
    if (this.isDirectPlateMode) {
      document.getElementById('plateDirect').focus();
    } else {
      document.getElementById('platePrefix').focus();
    }
  },

  // 8. 오프라인 큐 동기화 처리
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

      // 3회 이상 실패 항목이 있으면 배지 표시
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
    // PIN 모달
    document.getElementById('pinSubmitBtn')?.addEventListener('click', () => this.handlePinSubmit());
    document.getElementById('pinInput')?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.handlePinSubmit();
    });

    // 헤더 버튼
    document.getElementById('adminBtn')?.addEventListener('click', () => Admin.open());
    document.getElementById('searchBtn')?.addEventListener('click', () => SearchModal.open());

    // 직접 입력 토글
    document.getElementById('toggleDirectPlateBtn')?.addEventListener('click', () => this.toggleDirectPlateMode());

    // 분할 키패드 자동 포커스 체인
    const prefixInput = document.getElementById('platePrefix');
    const middleInput = document.getElementById('plateMiddle');
    const suffixInput = document.getElementById('plateSuffix');

    prefixInput?.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val.length >= 3) {
        middleInput.focus();
      }
    });

    middleInput?.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val.length >= 1) {
        suffixInput.focus();
      }
    });

    suffixInput?.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val.length >= 4) {
        // 동 선택 인풋으로 이동
        document.getElementById('dongSearchInput')?.focus();
      }
    });

    // 호수 검색 인풋 실시간 필터
    document.getElementById('hoSearchInput')?.addEventListener('input', (e) => {
      this.filterHoList(e.target.value.trim());
    });

    // 비고 칩 클릭
    document.querySelectorAll('.note-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectNote(btn.getAttribute('data-val'));
      });
    });

    // 저장 버튼 클릭
    document.getElementById('submitBtn')?.addEventListener('click', (e) => this.handleSubmit(e));

    // 실행취소 클릭
    document.getElementById('undoBtn')?.addEventListener('click', () => this.handleUndo());

    // 실패 배너 클릭 시 수동 재전송
    document.getElementById('failureAlertBanner')?.addEventListener('click', () => {
      alert('오프라인 대기 건을 재전송합니다.');
      this.syncOfflineQueue();
    });
  }
};

// 9. 조회 모달 관리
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
    // 오늘 날짜 기본 조회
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
