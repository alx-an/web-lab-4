const $ = id => document.getElementById(id);
const list = $('places');
const input = $('city');
const key = 'weather.places.v1';
const forecasts = new Map();
let places = [];
let active;
let locating = false;

function save() {
  try {
    localStorage.setItem(key, JSON.stringify({ places, active }));
    $('warning').textContent = '';
  } catch {
    $('warning').textContent = 'Хранилище браузера недоступно. После перезагрузки города могут исчезнуть.';
  }
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (!Array.isArray(saved?.places)) return;
    places = saved.places.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string'
      && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90
      && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180);
    active = places.find(p => p.id === saved.active)?.id || places[0]?.id;
  } catch {
    $('warning').textContent = 'Не удалось прочитать сохранённые города.';
  }
}

function button(label, action) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = action;
  return b;
}

function selectPlace(id) {
  active = id;
  save();
  drawPlaces();
  showWeather();
}

function addPlace(place) {
  if (place.id !== 'geo' && places.some(p => p.id === place.id)) {
    message('Этот город уже есть в списке.', true);
    return;
  }
  $('reason').textContent = '';
  clearSearch();
  places = places.filter(p => p.id !== place.id);
  places.push(place);
  forecasts.delete(place.id);
  selectPlace(place.id);
  load(place);
}

function drawPlaces() {
  $('saved').hidden = $('current').hidden = !places.length;
  list.replaceChildren();
  for (const p of places) {
    const sameName = places.some(other => p.id !== other.id && p.name === other.name);
    const label = sameName && p.region ? p.name + ', ' + p.region : p.name;
    list.add(new Option(label, p.id));
  }
  list.value = active;
}

list.onchange = () => {
  active = list.value;
  save();
  showWeather();
};

$('remove').onclick = () => {
  places = places.filter(p => p.id !== active);
  forecasts.delete(active);
  selectPlace(places[0]?.id);
};

function locate() {
  if (locating) return;
  const previous = active;
  locating = true;
  $('locate').disabled = true;
  $('reason').textContent = 'Определяем местоположение…';

  function finish() {
    locating = false;
    $('locate').disabled = false;
    $('reason').textContent = '';
    return previous === active;
  }
  function failed(error) {
    if (!finish()) return;
    $('reason').textContent = error?.code === 1
      ? 'Доступ к геолокации закрыт. Введите город вручную.'
      : 'Не удалось определить местоположение. Введите город вручную.';
  }
  if (!navigator.geolocation) return failed();
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (!finish()) return;
    addPlace({ id: 'geo', name: 'Моё местоположение',
      latitude: +coords.latitude.toFixed(3), longitude: +coords.longitude.toFixed(3) });
  }, failed, { timeout: 10000 });
}

async function load(place) {
  const state = { loading: true };
  forecasts.set(place.id, state);
  if (place.id === active) showWeather();
  try {
    state.data = await getForecast(place);
    state.updated = new Date();
  } catch {
    state.error = true;
  } finally {
    state.loading = false;
    if (forecasts.get(place.id) === state && place.id === active) showWeather();
  }
}

function refresh() {
  places.forEach(load);
}

function temp(value) {
  return Number.isFinite(value) ? String(Math.round(value)).replace('-', '−') + '°' : '—';
}

