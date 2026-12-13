// 城市跟随当前页面，互不影响同时打开的其他房间。旧链接默认北京。
export const cityName = city => city === 'chengdu' ? '成都' : '北京';
export const selectedCity = new URLSearchParams(globalThis.location?.search).get('city') === 'chengdu' ? 'chengdu' : 'beijing';

export function withCity(url, city) {
  if (city === 'chengdu') url.searchParams.set('city', city);
  else url.searchParams.delete('city');
  return url;
}

export function showCity(city) {
  for (const label of document.querySelectorAll('[data-city-name]')) label.textContent = cityName(city);
  for (const link of document.querySelectorAll('a[data-city-link]')) link.href = withCity(new URL(link.href), city);
}
