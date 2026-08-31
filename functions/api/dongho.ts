interface Env {
  DB: D1Database;
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
};

// GET /api/dongho?dong=201
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env || !context.env.DB) {
      return new Response(JSON.stringify({ error: 'DB binding not found' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const { searchParams } = new URL(context.request.url);
    const dong = searchParams.get('dong');

    let query = 'SELECT dong, ho FROM dong_ho';
    const params: any[] = [];

    if (dong) {
      query += ' WHERE dong = ? OR dong = ?';
      params.push(dong, `${dong}동`);
    }

    query += ' ORDER BY dong ASC, CAST(REPLACE(ho, "호", "") AS INTEGER) ASC';

    const { results } = await context.env.DB.prepare(query).bind(...params).all();

    return new Response(JSON.stringify(results || []), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=86400' // 24시간 캐시
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};
