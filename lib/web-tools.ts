import { Type, type FunctionDeclaration } from "@google/genai";
import type { GroundingSource } from "@/lib/types";

export interface ToolExecutionResult {
  data: Record<string, unknown>;
  sources: GroundingSource[];
}

export const WEB_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_news",
    description:
      "Search live, up-to-date news articles from Google News. Use this whenever the user asks about today's news, recent events, sports results, politics, or breaking news in Morocco or worldwide.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Search keywords for the news topic (e.g. 'المغرب أخبار اليوم', 'Morocco football', 'actualités Maroc').",
        },
        language: {
          type: Type.STRING,
          description:
            "Optional language code: 'ar' for Arabic, 'fr' for French, or 'en' for English. Defaults to 'en'.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "get_weather",
    description:
      "Get the real-time current weather and 3-day forecast for any city in Morocco or worldwide.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        city: {
          type: Type.STRING,
          description:
            "City name in English or French (e.g. 'Marrakech', 'Casablanca', 'Rabat', 'Paris').",
        },
      },
      required: ["city"],
    },
  },
  {
    name: "search_web",
    description:
      "Search live web information (Wikipedia and news) to verify facts, recent events, people, places, or topics you are not 100% certain about.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Search query to look up.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "generate_image",
    description:
      "Generate an image whenever the user asks to create, draw, or make a picture/photo (e.g. in Darija 'gad lia tswra', 'bghit tswra', Arabic 'صاوب تصويرة', French 'crée une image', English 'generate an image'). Always use the full conversation context to write a detailed, vivid English prompt.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description:
            "Detailed, vivid English description of the image to generate (e.g. 'A realistic Moroccan football player kicking a soccer ball in a bright stadium, photorealistic, high detail').",
        },
      },
      required: ["prompt"],
    },
  },
  {
    name: "create_pdf",
    description:
      "Create a downloadable PDF document whenever the user asks to generate, create, or export a PDF (e.g. 'gad lia pdf', 'صاوب PDF', 'crée un PDF', 'make a PDF'). Write the complete, well-structured document in the user's language.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Clean title for the PDF document.",
        },
        content: {
          type: Type.STRING,
          description:
            "Complete, well-formatted Markdown content of the PDF document (headings, bullet points, paragraphs) in the user's language.",
        },
      },
      required: ["title", "content"],
    },
  },
];

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function runSearchNews(
  query: string,
  language?: string
): Promise<ToolExecutionResult> {
  const lang = (language || "en").toLowerCase();
  const localeParams =
    lang === "ar"
      ? "hl=ar&gl=MA&ceid=MA:ar"
      : lang === "fr"
        ? "hl=fr&gl=MA&ceid=MA:fr"
        : "hl=en-US&gl=US&ceid=US:en";

  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${localeParams}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(8_000),
    headers: { "User-Agent": "Mozilla/5.0" },
  });

  if (!res.ok) {
    return {
      data: { error: `News search returned HTTP ${res.status}` },
      sources: [],
    };
  }

  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6);

  const articles: Array<{ title: string; pubDate: string; source: string; link: string }> = [];
  const sources: GroundingSource[] = [];

  for (const match of items) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
    const link = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
    const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";
    const sourceName = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : "";

    if (title) {
      articles.push({ title, pubDate, source: sourceName, link });
      if (link) {
        sources.push({
          title: sourceName ? `${sourceName}: ${title}` : title,
          url: link,
        });
      }
    }
  }

  return {
    data: { query, count: articles.length, articles },
    sources,
  };
}

const WEATHER_CODE_MAP: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  80: "Rain showers",
  95: "Thunderstorm",
};

