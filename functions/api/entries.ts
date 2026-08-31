interface Env {
  DB: D1Database;
  STAFF_PIN?: string;
  ADMIN_PIN?: string;
}

interface VehicleEntryInput {
  entry_date?: string;
  entry_time?: string;
  plate_number: string;
  unit: string;
  note?: string;
  staff_name?: string;
}

// 테이블 및 컬럼 안전 확인
async function ensureTables(db: D1Database) {
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS vehicle_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_date TEXT NOT NULL,
        entry_time TEXT NOT NULL,
        plate_number TEXT NOT NULL,
        unit TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        staff_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      )
    `).run();

    // 기존 vehicle_entries에 staff_name 컬럼이 없는 경우 안전하게 추가
    try {
      await db.prepare("ALTER TABLE vehicle_entries ADD COLUMN staff_name TEXT NOT NULL DEFAULT ''").run();
    } catch (e) {
      // 이미 컬럼이 존재하면 무시
    }
  } catch (e) {
    console.error('ensureTables failed:', e);
  }
}

// KST 날짜/시각 헬퍼
function getKSTDateTime(): { date: string; time: string; timestamp: string } {
  const now = new Date();
  // KST = UTC + 9시간
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  const kst = new Date(utc + (9 * 60 * 60 * 1000));
  
  const yyyy = kst.getFullYear();
  const mm = String(kst.getMonth() + 1).padStart(2, '0');
  const dd = String(kst.getDate()).padStart(2, '0');
  const hh = String(kst.getHours()).padStart(2, '0');
  const min = String(kst.getMinutes()).padStart(2, '0');
  const ss = String(kst.getSeconds()).padStart(2, '0');

  return {
    date: `${yyyy}-${mm}-${dd}`,
    time: `${hh}:${min}`,
    timestamp: `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+09:00`
  };
}

// OPTIONS /api/entries (CORS)
export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-PIN',
    },
  });
};

// GET /api/entries?startDate=...&endDate=...&search=...&recentMinutes=...&plate=...
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'D1 DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureTables(context.env.DB);

    const { searchParams } = new URL(context.request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const search = searchParams.get('search');
    const plate = searchParams.get('plate');
    const checkDuplicate = searchParams.get('checkDuplicate'); // 최근 3분 중복 체크용
    const limit = searchParams.get('limit');

    // 3분 이내 동일 차량 중복 검사
    if (checkDuplicate && plate) {
      const cleanPlate = plate.replace(/\s/g, '');
      const kst = getKSTDateTime();
      const stmt = context.env.DB.prepare(`
        SELECT id, entry_date, entry_time, plate_number, unit, created_at
        FROM vehicle_entries
        WHERE REPLACE(plate_number, ' ', '') = ?
          AND entry_date = ?
        ORDER BY id DESC LIMIT 1
      `).bind(cleanPlate, kst.date);
      
      const { results } = await stmt.all();
      let isDuplicate = false;
      let duplicateEntry = null;

      if (results && results.length > 0) {
        const lastEntry: any = results[0];
        // 시간 차이 계산 (단순 시분 비교 또는 created_at 비교)
        const [lastH, lastM] = lastEntry.entry_time.split(':').map(Number);
        const [currH, currM] = kst.time.split(':').map(Number);
        const diffMinutes = (currH * 60 + currM) - (lastH * 60 + lastM);
        
        if (diffMinutes >= 0 && diffMinutes <= 3) {
          isDuplicate = true;
          duplicateEntry = lastEntry;
        }
      }

      return new Response(JSON.stringify({ isDuplicate, duplicateEntry }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    let query = 'SELECT * FROM vehicle_entries';
    const conditions: string[] = [];
    const params: any[] = [];

    if (startDate) {
      conditions.push('entry_date >= ?');
      params.push(startDate);
    }
    if (endDate) {
      conditions.push('entry_date <= ?');
      params.push(endDate);
    }
    if (search) {
      conditions.push('(plate_number LIKE ? OR unit LIKE ? OR note LIKE ? OR staff_name LIKE ?)');
      params.push(`%${search}%`);
      params.push(`%${search}%`);
      params.push(`%${search}%`);
      params.push(`%${search}%`);
    }
    if (plate) {
      conditions.push('REPLACE(plate_number, " ", "") = ?');
      params.push(plate.replace(/\s/g, ''));
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY entry_date DESC, entry_time DESC, id DESC';

    if (limit) {
      query += ' LIMIT ?';
      params.push(Number(limit));
    } else {
      query += ' LIMIT 100'; // 기본 100건 제한
    }

    const stmt = context.env.DB.prepare(query).bind(...params);
    const { results } = await stmt.all();

    return new Response(JSON.stringify(results || []), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};

// POST /api/entries (단건 또는 다건 저장)
export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'D1 DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureTables(context.env.DB);

    const data = await context.request.json() as { entries?: VehicleEntryInput[]; entry?: VehicleEntryInput };
    const items: VehicleEntryInput[] = data.entries || (data.entry ? [data.entry] : []);

    if (items.length === 0) {
      return new Response(JSON.stringify({ error: '등록할 데이터가 없습니다.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const kst = getKSTDateTime();
    const insertedIds: number[] = [];

    // 개별 INSERT 및 생성 ID 확보 (배치 실행)
    for (const item of items) {
      const entryDate = item.entry_date || kst.date;
      const entryTime = item.entry_time || kst.time;
      const plateNumber = item.plate_number.replace(/\s/g, '');
      const unit = item.unit.trim();
      const note = (item.note || '').trim();
      const staffName = (item.staff_name || '').trim();

      const result = await context.env.DB.prepare(`
        INSERT INTO vehicle_entries (entry_date, entry_time, plate_number, unit, note, staff_name)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(entryDate, entryTime, plateNumber, unit, note, staffName).run();

      if (result.meta && result.meta.last_row_id) {
        insertedIds.push(result.meta.last_row_id);
      }
    }

    return new Response(JSON.stringify({
      success: true,
      count: items.length,
      ids: insertedIds,
      lastId: insertedIds.length > 0 ? insertedIds[insertedIds.length - 1] : null,
      entry_date: items[0].entry_date || kst.date,
      entry_time: items[0].entry_time || kst.time
    }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};

// DELETE /api/entries?id=123 (5초 이내 실행취소 등)
export const onRequestDelete: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'D1 DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const { searchParams } = new URL(context.request.url);
    const id = searchParams.get('id');

    if (!id) {
      return new Response(JSON.stringify({ error: '삭제할 ID가 필요합니다.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await context.env.DB.prepare('DELETE FROM vehicle_entries WHERE id = ?').bind(Number(id)).run();

    return new Response(JSON.stringify({ success: true, deletedId: Number(id) }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};