function showWeather() {
  const place = places.find(p => p.id === active);
  const state = forecasts.get(active);
  $('forecast').hidden = true;
  $('updated').textContent = $('local').textContent = $('status').textContent = '';
  if (!place) return;
  $('name').textContent = place.name;
  $('refresh').disabled = !state || state.loading;
  if (!state || state.loading) {
    $('status').textContent = 'Загружаем прогноз…';
    return;
  }
  if (state.error) {
    $('status').append('Не удалось загрузить прогноз. Проверьте подключение к интернету. ',
      button('Повторить', () => load(place)));
    return;
  }
  const { current, daily, timezone } = state.data;
  $('forecast').hidden = false;
  $('local').textContent = [place.region, new Date().toLocaleString('ru-RU', {
    timeZone: timezone, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
  })].filter(Boolean).join(', ');
  $('degrees').textContent = temp(current.temperature_2m) + 'C';
  $('condition').textContent = weather(current.weather_code).toLowerCase();
  $('feels').textContent = temp(current.apparent_temperature) + 'C';
  $('speed').textContent = current.wind_speed_10m == null ? '—' : current.wind_speed_10m.toLocaleString('ru-RU') + ' м/с';
  $('humidity').textContent = current.relative_humidity_2m == null ? '—' : current.relative_humidity_2m + '%';
  $('sunsetTime').textContent = daily.sunset?.[0]?.slice(11) || '—';
  $('updated').textContent = 'Обновлено в ' + state.updated.toLocaleTimeString('ru-RU');
  $('days').replaceChildren();
  daily.time.forEach((date, i) => {
    const d = new Date(date + 'T12:00');
    const title = ['Сегодня', 'Завтра'][i] || d.toLocaleDateString('ru-RU', { weekday: 'long' });
    const chance = daily.precipitation_probability_max?.[i];
    const row = $('days').insertRow();
    const day = row.insertCell();
    day.textContent = title[0].toUpperCase() + title.slice(1);
    const dateLabel = document.createElement('span');
    dateLabel.textContent = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    day.append(dateLabel);
    row.insertCell().textContent = weather(daily.weather_code[i]);
    row.insertCell().textContent = temp(daily.temperature_2m_min[i]);
    row.insertCell().textContent = temp(daily.temperature_2m_max[i]);
    row.insertCell().textContent = Number.isFinite(chance) ? chance + '%' : '—';
  });
}

let timer;
let request;
let matches = [];
let cursor = -1;

function message(text, error = false) {
  $('hint').textContent = text;
  input.setAttribute('aria-invalid', error);
}

function hideResults() {
  clearTimeout(timer);
  request?.abort();
  request = null;
  matches = [];
  cursor = -1;
  $('results').hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

function clearSearch() {
  hideResults();
  input.value = '';
  message('');
}

function normalize(name) {
  return name.trim().toLowerCase().replaceAll('ё', 'е');
}

async function search(submit = false) {
  hideResults();
  const query = input.value.trim();
  if (!/\p{L}.*\p{L}/u.test(query)) {
    message('Введите хотя бы две буквы названия города.', true);
    return;
  }
  message('Ищем город…');
  const controller = new AbortController();
  request = controller;
  try {
    const found = await findCities(query, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]));
    if (controller.signal.aborted) return;
    if (!found.length) return message('Город не найден. Проверьте название.', true);
    matches = found;
    if (submit) {
      const exact = found.find(p => normalize(p.name) === normalize(query));
      if (exact) return addPlace(exact);
    }
    message(submit ? 'Выберите город из списка.' : '', submit);
    $('results').replaceChildren();
    matches.forEach((p, i) => {
      const item = document.createElement('li');
      item.setAttribute('role', 'option');
      item.id = 'city-' + i;
      item.textContent = p.name;
      const detail = document.createElement('span');
      detail.textContent = p.region;
      item.append(detail);
      item.onclick = () => addPlace(p);
      $('results').append(item);
    });
    $('results').hidden = false;
    input.setAttribute('aria-expanded', 'true');
  } catch {
    if (!controller.signal.aborted) message('Поиск недоступен. Проверьте соединение и повторите попытку.', true);
  }
}

input.oninput = () => {
  hideResults();
  message('');
  if (input.value.trim().length >= 2) timer = setTimeout(search, 300);
};
input.onkeydown = event => {
  if (!matches.length) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    hideResults();
  }
  if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    cursor = event.key === 'ArrowDown' ? (cursor + 1) % matches.length
      : cursor <= 0 ? matches.length - 1 : cursor - 1;
    for (const item of $('results').children) item.setAttribute('aria-selected', item.id === 'city-' + cursor);
    input.setAttribute('aria-activedescendant', 'city-' + cursor);
    $('city-' + cursor).scrollIntoView({ block: 'nearest' });
  }
};
$('search').onsubmit = event => {
  event.preventDefault();
  if (cursor >= 0) return addPlace(matches[cursor]);
  const exact = matches.find(p => normalize(p.name) === normalize(input.value));
  if (exact) addPlace(exact);
  else search(true);
};
document.addEventListener('click', event => {
  if (!$('search').contains(event.target)) {
    hideResults();
    if ($('hint').textContent === 'Ищем город…') message('');
  }
});
$('locate').onclick = locate;
$('refresh').onclick = refresh;
restore();
drawPlaces();
if (places.length) refresh();
else locate();
