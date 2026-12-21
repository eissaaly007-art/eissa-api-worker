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

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // ===== Helper: Notion headers =====
    const notionHeaders = {
      'Authorization': `Bearer ${NOTION_TOKEN}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    };

    // ===== Helper: Query Notion DB with pagination =====
    async function queryDatabase(dbId) {
      let results = [];
      let cursor = undefined;
      let hasMore = true;

      while (hasMore) {
        const body = { page_size: 100 };
        if (cursor) body.start_cursor = cursor;

        const res = await fetch(
          `https://api.notion.com/v1/databases/${dbId}/query`,
          {
            method: 'POST',
            headers: notionHeaders,
            body: JSON.stringify(body),
          }
        );

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(`Notion query failed: ${err.message || res.status}`);
        }

        const data = await res.json();
        results = results.concat(data.results || []);
        hasMore = data.has_more || false;
        cursor = data.next_cursor || undefined;
      }

      return results;
    }

    // ===== Helper: Check config =====
    if (!NOTION_TOKEN) {
      return json({ error: 'NOTION_TOKEN not set' }, 500);
    }

    try {
      // ===== /debug =====
      if (path === '/debug') {
        return json({
          hasToken: !!NOTION_TOKEN,
          hasDb: !!DATABASE_ID,
          hasTokensDb: !!TOKENS_DB_ID,
        });
      }

      // ===== GET /accounts =====
      if (request.method === 'GET' && path === '/accounts') {
        if (!DATABASE_ID) return json({ error: 'DATABASE_ID not set' }, 500);

        const pages = await queryDatabase(DATABASE_ID);
        const accounts = pages
          .map(page => {
            const props = page.properties;
            return {
              id: page.id,
              service: props['Account / Service']?.title?.[0]?.plain_text || '',
              email: props['Username / Email']?.rich_text?.[0]?.plain_text || '',
              status: props['Subscription Status']?.select?.name || 'Active',
              renewal_date: props['Renewal Date']?.date?.start || null,
              cost: props['Cost']?.number ?? null,
              website: props['Website']?.url || null,
            };
          })
          .filter(a => a.service && a.service.trim() !== '');

        return json(accounts);
      }

      // ===== POST /accounts =====
      if (request.method === 'POST' && path === '/accounts') {
        if (!DATABASE_ID) return json({ error: 'DATABASE_ID not set' }, 500);

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: 'Invalid JSON body' }, 400);
        }

        if (!body.service || !body.service.trim()) {
          return json({ error: 'service is required' }, 400);
        }

        const res = await fetch('https://api.notion.com/v1/pages', {
          method: 'POST',
          headers: notionHeaders,
          body: JSON.stringify({
            parent: { database_id: DATABASE_ID },
            properties: {
              'Account / Service': { title: [{ text: { content: body.service } }] },
              'Username / Email': { rich_text: [{ text: { content: body.email || '' } }] },
              'Subscription Status': { select: { name: body.status || 'Active' } },
              'Renewal Date': body.renewal_date
                ? { date: { start: body.renewal_date } }
                : { date: null },
              'Cost': { number: body.cost ?? null },
              'Website': body.website ? { url: body.website } : { url: null },
            },
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          return json({ error: 'Notion create failed', details: data }, res.status);
        }
        return json(data, 201);
      }

      // ===== DELETE /delete/:id =====
      if (request.method === 'DELETE' && path.startsWith('/delete/')) {
        const pageId = path.split('/').pop();
        if (!pageId) return json({ error: 'Missing page id' }, 400);

        const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
          method: 'DELETE',
          headers: notionHeaders,
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return json({ error: 'Notion delete failed', details: data }, res.status);
        }
        return json({ success: true, id: pageId });
      }

      // ===== GET /tokens =====
      if (request.method === 'GET' && path === '/tokens') {
        if (!TOKENS_DB_ID) {
          return json({
            error: 'TOKENS_DB_ID not set',
            hint: 'Add TOKENS_DB_ID secret in Cloudflare Worker settings',
          }, 500);
        }

        const pages = await queryDatabase(TOKENS_DB_ID);
        const tokens = pages
          .map(page => {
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
          })
          .filter(t => t.service && t.service.trim() !== '');

        return json(tokens);
      }

      // ===== POST /tokens =====
      if (request.method === 'POST' && path === '/tokens') {
        if (!TOKENS_DB_ID) {
          return json({ error: 'TOKENS_DB_ID not set' }, 500);
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: 'Invalid JSON body' }, 400);
        }

        if (!body.service || !body.service.trim()) {
          return json({ error: 'service is required' }, 400);
        }
        if (!body.token || !body.token.trim()) {
          return json({ error: 'token is required' }, 400);
        }

        const res = await fetch('https://api.notion.com/v1/pages', {
          method: 'POST',
          headers: notionHeaders,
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
        if (!res.ok) {
          return json({ error: 'Notion create failed', details: data }, res.status);
        }
        return json(data, 201);
      }

      // ===== DELETE /delete-token/:id =====
      if (request.method === 'DELETE' && path.startsWith('/delete-token/')) {
        const pageId = path.split('/').pop();
        if (!pageId) return json({ error: 'Missing page id' }, 400);

        const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
          method: 'DELETE',
          headers: notionHeaders,
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return json({ error: 'Notion delete failed', details: data }, res.status);
        }
        return json({ success: true, id: pageId });
      }

      // ===== 404 =====
      return json({ error: 'Not found', path }, 404);

    } catch (e) {
      // أي خطأ غير متوقع
      return json({
        error: 'Internal error',
        message: e.message || String(e),
      }, 500);
    }
  },
};
