export default {
  async fetch(request, env) {
    const NOTION_TOKEN = env.NOTION_TOKEN;
    const DATABASE_ID = env.DATABASE_ID;
    const TOKENS_DB_ID = env.TOKENS_DB_ID;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    // ===== /debug =====
    if (url.pathname === '/debug') {
      return new Response(JSON.stringify({
        hasToken: !!NOTION_TOKEN,
        hasDb: !!DATABASE_ID,
        hasTokensDb: !!TOKENS_DB_ID,
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // ===== GET /accounts =====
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

    // ===== POST /accounts =====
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

    // ===== DELETE /delete/:id =====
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

    // ===== GET /tokens =====
    if (request.method === 'GET' && url.pathname === '/tokens') {
      if (!TOKENS_DB_ID) {
        return new Response(JSON.stringify([]), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const res = await fetch(`https://api.notion.com/v1/databases/${TOKENS_DB_ID}/query`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${NOTION_TOKEN}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ page_size: 100 }),
      });
      const data = await res.json();
      const tokens = (data.results || []).map(page => {
        const props = page.properties;
        return {
          id: page.id,
          service: props['Service']?.title?.[0]?.plain_text || '',
          token_type: props['Token Type']?.select?.name || 'API Token',
          token: props['Token']?.rich_text?.[0]?.plain_text || '',
          email: props['Email']?.rich_text?.[0]?.plain_text || '',
          notes: props['Notes']?.rich_text?.[0]?.plain_text || '',
          website: props['Website']?.url || null,
        };
      });
      return new Response(JSON.stringify(tokens), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ===== POST /tokens =====
    if (request.method === 'POST' && url.pathname === '/tokens') {
      if (!TOKENS_DB_ID) {
        return new Response(JSON.stringify({ error: 'TOKENS_DB_ID not set' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const body = await request.json();
      const res = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${NOTION_TOKEN}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          parent: { database_id: TOKENS_DB_ID },
          properties: {
            'Service': { title: [{ text: { content: body.service } }] },
            'Token Type': { select: { name: body.token_type || 'API Token' } },
            'Token': { rich_text: [{ text: { content: body.token } }] },
            'Email': { rich_text: [{ text: { content: body.email || '' } }] },
            'Notes': { rich_text: [{ text: { content: body.notes || '' } }] },
            'Website': body.website ? { url: body.website } : { url: null },
          },
        }),
      });
      const data = await res.json();
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ===== DELETE /delete-token/:id =====
    if (request.method === 'DELETE' && url.pathname.startsWith('/delete-token/')) {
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
