// ☀️ ONERLAND · 零 API Key 演出城市天气服务
// 数据源：Open-Meteo（geocoding / forecast / archive），全部匿名可访问。
// 任何异常都静默返回 null，不向界面抛错。

(() => {
  const GEO_CACHE_KEY = 'onerland_weather_geo_v1';
  const WEATHER_CACHE_KEY = 'onerland_weather_cache_v1';
  const GEO_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const FORECAST_TTL_MS = 6 * 60 * 60 * 1000;
  const CURRENT_TTL_MS = 2 * 60 * 60 * 1000;
  const MAX_CACHE_ENTRIES = 160;

  const CITY_COORDS = {
    '北京': [39.9042, 116.4074],
    '上海': [31.2304, 121.4737],
    '深圳': [22.5431, 114.0579],
    '佛山': [23.0218, 113.1219],
    '广州': [23.1291, 113.2644],
    '成都': [30.5728, 104.0668],
    '杭州': [30.2741, 120.1551],
    '南京': [32.0603, 118.7969],
    '武汉': [30.5928, 114.3055],
    '重庆': [29.5630, 106.5516],
    '长沙': [28.2282, 112.9388],
    '苏州': [31.2989, 120.5853],
    '天津': [39.0842, 117.2010],
    '西安': [34.3416, 108.9398],
    '郑州': [34.7466, 113.6254],
    '合肥': [31.8206, 117.2272],
    '厦门': [24.4798, 118.0894],
    '青岛': [36.0671, 120.3826],
    '沈阳': [41.8057, 123.4315],
    '大连': [38.9140, 121.6147],
    '昆明': [25.0389, 102.7183],
    '南宁': [22.8170, 108.3665],
    '福州': [26.0745, 119.2965],
    '宁波': [29.8683, 121.5440],
    '无锡': [31.4912, 120.3119],
    '常州': [31.8107, 119.9741],
    '济南': [36.6512, 117.1201],
    '太原': [37.8706, 112.5489],
    '哈尔滨': [45.8038, 126.5350],
    '长春': [43.8171, 125.3235],
    '石家庄': [38.0428, 114.5149],
    '南昌': [28.6820, 115.8579],
    '贵阳': [26.6470, 106.6302],
    '海口': [20.0440, 110.1999],
    '三亚': [18.2528, 109.5119],
    '澳门': [22.1987, 113.5439],
    '香港': [22.3193, 114.1694]
  };

  const CITY_KEYS = Object.keys(CITY_COORDS).sort((a, b) => b.length - a.length);

  function extractCleanCity(tour) {
    const sources = typeof tour === 'string'
      ? [tour]
      : [tour && tour.city, tour && tour.title, tour && tour.venue];
    const rawList = sources.map(v => String(v || '').replace(/\s+/g, '')).filter(Boolean);
    for (const raw of rawList) {
      for (const key of CITY_KEYS) {
        if (raw.includes(key)) return key;
      }
    }
    const first = rawList[0] || '';
    let fallback = first.replace(/^.*?(?:省|自治区)/, '').split(/[·•|/]/).pop() || '';
    fallback = fallback.replace(/(特别行政区|自治州|地区|市|县|区|站)$/g, '').trim();
    return fallback || first;
  }

  function normalizeCity(raw) {
    const extracted = extractCleanCity({ city: raw });
    return extracted || String(raw || '').trim();
  }

  const WMO = {
    0: ['☀️', '晴'],
    1: ['🌤️', '大致晴朗'],
    2: ['⛅', '多云'],
    3: ['☁️', '阴'],
    45: ['🌫️', '雾'],
    48: ['🌫️', '雾凇'],
    51: ['🌦️', '小毛毛雨'],
    53: ['🌦️', '毛毛雨'],
    55: ['🌧️', '强毛毛雨'],
    56: ['🌧️', '冻毛毛雨'],
    57: ['🌧️', '强冻毛毛雨'],
    61: ['🌧️', '小雨'],
    63: ['🌧️', '中雨'],
    65: ['🌧️', '大雨'],
    66: ['🌧️', '冻雨'],
    67: ['🌧️', '强冻雨'],
    71: ['❄️', '小雪'],
    73: ['❄️', '中雪'],
    75: ['❄️', '大雪'],
    77: ['❄️', '米雪'],
    80: ['🌦️', '阵雨'],
    81: ['🌦️', '中等阵雨'],
    82: ['🌧️', '强阵雨'],
    85: ['❄️', '阵雪'],
    86: ['❄️', '强阵雪'],
    95: ['⛈️', '雷阵雨'],
    96: ['⛈️', '雷暴冰雹'],
    99: ['⛈️', '强雷暴冰雹']
  };

  const geoMemory = new Map();
  const weatherMemory = new Map();

  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      const data = raw ? JSON.parse(raw) : null;
      return data && typeof data === 'object' ? data : {};
    } catch (e) {
      return {};
    }
  }

  function writeJson(key, data) {
    try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }

  function localDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseTargetDate(dateStr) {
    const match = String(dateStr || '').match(/\d{4}-\d{2}-\d{2}/);
    if (!match) return null;
    const date = new Date(`${match[0]}T00:00:00`);
    return isNaN(date.getTime()) ? null : date;
  }

  function dateDiffFromToday(target) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function cacheTtl(mode) {
    if (mode === 'archive') return Infinity;
    if (mode === 'current') return CURRENT_TTL_MS;
    return FORECAST_TTL_MS;
  }

  function pruneWeatherCache(cache) {
    const entries = Object.entries(cache);
    if (entries.length <= MAX_CACHE_ENTRIES) return cache;
    return Object.fromEntries(entries
      .sort((a, b) => Number(b[1] && b[1].ts || 0) - Number(a[1] && a[1].ts || 0))
      .slice(0, MAX_CACHE_ENTRIES));
  }

  // 同一个 URL 的并发请求只发一次（首页多张卡片同一城市时避免重复拉取）
  const inflightJson = new Map();
  function fetchJsonShared(url, timeoutMs) {
    if (inflightJson.has(url)) return inflightJson.get(url);
    const task = fetchJson(url, timeoutMs).finally(() => inflightJson.delete(url));
    inflightJson.set(url, task);
    return task;
  }

  async function fetchJson(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || 8000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: 'default' });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveCoordinates(cityName) {
    const city = normalizeCity(cityName);
    if (!city) return null;
    if (CITY_COORDS[city]) return { lat: CITY_COORDS[city][0], lon: CITY_COORDS[city][1], name: city };

    const cache = readJson(GEO_CACHE_KEY);
    const cached = cache[city];
    if (cached && cached.lat != null && cached.lon != null
      && Number(cached.ts || 0) && Date.now() - Number(cached.ts) < GEO_TTL_MS
      && Number.isFinite(Number(cached.lat)) && Number.isFinite(Number(cached.lon))) {
      return { lat: Number(cached.lat), lon: Number(cached.lon), name: city };
    }

    const key = `geo:${city}`;
    if (geoMemory.has(key)) return geoMemory.get(key);

    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`;
    const data = await fetchJsonShared(url, 7000);
    const item = data && Array.isArray(data.results) ? data.results[0] : null;
    if (!item || item.latitude == null || item.longitude == null
      || !Number.isFinite(Number(item.latitude)) || !Number.isFinite(Number(item.longitude))) return null;

    const result = { lat: Number(item.latitude), lon: Number(item.longitude), name: city };
    geoMemory.set(key, result);
    cache[city] = { lat: result.lat, lon: result.lon, ts: Date.now() };
    writeJson(GEO_CACHE_KEY, cache);
    return result;
  }

  function describeWeather(code) {
    const item = WMO[Number(code)];
    return item ? `${item[0]} ${item[1]}` : '';
  }

  function formatDaily(day, prefix) {
    if (!day || day.weathercode == null || day.temperature_2m_min == null || day.temperature_2m_max == null) return null;
    const iconText = describeWeather(day.weathercode);
    const min = Number(day.temperature_2m_min);
    const max = Number(day.temperature_2m_max);
    if (!iconText || !Number.isFinite(min) || !Number.isFinite(max)) return null;
    return `${prefix || ''}${iconText} ${Math.round(min)}~${Math.round(max)}°C`;
  }

  function formatCurrent(current) {
    if (!current || current.temperature == null || current.weathercode == null) return null;
    const iconText = describeWeather(current.weathercode);
    const temp = Number(current.temperature);
    if (!iconText || !Number.isFinite(temp)) return null;
    return `当前 ${iconText} ${Math.round(temp)}°C`;
  }

  async function fetchArchiveDaily(lat, lon, dateKey) {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}`
      + `&start_date=${dateKey}&end_date=${dateKey}`
      + '&daily=weathercode,temperature_2m_min,temperature_2m_max&timezone=auto';
    const data = await fetchJsonShared(url, 10000);
    const daily = data && data.daily;
    if (!daily) return null;
    return formatDaily({
      weathercode: Array.isArray(daily.weathercode) ? daily.weathercode[0] : null,
      temperature_2m_min: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null,
      temperature_2m_max: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null
    }, '当日 ');
  }

  async function fetchPastSevenDays(lat, lon, dateKey) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
      + '&daily=weathercode,temperature_2m_min,temperature_2m_max&past_days=7&forecast_days=1&timezone=auto';
    const data = await fetchJsonShared(url, 10000);
    const daily = data && data.daily;
    const idx = daily && Array.isArray(daily.time) ? daily.time.indexOf(dateKey) : -1;
    if (idx < 0) return null;
    return formatDaily({
      weathercode: daily.weathercode[idx],
      temperature_2m_min: daily.temperature_2m_min[idx],
      temperature_2m_max: daily.temperature_2m_max[idx]
    }, '当日 ');
  }

  async function fetchTourCityWeather(cityName, dateStr) {
    try {
      const target = parseTargetDate(dateStr);
      if (!target) return null;
      const coords = await resolveCoordinates(cityName);
      if (!coords) return null;

      const diff = dateDiffFromToday(target);
      const dateKey = localDateString(target);
      let mode = 'forecast';
      if (diff < -7) mode = 'archive';
      else if (diff < 0) mode = 'recent';
      else if (diff > 15) mode = 'current';

      const cacheKey = `${coords.lat.toFixed(3)},${coords.lon.toFixed(3)},${dateKey},${mode}`;
      if (weatherMemory.has(cacheKey)) return weatherMemory.get(cacheKey);

      const cache = readJson(WEATHER_CACHE_KEY);
      const cached = cache[cacheKey];
      const ttl = cacheTtl(mode);
      if (cached && cached.text && Number(cached.ts || 0) && (ttl === Infinity || Date.now() - Number(cached.ts) < ttl)) {
        weatherMemory.set(cacheKey, cached.text);
        return cached.text;
      }

      const lat = coords.lat.toFixed(4);
      const lon = coords.lon.toFixed(4);
      let text = null;

      if (mode === 'archive') {
        text = await fetchArchiveDaily(lat, lon, dateKey);
      } else if (mode === 'recent') {
        text = await fetchArchiveDaily(lat, lon, dateKey);
        if (!text) text = await fetchPastSevenDays(lat, lon, dateKey);
      } else if (mode === 'current') {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
          + '&current_weather=true&timezone=auto';
        const data = await fetchJsonShared(url, 8000);
        text = data ? formatCurrent(data.current_weather) : null;
      } else {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
          + `&start_date=${dateKey}&end_date=${dateKey}`
          + '&daily=weathercode,temperature_2m_min,temperature_2m_max&timezone=auto';
        const data = await fetchJsonShared(url, 10000);
        const daily = data && data.daily;
        text = daily ? formatDaily({
          weathercode: Array.isArray(daily.weathercode) ? daily.weathercode[0] : null,
          temperature_2m_min: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null,
          temperature_2m_max: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null
        }, '') : null;
      }

      if (!text) return null;
      weatherMemory.set(cacheKey, text);
      cache[cacheKey] = { text, ts: Date.now(), mode };
      writeJson(WEATHER_CACHE_KEY, pruneWeatherCache(cache));
      return text;
    } catch (e) {
      return null;
    }
  }


  async function fetchCityForecast(cityName) {
    const coords = await resolveCoordinates(cityName);
    if (!coords) return null;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat.toFixed(4)}&longitude=${coords.lon.toFixed(4)}`
      + '&current_weather=true&daily=weathercode,temperature_2m_min,temperature_2m_max&forecast_days=7&timezone=auto';
    const data = await fetchJsonShared(url, 9000);
    const current = data && data.current_weather;
    if (!current || current.temperature == null || current.weathercode == null) return null;
    const daily = [];
    const times = data.daily && Array.isArray(data.daily.time) ? data.daily.time : [];
    for (let i = 0; i < Math.min(3, times.length); i += 1) {
      daily.push({
        date: times[i],
        text: describeWeather(data.daily.weathercode[i]),
        min: Number(data.daily.temperature_2m_min[i]),
        max: Number(data.daily.temperature_2m_max[i])
      });
    }
    return {
      name: coords.name,
      current: {
        temp: Math.round(Number(current.temperature)),
        text: describeWeather(current.weathercode),
        wind: current.windspeed == null ? '' : `风速 ${Math.round(Number(current.windspeed))} km/h`
      },
      daily
    };
  }

  window.extractCleanCity = extractCleanCity;
  window.fetchTourCityWeather = fetchTourCityWeather;
  window.fetchCityForecast = fetchCityForecast;
})();
