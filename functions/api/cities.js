/**
 * Cloudflare Pages Function: GET /api/cities
 * Queries the Notion "城市足迹地图" database for rows where 状态 = "已去过"
 * and returns { cities: string[] }.
 */
export async function onRequestGet(context) {
  const { env } = context;
  const token = env.NOTION_TOKEN;
  const databaseId = env.NOTION_DATABASE_ID || "424fc842aef98108bf21fb4386b65303";

  if (!token) {
    return jsonResponse({
      cities: ["北京"],
      fallback: true,
      message: "NOTION_TOKEN not configured; using fallback."
    });
  }

  try {
    const cities = [];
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
          headers: {
            Authorization: `Bearer ${token}`,
            "Notion-Version": "2022-06-28",
            "Content-Type": "application/json"
          },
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
        const titleArr = page.properties?.["城市"]?.title || [];
        const name = titleArr.map((t) => t.plain_text).join("").trim();
        if (name) {
          cities.push(name);
        }
      }

      startCursor = data.has_more ? data.next_cursor : undefined;
    } while (startCursor);

    return jsonResponse({ cities, fallback: false });
  } catch (err) {
    return jsonResponse(
      { error: "Failed to query Notion", detail: String(err) },
      500
    );
  }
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