async function runGetWeather(city: string): Promise<ToolExecutionResult> {
  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
    { signal: AbortSignal.timeout(7_000) }
  );

  if (!geoRes.ok) {
    return { data: { error: "Could not look up city coordinates." }, sources: [] };
  }

  const geoData = (await geoRes.json()) as {
    results?: Array<{
      name: string;
      country?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  };

  const place = geoData.results?.[0];
  if (!place) {
    return { data: { error: `City '${city}' not found.` }, sources: [] };
  }

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=3`;
  const weatherRes = await fetch(weatherUrl, {
    signal: AbortSignal.timeout(7_000),
  });

  if (!weatherRes.ok) {
    return { data: { error: "Could not fetch weather forecast." }, sources: [] };
  }

  const w = (await weatherRes.json()) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      wind_speed_10m?: number;
      weather_code?: number;
    };
    daily?: {
      time?: string[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      weather_code?: number[];
    };
  };

  const currentCode = w.current?.weather_code ?? -1;
  const forecast = (w.daily?.time ?? []).map((date, idx) => ({
    date,
    maxC: w.daily?.temperature_2m_max?.[idx],
    minC: w.daily?.temperature_2m_min?.[idx],
    condition: WEATHER_CODE_MAP[w.daily?.weather_code?.[idx] ?? -1] ?? "Unknown",
  }));

  return {
    data: {
      location: place.country ? `${place.name}, ${place.country}` : place.name,
      current: {
        temperatureC: w.current?.temperature_2m,
        feelsLikeC: w.current?.apparent_temperature,
        humidityPercent: w.current?.relative_humidity_2m,
        windKmh: w.current?.wind_speed_10m,
        condition: WEATHER_CODE_MAP[currentCode] ?? "Unknown",
      },
      forecast3Days: forecast,
    },
    sources: [
      {
        title: `Open-Meteo Weather (${place.name})`,
        url: "https://open-meteo.com/",
      },
    ],
  };
}

async function runSearchWeb(query: string): Promise<ToolExecutionResult> {
  const [newsResult, wikiResult] = await Promise.allSettled([
    runSearchNews(query),
    (async () => {
      const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&utf8=1&format=json`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(7_000),
        headers: { "User-Agent": "FamilyAI/1.0" },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        query?: {
          search?: Array<{ title: string; snippet: string }>;
        };
      };
      return (json.query?.search ?? []).map((item) => ({
        title: item.title,
        snippet: item.snippet.replace(/<[^>]+>/g, ""),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
      }));
    })(),
  ]);

  const sources: GroundingSource[] = [];
  const wikiEntries = wikiResult.status === "fulfilled" ? wikiResult.value : [];
  for (const w of wikiEntries) {
    sources.push({ title: `Wikipedia: ${w.title}`, url: w.url });
  }

  const newsArticles =
    newsResult.status === "fulfilled" ? newsResult.value.data : undefined;
  if (newsResult.status === "fulfilled") {
    sources.push(...newsResult.value.sources.slice(0, 3));
  }

  return {
    data: {
      query,
      wikipedia: wikiEntries,
      recentNews: newsArticles,
    },
    sources,
  };
}

export async function executeWebTool(
  name: string,
  args: Record<string, unknown> | undefined
): Promise<ToolExecutionResult> {
  try {
    if (name === "search_news") {
      const query = typeof args?.query === "string" ? args.query : "";
      const language =
        typeof args?.language === "string" ? args.language : undefined;
      if (!query) return { data: { error: "Missing query" }, sources: [] };
      return await runSearchNews(query, language);
    }

    if (name === "get_weather") {
      const city = typeof args?.city === "string" ? args.city : "";
      if (!city) return { data: { error: "Missing city" }, sources: [] };
      return await runGetWeather(city);
    }

    if (name === "search_web") {
      const query = typeof args?.query === "string" ? args.query : "";
      if (!query) return { data: { error: "Missing query" }, sources: [] };
      return await runSearchWeb(query);
    }

    return { data: { error: `Unknown tool: ${name}` }, sources: [] };
  } catch (error) {
    return {
      data: {
        error:
          error instanceof Error ? error.message : "Tool execution failed.",
      },
      sources: [],
    };
  }
}

