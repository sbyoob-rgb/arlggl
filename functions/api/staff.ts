interface Env {
  DB: D1Database;
}

async function ensureStaffTable(db: D1Database) {
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS staff (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      )
    `).run();
  } catch (e) {
    console.error('ensureStaffTable failed:', e);
  }
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-PIN',
    },
  });
};

// GET /api/staff?all=true
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureStaffTable(context.env.DB);
    const { searchParams } = new URL(context.request.url);
    const showAll = searchParams.get('all') === 'true';

    const query = showAll
      ? 'SELECT * FROM staff ORDER BY is_active DESC, name ASC'
      : 'SELECT * FROM staff WHERE is_active = 1 ORDER BY name ASC';

    const { results } = await context.env.DB.prepare(query).all();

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

// POST /api/staff { name: "홍길동" }
export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureStaffTable(context.env.DB);
    const body = await context.request.json() as { name: string };
    const name = (body.name || '').trim();

    if (!name) {
      return new Response(JSON.stringify({ error: '직원 이름을 입력해주세요.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    // 중복 체크
    const existing = await context.env.DB.prepare('SELECT id, is_active FROM staff WHERE name = ?').bind(name).first();
    if (existing) {
      if (existing.is_active === 0) {
        // 비활성 상태면 다시 활성화
        await context.env.DB.prepare('UPDATE staff SET is_active = 1 WHERE id = ?').bind(existing.id).run();
        return new Response(JSON.stringify({ success: true, message: '비활성화되었던 직원을 다시 활성화했습니다.', id: existing.id }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        });
      }
      return new Response(JSON.stringify({ error: '이미 등록된 직원 이름입니다.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const res = await context.env.DB.prepare('INSERT INTO staff (name, is_active) VALUES (?, 1)').bind(name).run();

    return new Response(JSON.stringify({
      success: true,
      id: res.meta?.last_row_id,
      name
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

// PATCH /api/staff { id: 1, is_active: 0 }
export const onRequestPatch: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureStaffTable(context.env.DB);
    const body = await context.request.json() as { id: number; is_active: number };

    if (body.id === undefined || body.is_active === undefined) {
      return new Response(JSON.stringify({ error: 'id와 is_active 값이 필요합니다.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await context.env.DB.prepare('UPDATE staff SET is_active = ? WHERE id = ?').bind(body.is_active, body.id).run();

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};

// DELETE /api/staff?id=1 또는 { id: 1 }
export const onRequestDelete: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureStaffTable(context.env.DB);

    const { searchParams } = new URL(context.request.url);
    let id: number | null = searchParams.get('id') ? Number(searchParams.get('id')) : null;

    if (!id) {
      try {
        const body = await context.request.json() as { id?: number };
        if (body && body.id) {
          id = Number(body.id);
        }
      } catch (e) {}
    }

    if (!id || isNaN(id)) {
      return new Response(JSON.stringify({ error: '삭제할 직원의 id가 필요합니다.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await context.env.DB.prepare('DELETE FROM staff WHERE id = ?').bind(id).run();

    return new Response(JSON.stringify({ success: true, id }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};
