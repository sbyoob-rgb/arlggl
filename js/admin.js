// 직원 명단 관리 (관리자 PIN 4183 모달)

const Admin = {
  modalEl: null,
  staffListEl: null,
  nameInputEl: null,

  init() {
    this.modalEl = document.getElementById('adminModal');
    this.staffListEl = document.getElementById('adminStaffList');
    this.nameInputEl = document.getElementById('adminStaffNameInput');

    document.getElementById('adminAddStaffBtn')?.addEventListener('click', () => this.handleAddStaff());
    document.getElementById('adminCloseBtn')?.addEventListener('click', () => this.close());
    this.nameInputEl?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.handleAddStaff();
    });
  },

  async open() {
    if (!Auth.isAdminAuthenticated()) {
      // 관리자 PIN 확인
      const pin = prompt('관리자 PIN 번호를 입력하세요 (4자리):');
      if (!pin) return;
      const res = await Auth.authenticate(pin);
      if (!res.success || res.role !== 'admin') {
        alert('관리자 PIN 번호가 일치하지 않습니다.');
        return;
      }
    }

    this.modalEl.classList.remove('hidden');
    await this.loadStaffList();
  },

  close() {
    this.modalEl.classList.add('hidden');
    // 입차 등록 화면의 담당자 드롭다운 갱신
    if (window.App && typeof window.App.loadStaffDropdown === 'function') {
      window.App.loadStaffDropdown();
    }
  },

  async loadStaffList() {
    this.staffListEl.innerHTML = '<div class="text-center py-6 text-slate-400">직원 목록을 불러오는 중...</div>';
    try {
      const staffList = await Api.getStaff(true); // 전체 직원 (비활성 포함)
      if (!staffList || staffList.length === 0) {
        this.staffListEl.innerHTML = '<div class="text-center py-6 text-slate-400">등록된 직원이 없습니다. 위에서 직원을 추가하세요.</div>';
        return;
      }

      this.staffListEl.innerHTML = staffList.map(s => `
        <div class="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-xl mb-2.5 transition-all ${s.is_active ? 'border-l-4 border-l-blue-600' : 'opacity-60 bg-gray-100'}">
          <div class="flex items-center gap-2.5">
            <span class="font-bold text-base text-slate-800">${s.name}</span>
            <span class="text-xs px-2 py-0.5 rounded-full font-bold ${s.is_active ? 'bg-blue-100 text-blue-800' : 'bg-gray-200 text-gray-600'}">
              ${s.is_active ? '활성' : '비활성'}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            ${s.is_active ? `
              <button onclick="Admin.toggleStaff(${s.id}, false)" class="text-xs font-bold px-2.5 py-1.5 bg-amber-50 text-amber-700 border border-amber-300 rounded-lg hover:bg-amber-100 active:scale-95">
                비활성화
              </button>
            ` : `
              <button onclick="Admin.toggleStaff(${s.id}, true)" class="text-xs font-bold px-2.5 py-1.5 bg-blue-50 text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-100 active:scale-95">
                재활성화
              </button>
            `}
            <button onclick="Admin.deleteStaff(${s.id}, '${s.name.replace(/'/g, "\\'")}')" class="text-xs font-bold px-2.5 py-1.5 bg-red-50 text-red-700 border border-red-300 rounded-lg hover:bg-red-100 active:scale-95">
              삭제
            </button>
          </div>
        </div>
      `).join('');
    } catch (e) {
      this.staffListEl.innerHTML = `<div class="text-center py-6 text-red-500 font-bold">오류: ${e.message}</div>`;
    }
  },

  async handleAddStaff() {
    const name = (this.nameInputEl.value || '').trim();
    if (!name) {
      alert('직원 이름을 입력해주세요.');
      this.nameInputEl.focus();
      return;
    }

    try {
      const res = await Api.addStaff(name);
      this.nameInputEl.value = '';
      await this.loadStaffList();
    } catch (e) {
      alert('직원 추가 실패: ' + e.message);
    }
  },

  async toggleStaff(id, activate) {
    const actionName = activate ? '활성화' : '비활성화';
    if (!confirm(`이 직원을 ${actionName}하시겠습니까?`)) return;

    try {
      await Api.updateStaffStatus(id, activate);
      await this.loadStaffList();
    } catch (e) {
      alert('상태 변경 실패: ' + e.message);
    }
  },

  async deleteStaff(id, name) {
    if (!confirm(`정말 '${name}' 직원을 완전히 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) return;

    try {
      await Api.deleteStaff(id);
      await this.loadStaffList();
    } catch (e) {
      alert('직원 삭제 실패: ' + e.message);
    }
  }
};

window.Admin = Admin;
