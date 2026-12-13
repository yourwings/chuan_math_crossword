import { cityName, selectedCity, showCity, withCity } from './city.mjs';
import { metroData } from './metro_data.js?v=cities';

// 单人模式的公共工具会在首次选站时读取 window.metroData。
window.metroData = metroData;
showCity(selectedCity);
document.title = document.title.replace('北京', cityName(selectedCity));
document.getElementById('back-to-lobby')?.addEventListener('click', () => {
  location.href = withCity(new URL('main.html', location.href), selectedCity);
});

if (selectedCity === 'chengdu') {
  const style = document.createElement('style');
  style.textContent = metroData.lines.map(({id, color}) => {
    const [r, g, b] = color.slice(1).match(/../g).map(hex => parseInt(hex, 16));
    const ink = (r * 299 + g * 587 + b * 114) / 1000 > 145 ? '#152338' : '#fff';
    return `.line-tag.line-${id}, .line-tag.line-${String(id).toLowerCase()} { background-color: ${color}; color: ${ink}; }`;
  }).join('\n');
  document.head.append(style);
}
