interface Env {
  STAFF_PIN?: string;
  ADMIN_PIN?: string;
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
};

// POST /api/auth { pin: "4182" }
export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const body = await context.request.json() as { pin: string };
    const pin = (body.pin || '').trim();

    const expectedStaffPin = context.env.STAFF_PIN || '4182';
    const expectedAdminPin = context.env.ADMIN_PIN || '4183';

    if (pin === expectedAdminPin) {
      return new Response(JSON.stringify({ success: true, role: 'admin' }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    } else if (pin === expectedStaffPin) {
      return new Response(JSON.stringify({ success: true, role: 'staff' }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    } else {
      return new Response(JSON.stringify({ success: false, error: 'PIN 번호가 일치하지 않습니다.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
};
