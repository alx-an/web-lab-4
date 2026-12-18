// Запросы к Open-Meteo. Координаты нужны для прогноза, название — для списка городов.
async function getJSON(url, params, signal) {
  const response = await fetch(url + '?' + new URLSearchParams(params), {
    signal: signal || AbortSignal.timeout(15000),
    cache: 'no-store'
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

async function findCities(name, signal) {
  const data = await getJSON('https://geocoding-api.open-meteo.com/v1/search',
    { name, count: 15, language: 'ru' }, signal);
  return (data.results || [])
    .filter(city => /^PPL(?:[CGS]|A[2-5]?)?$/.test(city.feature_code))
    .slice(0, 6)
    .map(city => ({
      id: String(city.id),
      name: city.name,
      region: [city.admin1 !== city.name && city.admin1, city.country].filter(Boolean).join(', '),
      latitude: city.latitude, longitude: city.longitude
    }));
}

async function getForecast(place) {
  const data = await getJSON('https://api.open-meteo.com/v1/forecast', {
    latitude: place.latitude, longitude: place.longitude,
    current: 'temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset',
    timezone: 'auto', wind_speed_unit: 'ms', forecast_days: 5
  });
  const { current, daily } = data;
  if (!Number.isFinite(current?.temperature_2m) || daily?.time?.length !== 5 ||
      !['temperature_2m_max', 'temperature_2m_min', 'weather_code'].every(key =>
        daily[key]?.length === 5 && daily[key].every(Number.isFinite))) {
    throw new Error('Неполный прогноз');
  }
  return data;
}

// Коды погоды WMO.
function weather(code) {
  if (code === 0) return 'Ясно';
  if (code === 1) return 'Малооблачно';
  if (code === 2) return 'Переменная облачность';
  if (code === 3) return 'Пасмурно';
  if ([45, 48].includes(code)) return 'Туман';
  if ([51, 53, 55].includes(code)) return 'Морось';
  if ([56, 57, 66, 67].includes(code)) return 'Ледяной дождь';
  if ([61, 63, 65].includes(code)) return code === 61 ? 'Небольшой дождь' : code === 65 ? 'Сильный дождь' : 'Дождь';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return code === 71 ? 'Небольшой снег' : code === 75 ? 'Сильный снег' : 'Снег';
  if ([80, 81, 82].includes(code)) return 'Ливень';
  if ([95, 96, 99].includes(code)) return 'Гроза';
  return 'Нет данных';
}
