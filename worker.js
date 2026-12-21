export default {
  async fetch(request, env) {
    const NOTION_TOKEN = env.NOTION_TOKEN;
    const DATABASE_ID = env.DATABASE_ID;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    // ===== /debug — تشخيص =====
    if (url.pathname === '/debug') {
      return new Response(JSON.stringify({
        hasToken: !!NOTION_TOKEN,
        hasDb: !!DATABASE_ID,
        tokenPreview: NOTION_TOKEN ? NOTION_TOKEN.slice(0, 15) + '...' : null,
        dbId: DATABASE_ID || null,
      }, null, 2), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ===== /test-notion — اختبار الاتصال بـ Notion =====
    if (url.pathname === '/test-notion') {
      const res = await fetch(`https://api.notion.com/v1/databases/${DATABASE_ID}/query`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${NOTION_TOKEN}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ page_size: 100 }),
      });
      const data = await res.json();
      return new Response(JSON.stringify(data, null, 2), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ===== /accounts — قراءة الحسابات =====
    if (request.method === 'GET' && url.pathname === '/accounts') {
      const res = await fetch(`https://api.notion.com/v1/databases/${DATABASE_ID}/query`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${NOTION_TOKEN}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ page_size: 100 }),
      });

      const data = await res.json();

      if (data.object === 'error') {
        return new Response(JSON.stringify({
          error: data.code,
          message: data.message,
        }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const accounts = (data.results || []).map(page => {
        const props = page.properties;
        return {
          id: page.id,
          service: props['Account / Service']?.title?.[0]?.plain_text || '',
          email: props['Username / Email']?.rich_text?.[0]?.plain_text || '',
          status: props['Subscription Status']?.select?.name || 'Active',
          renewal_date: props['Renewal Date']?.date?.start || null,
          cost: props['Cost']?.number || null,
          website: props['Website']?.url || null,
        };
      });

      return new Response(JSON.stringify(accounts), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ===== POST /accounts — إضافة حساب =====
    if (request.method === 'POST' && url.pathname === '/accounts') {
      const body = await request.json();

      const res = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${NOTION_TOKEN}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          parent: { database_id: DATABASE_ID },
          properties: {
            'Account / Service': { title: [{ text: { content: body.service } }] },
            'Username / Email': { rich_text: [{ text: { content: body.email || '' } }] },
            'Subscription Status': { select: { name: body.status || 'Active' } },
            'Renewal Date': body.renewal_date ? { date: { start: body.renewal_date } } : { date: null },
            'Cost': body.cost ? { number: body.cost } : { number: null },
            'Website': body.website ? { url: body.website } : { url: null },
          },
        }),
      });

      const data = await res.json();
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ===== /delete/:id — حذف حساب =====
    if (request.method === 'DELETE' && url.pathname.startsWith('/delete/')) {
      const pageId = url.pathname.split('/').pop();
      const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${NOTION_TOKEN}`,
          'Notion-Version': '2022-06-28',
        },
      });
      const data = await res.json();
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not found', { status: 404, headers: corsHeaders });
  },
};
