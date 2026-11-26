/**
 * Cloudflare Pages Function: /api/cities
 * - GET:  Queries Notion database for rows where 状态 = "已去过"
 * - POST: Creates a new row in Notion database with 状态 = "已去过"
 */
export async function onRequestGet(context) {
  const { env } = context;
  const token = env.NOTION_TOKEN;
  const databaseId = env.NOTION_DATABASE_ID || "424fc842aef98108bf21fb4386b65303";

  if (!token) {
    return jsonResponse({
      cities: ["北京"],
      items: [{ name: "北京", type: "行政区", coords: "", note: "" }],
      fallback: true,
      message: "NOTION_TOKEN not configured; using fallback."
    });
  }

  try {
    const items = [];
    let startCursor = undefined;

    do {
      const body = {
        filter: {
          property: "状态",
          select: { equals: "已去过" }
        },
        page_size: 100
      };
      if (startCursor) {
        body.start_cursor = startCursor;
      }

      const res = await fetch(
        `https://api.notion.com/v1/databases/${databaseId}/query`,
        {
          method: "POST",
          headers: notionHeaders(token),
          body: JSON.stringify(body)
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        return jsonResponse(
          { error: "Notion API error", status: res.status, detail: errText },
          502
        );
      }

      const data = await res.json();
      for (const page of data.results || []) {
        const props = page.properties || {};
        const name = (props["城市"]?.title || [])
          .map((t) => t.plain_text)
          .join("")
          .trim();
        if (!name) continue;

        const type = props["类型"]?.select?.name || "行政区";
        const coords = (props["坐标"]?.rich_text || [])
          .map((t) => t.plain_text)
          .join("")
          .trim();
        const note = (props["备注"]?.rich_text || [])
          .map((t) => t.plain_text)
          .join("")
          .trim();

        items.push({ id: page.id, name, type, coords, note });
      }

      startCursor = data.has_more ? data.next_cursor : undefined;
    } while (startCursor);

    return jsonResponse({
      cities: items.map((i) => i.name),
      items,
      fallback: false
    });
  } catch (err) {
    return jsonResponse(
      { error: "Failed to query Notion", detail: String(err) },
      500
    );
  }
}

export async function onRequestPost(context) {
  const { env, request } = context;
  const token = env.NOTION_TOKEN;
  const databaseId = env.NOTION_DATABASE_ID || "424fc842aef98108bf21fb4386b65303";

  if (!token) {
    return jsonResponse({ error: "NOTION_TOKEN not configured" }, 500);
  }

  try {
    const payload = await request.json();
    const name = String(payload.name || "").trim();
    const type = payload.type === "地点" ? "地点" : "行政区";
    const coords = String(payload.coords || "").trim();
    const region = String(payload.region || "").trim();
    const note = String(payload.note || "").trim();

    if (!name) {
      return jsonResponse({ error: "name is required" }, 400);
    }

    const properties = {
      "城市": {
        title: [{ text: { content: name } }]
      },
      "状态": {
        select: { name: "已去过" }
      },
      "类型": {
        select: { name: type }
      }
    };

    if (coords) {
      properties["坐标"] = { rich_text: [{ text: { content: coords } }] };
    }
    if (region) {
      properties["国家/地区"] = { rich_text: [{ text: { content: region } }] };
    }
    if (note) {
      properties["备注"] = { rich_text: [{ text: { content: note } }] };
    }

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: notionHeaders(token),
      body: JSON.stringify({
        parent: { database_id: databaseId },
        icon: { type: "emoji", emoji: type === "地点" ? "📌" : "📍" },
        properties
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      return jsonResponse(
        { error: "Notion create page failed", status: res.status, detail: errText },
        502
      );
    }

    const created = await res.json();
    return jsonResponse({ ok: true, id: created.id, name, type });
  } catch (err) {
    return jsonResponse(
      { error: "Failed to save to Notion", detail: String(err) },
      500
    );
  }
}

function notionHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json"
  };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
