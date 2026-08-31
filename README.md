# 🚗 아름마을LG 외부방문차량 간편 입차등록 앱 (ARLGGL)

아름마을LG아파트 관리사무소에서 주차차단기를 통과하는 외부 방문차량을 휴대폰으로 신속하게 등록하기 위한 모바일 HTML/PWA 앱입니다.
등록된 입차 데이터는 기존 시스템 **ARLGVM**(`arlgvm.pages.dev`)에 실시간으로 반영됩니다.

---

## 📌 주요 기능 및 특징

1. **초고속 모바일 차량 등록 UX**
   - **분할 키패드 (Segmented Input)**: `[숫자] [한글] [숫자]` 분할로 모바일 키보드 전환 없이 연속 입력
   - **자동 포커스 체인**: 차량번호 → 동 선택 → 호수 선택 → 저장까지 끊김 없는 포커스 흐름
   - **최근 차량 빠른 선택**: 포커스 시 오늘 등록된 최근 차량 최대 5건 노출, 1터치 자동 완성
   - **방문 목적 칩(Chip) UI**: 드롭다운 대신 가로 칩 버튼으로 1터치 선택 (기본값 '방문')
   - **하단 고정 등록 버튼 (Sticky Bottom)**: 스크롤 및 가상 키보드 활성화 시에도 언제나 화면 하단에 고정
   - **즉시 저장 + 5초 실행취소(Undo)**: 확인 팝업 없이 즉시 저장하며 5초간 실행취소 프로그레스 바 제공
   - **진동 피드백**: 등록 완료 시 100ms 햅틱 진동

2. **직원 및 관리자 분리 (PIN 인증)**
   - **직원용 PIN (4182)**: 입차 등록 화면 진입, 최초 1회 인증 후 브라우저 영구 저장 (재로그인 불필요)
   - **관리자 PIN (4183)**: 직원 명단 관리 화면 진입 (직원 추가 및 퇴사자 비활성화)
   - **담당자 영구 유지**: 마지막 선택한 담당자는 LocalStorage에 영구 저장되어 교대 전까지 유지

3. **안정성 및 오프라인 대응**
   - **3분 이내 동일 차량 중복 등록 경고 모달**
   - **IndexedDB 기반 오프라인 큐**: 네트워크 단절 시 자동 로컬 임시 저장 → 복구 시 자동 동기화
   - **전송 실패 배지**: 3회 이상 실패 시 상단 경고 배지 노출 및 수동 재전송 지원
   - **에러 메시지 개인정보 마스킹**: 로그 및 에러 메시지에 차량번호/호수 미노출

---

## 🛠️ 기술 스택 및 구조

- **Frontend**: HTML5, CSS3 (Tailwind CSS CDN + Mobile Optimized CSS), Vanilla JavaScript (ES6+)
- **Backend / API**: Cloudflare Pages Functions (TypeScript)
- **Database**: Cloudflare D1 (`vehicle-db`, ID: `e9dc2233-1c41-4bfb-a92a-779142e0d32b`)
- **PWA**: Service Worker (`service-worker.js`), Web App Manifest (`manifest.json`)

```text
arlggl/
│
├── index.html              # 메인 모바일 웹앱 마크업
├── manifest.json           # PWA 설정
├── service-worker.js       # 캐시 및 오프라인 지원
├── wrangler.toml           # Cloudflare Pages / D1 설정
├── dong_ho_data.json       # 482세대 동·호수 마스터 데이터
│
├── css/
│   └── style.css           # 모바일 최적화 스타일
│
├── js/
│   ├── storage.js          # IndexedDB 로컬 큐 및 캐시
│   ├── api.js              # 백엔드 Worker API 클라이언트
│   ├── auth.js             # PIN 인증 관리
│   ├── admin.js            # 관리자 직원 관리 로직
│   └── app.js              # 입차 등록 메인 UI 및 자동 포커스 체인
│
├── functions/api/
│   ├── entries.ts          # 입차 등록/조회/삭제 (CORS, KST 시간)
│   ├── staff.ts            # 직원 마스터 관리 (추가/비활성화)
│   ├── dongho.ts           # 동·호수 마스터 조회
│   └── auth.ts             # PIN 검증
│
└── migrations/
    └── 0001_init.sql       # D1 초기 마이그레이션 (482세대 데이터 포함)
```

---

## 🗄️ D1 데이터베이스 구조

### 1. `vehicle_entries` (기존 ARLGVM과 공유)
```sql
CREATE TABLE IF NOT EXISTS vehicle_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_date TEXT NOT NULL,
  entry_time TEXT NOT NULL,
  plate_number TEXT NOT NULL,
  unit TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  staff_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2. `staff` (신규 직원 마스터)
```sql
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 3. `dong_ho` (동·호수 482세대 마스터)
```sql
CREATE TABLE IF NOT EXISTS dong_ho (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dong TEXT NOT NULL,
  ho TEXT NOT NULL
);
```

---

## 🚀 배포 및 설정 방법

### Cloudflare Pages 배포
1. GitHub 저장소 `sbyoob-rgb/arlggl`과 Cloudflare Pages를 연결합니다.
2. Build Settings:
   - Framework preset: `None`
   - Build output directory: `.`
3. D1 데이터베이스 바인딩:
   - Variable name: `DB`
   - D1 database: `vehicle-db` (`e9dc2233-1c41-4bfb-a92a-779142e0d32b`)
4. 환경 변수 (Secrets):
   - `STAFF_PIN`: `4182`
   - `ADMIN_PIN`: `4183`
