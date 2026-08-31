// PIN 인증 관리 (직원용 4182 / 관리자용 4183)

const Auth = {
  STAFF_AUTH_KEY: 'arlggl_staff_authenticated',
  ADMIN_AUTH_KEY: 'arlggl_admin_authenticated',

  isStaffAuthenticated() {
    return localStorage.getItem(this.STAFF_AUTH_KEY) === 'true';
  },

  isAdminAuthenticated() {
    return sessionStorage.getItem(this.ADMIN_AUTH_KEY) === 'true';
  },

  setStaffAuthenticated() {
    localStorage.setItem(this.STAFF_AUTH_KEY, 'true');
  },

  setAdminAuthenticated() {
    sessionStorage.setItem(this.ADMIN_AUTH_KEY, 'true');
  },

  logoutStaff() {
    localStorage.removeItem(this.STAFF_AUTH_KEY);
    window.location.reload();
  },

  logoutAdmin() {
    sessionStorage.removeItem(this.ADMIN_AUTH_KEY);
  },

  // PIN 검증 처리 (클라이언트 1차 + 서버 2차 확인)
  async authenticate(pinInput) {
    const pin = pinInput.trim();
    if (pin === '4182') {
      this.setStaffAuthenticated();
      return { success: true, role: 'staff' };
    } else if (pin === '4183') {
      this.setAdminAuthenticated();
      return { success: true, role: 'admin' };
    }

    // 서버 API 검증 fallback
    try {
      const res = await Api.verifyPin(pin);
      if (res.success) {
        if (res.role === 'admin') this.setAdminAuthenticated();
        if (res.role === 'staff') this.setStaffAuthenticated();
        return res;
      }
    } catch (e) {}

    return { success: false, error: 'PIN 번호가 올바르지 않습니다.' };
  }
};

window.Auth = Auth;
